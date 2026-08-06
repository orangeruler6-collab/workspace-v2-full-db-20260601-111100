const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');

module.exports = function createKnowledgeFiles(options) {
  const root = options.root;
  const runPython = options.runPython;
  const storageDir = path.join(root, 'data', 'knowledge-files');

  function ensureDir() {
    fs.mkdirSync(storageDir, { recursive: true });
  }

  function cleanName(value) {
    return path.basename(String(value || 'document')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 180);
  }

  function parseWorkbook(filePath, filename) {
    const workbook = XLSX.readFile(filePath, { cellFormula: true, cellText: true, cellDates: true });
    const chunks = [];
    workbook.SheetNames.forEach(function(sheetName) {
      const sheet = workbook.Sheets[sheetName];
      const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false });
      if (csv.trim()) chunks.push('## 工作表：' + sheetName + '\n' + csv.trim());
    });
    const text = chunks.join('\n\n').slice(0, 120000);
    if (!text) throw new Error('表格中没有可提取的内容');
    return { title: path.parse(filename).name, text: text, sheetCount: workbook.SheetNames.length };
  }

  async function parseFile(filePath, filename) {
    const ext = path.extname(filename).toLowerCase();
    if (/^\.(xlsx|xls|xlsm|csv)$/.test(ext)) return parseWorkbook(filePath, filename);
    if (/^\.(txt|md)$/.test(ext)) {
      const text = fs.readFileSync(filePath, 'utf8').slice(0, 120000).trim();
      if (!text) throw new Error('文件中没有可提取的内容');
      return { title: path.parse(filename).name, text: text };
    }
    const result = await runPython('parse_document.py', 'parse', {
      filename: filename,
      file_data: fs.readFileSync(filePath).toString('base64')
    }, 90);
    if (!result || result.error || !String(result.text || '').trim()) {
      throw new Error(result && (result.error || result.message) || '文件中没有可提取的内容');
    }
    return { title: result.title || path.parse(filename).name, text: String(result.text).slice(0, 120000), ocr: Boolean(result.ocr) };
  }

  async function saveFromTemp(input) {
    ensureDir();
    const filename = cleanName(input.filename);
    if (!/\.(xlsx|xls|xlsm|csv|docx|doc|pdf|txt|md)$/i.test(filename)) {
      throw new Error('仅支持 Word、Excel、CSV、PDF 和文本文件');
    }
    const id = 'kf-' + Date.now().toString(36) + '-' + crypto.randomBytes(6).toString('hex');
    const ext = path.extname(filename).toLowerCase();
    const finalPath = path.join(storageDir, id + ext);
    fs.copyFileSync(input.tempPath, finalPath);
    try {
      const parsed = await parseFile(finalPath, filename);
      const meta = {
        id: id,
        filename: filename,
        mime: String(input.mime || ''),
        size: fs.statSync(finalPath).size,
        path: finalPath,
        title: parsed.title,
        text: parsed.text,
        parsed_length: parsed.text.length,
        sheet_count: Number(parsed.sheetCount || 0),
        created_at: Date.now()
      };
      fs.writeFileSync(path.join(storageDir, id + '.json'), JSON.stringify(meta), 'utf8');
      return Object.assign({}, meta, { path: undefined });
    } catch (error) {
      try { fs.unlinkSync(finalPath); } catch (e) {}
      throw error;
    }
  }

  function get(id) {
    ensureDir();
    const safeId = String(id || '').trim();
    if (!/^kf-[a-z0-9-]+$/i.test(safeId)) return null;
    const metaPath = path.join(storageDir, safeId + '.json');
    if (!fs.existsSync(metaPath)) return null;
    try {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      if (!meta.path || !fs.existsSync(meta.path)) return null;
      return meta;
    } catch (e) {
      return null;
    }
  }

  return { saveFromTemp, get };
};
