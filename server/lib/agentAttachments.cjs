const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const XLSX = require('xlsx');
const createSqliteAdapter = require('./sqlite.cjs');

const MAX_INDEXED_CELLS = 250000;
const MAX_CONTEXT_CHARS = 80000;
const MAX_FULL_SPREADSHEET_CHARS = 60000;

function normalizeUtf8Name(value) {
  const source = String(value || 'attachment');
  if (!/[\u00c0-\u00ff]/.test(source)) return source;
  const repaired = Buffer.from(source, 'latin1').toString('utf8');
  if (!repaired || repaired.includes('\ufffd')) return source;
  const sourceCjk = (source.match(/[\u3400-\u9fff]/g) || []).length;
  const repairedCjk = (repaired.match(/[\u3400-\u9fff]/g) || []).length;
  return repairedCjk > sourceCjk ? repaired : source;
}

function cleanName(value) {
  return normalizeUtf8Name(value).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 180) || 'attachment';
}

function compactText(value) {
  return String(value == null ? '' : value).replace(/\r/g, '').replace(/[ \t]+/g, ' ').trim();
}

function createStore(options) {
  const root = options.root;
  const logger = options.logger;
  const storageDir = path.join(root, 'data', 'agent-attachments');
  fs.mkdirSync(storageDir, { recursive: true });
  const adapter = createSqliteAdapter({ dbPath: path.join(root, 'data', 'agent_drafts.db'), logger });
  const db = adapter.createDb();

  function run(sql, params) {
    return new Promise(function(resolve, reject) {
      db.run(sql, params || [], function(error) {
        if (error) reject(error);
        else resolve({ lastID: this.lastID, changes: this.changes });
      });
    });
  }

  function all(sql, params) {
    return new Promise(function(resolve, reject) {
      db.all(sql, params || [], function(error, rows) {
        if (error) reject(error);
        else resolve(rows || []);
      });
    });
  }

  let initPromise = null;
  function init() {
    if (initPromise) return initPromise;
    initPromise = run(`CREATE TABLE IF NOT EXISTS agent_attachments (
      id TEXT PRIMARY KEY,
      draft_id INTEGER DEFAULT 0,
      user_id INTEGER DEFAULT 0,
      filename TEXT NOT NULL,
      mime TEXT DEFAULT '',
      size INTEGER DEFAULT 0,
      kind TEXT DEFAULT 'document',
      status TEXT DEFAULT 'ready',
      summary TEXT DEFAULT '',
      metadata_json TEXT DEFAULT '{}',
      parsed_text TEXT DEFAULT '',
      file_path TEXT DEFAULT '',
      index_path TEXT DEFAULT '',
      error TEXT DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`).then(function() {
      return run('CREATE INDEX IF NOT EXISTS idx_agent_attachments_draft ON agent_attachments(user_id,draft_id,created_at)');
    });
    return initPromise;
  }

  function publicRow(row) {
    if (!row) return null;
    const filename = cleanName(row.filename);
    let metadata = {};
    try { metadata = JSON.parse(row.metadata_json || '{}'); } catch (e) {}
    return {
      id: row.id,
      draft_id: Number(row.draft_id) || 0,
      filename: filename,
      name: filename,
      mime: row.mime || '',
      size: Number(row.size) || 0,
      kind: row.kind || 'document',
      status: row.status || 'ready',
      summary: row.summary || '',
      metadata: metadata,
      parsed_length: String(row.parsed_text || '').length,
      error: row.error || '',
      created_at: Number(row.created_at) || 0,
      updated_at: Number(row.updated_at) || 0
    };
  }

  function workbookSheetVisibility(workbook, index) {
    const sheet = workbook.Workbook && workbook.Workbook.Sheets && workbook.Workbook.Sheets[index];
    return sheet && Number(sheet.Hidden) ? (Number(sheet.Hidden) === 2 ? 'very-hidden' : 'hidden') : 'visible';
  }

  function cellDisplay(cell) {
    if (!cell) return '';
    const value = cell.w != null ? cell.w : cell.v;
    if (cell.f) return compactText(value) + ' [公式: =' + cell.f + ']';
    return compactText(value);
  }

  function validateWorkbookSignature(filePath, filename) {
    const head = fs.readFileSync(filePath).subarray(0, 8);
    if (/\.(xlsx|xlsm)$/i.test(filename)) {
      const isZip = head.length >= 4 && head[0] === 0x50 && head[1] === 0x4b;
      if (!isZip) throw new Error('\u6587\u4ef6\u4e0d\u662f\u6709\u6548\u7684 Excel \u5de5\u4f5c\u7c3f');
    }
    if (/\.xls$/i.test(filename)) {
      const ole = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
      const isOle = ole.every(function(value, index) { return head[index] === value; });
      if (!isOle) throw new Error('\u6587\u4ef6\u4e0d\u662f\u6709\u6548\u7684\u65e7\u7248 Excel \u5de5\u4f5c\u7c3f');
    }
  }

  function parseWorkbook(filePath, filename) {
    validateWorkbookSignature(filePath, filename);
    const workbook = XLSX.readFile(filePath, { cellFormula: true, cellText: true, cellDates: true, dense: false });
    const sheets = [];
    let indexedCells = 0;
    let truncated = false;
    for (let sheetIndex = 0; sheetIndex < workbook.SheetNames.length; sheetIndex += 1) {
      const name = workbook.SheetNames[sheetIndex];
      const sheet = workbook.Sheets[name];
      const range = sheet && sheet['!ref'] ? XLSX.utils.decode_range(sheet['!ref']) : null;
      const rowCount = range ? range.e.r - range.s.r + 1 : 0;
      const columnCount = range ? range.e.c - range.s.c + 1 : 0;
      const merges = (sheet && sheet['!merges'] || []).map(function(item) { return XLSX.utils.encode_range(item); });
      const rows = [];
      if (range) {
        for (let row = range.s.r; row <= range.e.r; row += 1) {
          if (indexedCells >= MAX_INDEXED_CELLS) { truncated = true; break; }
          const values = [];
          let hasValue = false;
          for (let column = range.s.c; column <= range.e.c; column += 1) {
            const value = cellDisplay(sheet[XLSX.utils.encode_cell({ r: row, c: column })]);
            values.push(value);
            if (value) hasValue = true;
            indexedCells += 1;
          }
          if (hasValue) rows.push({ row: row + 1, values: values });
        }
      }
      const headerEntry = rows.slice(0, 20).sort(function(a, b) {
        const aCount = a.values.filter(Boolean).length;
        const bCount = b.values.filter(Boolean).length;
        return bCount - aCount || a.row - b.row;
      })[0];
      const header = headerEntry ? headerEntry.values : [];
      sheets.push({
        name: name,
        visibility: workbookSheetVisibility(workbook, sheetIndex),
        rowCount: rowCount,
        columnCount: columnCount,
        range: sheet && sheet['!ref'] || '',
        merges: merges,
        header: header,
        headerRow: headerEntry ? headerEntry.row : 0,
        rows: rows,
        indexedRowCount: rows.length
      });
      if (truncated) break;
    }
    if (!sheets.some(function(sheet) { return sheet.rows.length > 0; })) {
      throw new Error('\u8868\u683c\u4e3a\u7a7a\uff0c\u6ca1\u6709\u53ef\u8bfb\u53d6\u7684\u5355\u5143\u683c');
    }
    const summaryLines = [
      '文件：' + filename,
      '工作表数量：' + workbook.SheetNames.length,
      '工作表：' + sheets.map(function(sheet) {
        return sheet.name + '（' + sheet.rowCount + ' 行 × ' + sheet.columnCount + ' 列' + (sheet.visibility === 'visible' ? '' : '，' + sheet.visibility) + '）';
      }).join('；')
    ];
    if (truncated) summaryLines.push('索引提示：文件较大，已索引前 ' + indexedCells + ' 个单元格；原文件仍保留。');
    const fullLines = summaryLines.slice();
    sheets.forEach(function(sheet) {
      fullLines.push('\n【工作表：' + sheet.name + '】');
      if (sheet.merges.length) fullLines.push('合并单元格：' + sheet.merges.join('、'));
      sheet.rows.forEach(function(row) { fullLines.push('第' + row.row + '行 | ' + row.values.join(' | ')); });
    });
    return {
      kind: 'spreadsheet',
      summary: summaryLines.join('\n'),
      parsedText: fullLines.join('\n').slice(0, 500000),
      metadata: {
        workbook: true,
        sheetCount: workbook.SheetNames.length,
        sheets: sheets.map(function(sheet) {
          return { name: sheet.name, visibility: sheet.visibility, rowCount: sheet.rowCount, columnCount: sheet.columnCount, range: sheet.range, merges: sheet.merges, header: sheet.header, headerRow: sheet.headerRow };
        }),
        indexedCells: indexedCells,
        truncated: truncated
      },
      index: { sheets: sheets, truncated: truncated, indexedCells: indexedCells }
    };
  }

  function parseTextFile(filePath, filename) {
    const text = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '').slice(0, 500000);
    return {
      kind: /\.csv$/i.test(filename) ? 'spreadsheet' : 'document',
      summary: filename + '，已提取 ' + text.length + ' 个字符',
      parsedText: text,
      metadata: { text: true, parsedLength: text.length },
      index: null
    };
  }

  function parseByExtension(filePath, filename) {
    if (/\.(xlsx|xls|xlsm|csv)$/i.test(filename)) return parseWorkbook(filePath, filename);
    if (/\.(txt|md)$/i.test(filename)) return parseTextFile(filePath, filename);
    return null;
  }

  async function createFromTemp(input) {
    await init();
    const id = 'att-' + Date.now().toString(36) + '-' + crypto.randomBytes(5).toString('hex');
    const filename = cleanName(input.filename);
    const ext = path.extname(filename).toLowerCase();
    const finalPath = path.join(storageDir, id + ext);
    const indexPath = path.join(storageDir, id + '.json');
    fs.copyFileSync(input.tempPath, finalPath);
    const stats = fs.statSync(finalPath);
    let parsed = null;
    let status = 'ready';
    let error = '';
    try { parsed = parseByExtension(finalPath, filename); }
    catch (e) { status = 'failed'; error = e.message || String(e); }
    if (parsed && parsed.index) fs.writeFileSync(indexPath, JSON.stringify(parsed.index), 'utf8');
    const ts = Math.floor(Date.now() / 1000);
    const kind = parsed ? parsed.kind : (/^image\//i.test(input.mime || '') ? 'image' : 'document');
    await run(`INSERT INTO agent_attachments
      (id,draft_id,user_id,filename,mime,size,kind,status,summary,metadata_json,parsed_text,file_path,index_path,error,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [
      id, Number(input.draftId) || 0, Number(input.user && input.user.id) || 0, filename,
      input.mime || '', stats.size, kind, status,
      parsed ? parsed.summary : '', JSON.stringify(parsed ? parsed.metadata : {}), parsed ? parsed.parsedText : '',
      finalPath, parsed && parsed.index ? indexPath : '', error, ts, ts
    ]);
    const rows = await all('SELECT * FROM agent_attachments WHERE id=?', [id]);
    return publicRow(rows[0]);
  }

  async function saveParsed(id, user, parsed) {
    await init();
    const ts = Math.floor(Date.now() / 1000);
    await run(`UPDATE agent_attachments SET status=?,summary=?,metadata_json=?,parsed_text=?,error=?,updated_at=? WHERE id=? AND user_id=?`, [
      parsed && parsed.error ? 'failed' : 'ready', parsed && parsed.summary || '', JSON.stringify(parsed && parsed.metadata || {}),
      parsed && parsed.text || '', parsed && parsed.error || '', ts, id, Number(user && user.id) || 0
    ]);
  }

  async function getRows(ids, user) {
    await init();
    const cleanIds = Array.from(new Set((Array.isArray(ids) ? ids : []).map(String).filter(Boolean))).slice(0, 6);
    if (!cleanIds.length) return [];
    const placeholders = cleanIds.map(function() { return '?'; }).join(',');
    return all('SELECT * FROM agent_attachments WHERE user_id=? AND id IN (' + placeholders + ') ORDER BY created_at', [Number(user && user.id) || 0].concat(cleanIds));
  }

  async function listByDraft(draftId, user) {
    await init();
    const rows = await all('SELECT * FROM agent_attachments WHERE user_id=? AND draft_id=? ORDER BY created_at', [Number(user && user.id) || 0, Number(draftId) || 0]);
    return rows.map(publicRow);
  }

  async function bindToDraft(ids, draftId, user) {
    await init();
    const cleanIds = Array.from(new Set((Array.isArray(ids) ? ids : []).map(String).filter(Boolean))).slice(0, 6);
    if (!cleanIds.length || !draftId) return;
    const placeholders = cleanIds.map(function() { return '?'; }).join(',');
    await run('UPDATE agent_attachments SET draft_id=?,updated_at=? WHERE user_id=? AND id IN (' + placeholders + ')', [
      Number(draftId), Math.floor(Date.now() / 1000), Number(user && user.id) || 0
    ].concat(cleanIds));
  }

  function queryTokens(query) {
    return Array.from(new Set((String(query || '').toLowerCase().match(/[\u3400-\u9fff]{2,}|[a-z0-9_.-]{2,}/g) || []).filter(function(token) {
      return !/^(这个|那个|文件|表格|帮我|一下|哪些|什么|怎么|进行)$/.test(token);
    }))).slice(0, 16);
  }

  function spreadsheetContext(row, query) {
    if (String(row.parsed_text || '').length <= MAX_FULL_SPREADSHEET_CHARS) return String(row.parsed_text || '');
    let index = null;
    try { if (row.index_path) index = JSON.parse(fs.readFileSync(row.index_path, 'utf8')); } catch (e) {}
    if (!index || !Array.isArray(index.sheets)) return String(row.parsed_text || '').slice(0, 18000);
    const tokens = queryTokens(query);
    const filename = cleanName(row.filename);
    const lines = [String(row.summary || filename).replace(String(row.filename || ''), filename)];
    const asksStructure = /工作表|sheet|表名|多少张表|哪些表/i.test(query || '');
    index.sheets.forEach(function(sheet) {
      lines.push('\n【工作表：' + sheet.name + '｜' + sheet.rowCount + '行×' + sheet.columnCount + '列】');
      if (sheet.header && sheet.header.length) lines.push('表头（第' + (sheet.headerRow || '?') + '行）：' + sheet.header.join(' | '));
      if (sheet.merges && sheet.merges.length) lines.push('合并单元格：' + sheet.merges.join('、'));
      if (asksStructure) return;
      const scored = (sheet.rows || []).map(function(item, position) {
        const text = item.values.join(' | ').toLowerCase();
        const score = tokens.reduce(function(total, token) { return total + (text.indexOf(token) >= 0 ? 3 : 0); }, 0) + (position < 8 ? 1 : 0);
        return { item: item, score: score, position: position };
      }).filter(function(item) { return item.score > 0; }).sort(function(a, b) { return b.score - a.score || a.position - b.position; }).slice(0, tokens.length ? 35 : 12);
      scored.sort(function(a, b) { return a.item.row - b.item.row; }).forEach(function(scoredItem) {
        lines.push('第' + scoredItem.item.row + '行 | ' + scoredItem.item.values.join(' | '));
      });
    });
    return lines.join('\n').slice(0, 18000);
  }

  async function buildContext(ids, draftId, user, query) {
    let rows = await getRows(ids, user);
    if (!rows.length && draftId) {
      rows = await all('SELECT * FROM agent_attachments WHERE user_id=? AND draft_id=? ORDER BY created_at', [Number(user && user.id) || 0, Number(draftId) || 0]);
    }
    const attachmentKeys = new Set();
    rows = rows.slice().sort(function(a, b) { return Number(b.created_at) - Number(a.created_at); }).filter(function(row) {
      const key = cleanName(row.filename).toLowerCase() + '|' + String(Number(row.size) || 0);
      if (attachmentKeys.has(key)) return false;
      attachmentKeys.add(key);
      return true;
    }).reverse();
    let budget = MAX_CONTEXT_CHARS;
    const context = [];
    rows.forEach(function(row) {
      if (budget <= 0 || row.status !== 'ready') return;
      const text = row.kind === 'spreadsheet'
        ? spreadsheetContext(row, query)
        : String(row.parsed_text || row.summary || '').slice(0, 12000);
      const clipped = text.slice(0, budget);
      budget -= clipped.length;
      if (clipped) context.push({ title: '会话附件：' + cleanName(row.filename), text: clipped, limit: clipped.length });
    });
    return { context: context, rows: rows, attachments: rows.map(publicRow) };
  }

  async function removeByDraft(draftId, user) {
    await init();
    const rows = await all('SELECT file_path,index_path FROM agent_attachments WHERE user_id=? AND draft_id=?', [Number(user && user.id) || 0, Number(draftId) || 0]);
    rows.forEach(function(row) {
      [row.file_path, row.index_path].filter(Boolean).forEach(function(target) { try { fs.unlinkSync(target); } catch (e) {} });
    });
    await run('DELETE FROM agent_attachments WHERE user_id=? AND draft_id=?', [Number(user && user.id) || 0, Number(draftId) || 0]);
  }

  async function fileData(id, user) {
    const rows = await getRows([id], user);
    const row = rows[0];
    if (!row || !row.file_path || !fs.existsSync(row.file_path)) return null;
    return { row: row, base64: fs.readFileSync(row.file_path).toString('base64') };
  }

  return { init, createFromTemp, saveParsed, listByDraft, bindToDraft, buildContext, removeByDraft, fileData, publicRow };
}

module.exports = createStore;
