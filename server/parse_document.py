import base64
import html
import json
import os
import re
import subprocess
import sys
import tempfile
import zipfile
import zlib

try:
    import fitz
except Exception:
    fitz = None

try:
    from pypdf import PdfReader
except Exception:
    PdfReader = None


def write_json(data):
    print(json.dumps(data, ensure_ascii=False))


def clean_text(value):
    return re.sub(r"\n{3,}", "\n\n", re.sub(r"[ \t]+", " ", value or "")).strip()


def is_readable_text(value):
    text = clean_text(value)
    if len(text) < 8:
        return False
    compact = re.sub(r"\s+", "", text)
    if not compact:
        return False
    if text.count("\ufffd") + text.count("\x00") > max(1, len(compact) // 100):
        return False
    valid = re.findall(
        r"[A-Za-z0-9\u3400-\u4dbf\u4e00-\u9fff"
        r"，。！？；：、“”‘’（）《》【】—…·,.!?;:'\"()\[\]{}<>@#%&*+=/_\-]",
        compact,
    )
    return len(valid) / len(compact) >= 0.72


def parse_docx(path):
    parts = []
    with zipfile.ZipFile(path) as zf:
        names = [
            "word/document.xml",
            *[n for n in zf.namelist() if re.match(r"word/(header|footer)\d*\.xml$", n)],
        ]
        for name in names:
            if name not in zf.namelist():
                continue
            xml = zf.read(name).decode("utf-8", "ignore")
            xml = re.sub(r"</w:p\s*>", "\n", xml)
            xml = re.sub(r"<w:tab\s*/>", "\t", xml)
            xml = re.sub(r"<w:br\s*/>", "\n", xml)
            texts = re.findall(r"<w:t[^>]*>(.*?)</w:t>", xml, flags=re.S)
            parts.append(html.unescape("".join(texts)))
    return clean_text("\n".join(parts))


def parse_pdf_with_library(path):
    if fitz is not None:
        try:
            document = fitz.open(path)
            text = clean_text("\n\n".join(page.get_text("text") for page in document))
            document.close()
            if is_readable_text(text):
                return text
        except Exception:
            pass
    if PdfReader is not None:
        try:
            reader = PdfReader(path)
            text = clean_text("\n\n".join((page.extract_text() or "") for page in reader.pages))
            if is_readable_text(text):
                return text
        except Exception:
            pass
    return ""


def run_pdftotext(path):
    for cmd in ("pdftotext", "xpdf-pdftotext"):
        try:
            proc = subprocess.run(
                [cmd, "-layout", path, "-"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="ignore",
                timeout=30,
            )
            if proc.returncode == 0 and is_readable_text(proc.stdout):
                return clean_text(proc.stdout)
        except Exception:
            pass
    return ""


def decode_pdf_string(raw):
    raw = raw.replace(rb"\\n", b"\n").replace(rb"\\r", b"\r").replace(rb"\\t", b"\t")
    raw = raw.replace(rb"\\(", b"(").replace(rb"\\)", b")").replace(rb"\\\\", b"\\")
    try:
        return raw.decode("utf-16-be")
    except Exception:
        return raw.decode("latin1", "ignore")


def parse_pdf_stream_text(data):
    chunks = []
    for match in re.finditer(rb"(<<[\s\S]{0,1200}?>>)\s*stream\r?\n([\s\S]*?)\r?\nendstream", data):
        dictionary, stream = match.group(1), match.group(2)
        if b"FlateDecode" in dictionary:
            try:
                stream = zlib.decompress(stream)
            except Exception:
                continue
        for raw in re.findall(rb"\((?:\\.|[^\\)])*\)\s*Tj", stream):
            chunks.append(decode_pdf_string(raw[1:-3].strip()[:-1] if raw.endswith(b") Tj") else raw[1:-3]))
        for array in re.findall(rb"\[(.*?)\]\s*TJ", stream, flags=re.S):
            for raw in re.findall(rb"\((?:\\.|[^\\)])*\)", array):
                chunks.append(decode_pdf_string(raw[1:-1]))
            for raw in re.findall(rb"<([0-9A-Fa-f\s]+)>", array):
                try:
                    chunks.append(bytes.fromhex(re.sub(rb"\s+", b"", raw).decode()).decode("utf-16-be", "ignore"))
                except Exception:
                    pass
        if chunks:
            chunks.append("\n")
    text = clean_text("".join(chunks))
    return text if is_readable_text(text) else ""


def render_pdf_pages(path, limit=6):
    if fitz is None:
        return []
    images = []
    try:
        document = fitz.open(path)
        for page_index in range(min(limit, document.page_count)):
            page = document.load_page(page_index)
            pixmap = page.get_pixmap(matrix=fitz.Matrix(1.7, 1.7), alpha=False)
            images.append({
                "mime": "image/png",
                "base64": base64.b64encode(pixmap.tobytes("png")).decode("ascii")
            })
        document.close()
    except Exception:
        return []
    return images


def extract_pdf_images(data, limit=6):
    images = []
    for match in re.finditer(rb"(<<[\s\S]{0,2200}?/Subtype\s*/Image[\s\S]{0,2200}?>>)\s*stream\r?\n([\s\S]*?)\r?\nendstream", data):
        dictionary, stream = match.group(1), match.group(2).strip(b"\r\n")
        if b"/DCTDecode" in dictionary:
            mime = "image/jpeg"
        elif b"/JPXDecode" in dictionary:
            mime = "image/jp2"
        else:
            continue
        if len(stream) < 2048:
            continue
        images.append({"mime": mime, "base64": base64.b64encode(stream).decode("ascii")})
        if len(images) >= limit:
            break
    return images


def parse_pdf(path):
    text = parse_pdf_with_library(path) or run_pdftotext(path)
    if text:
        return text, []
    with open(path, "rb") as source:
        data = source.read()
    text = parse_pdf_stream_text(data)
    if text:
        return text, []
    return "", render_pdf_pages(path) or extract_pdf_images(data)


def main():
    if len(sys.argv) < 2:
        write_json({"error": "payload file required"})
        return
    payload = json.load(open(sys.argv[1], "r", encoding="utf-8"))
    params = payload.get("params") or {}
    filename = params.get("filename") or "document"
    file_data = params.get("file_data") or params.get("file_base64") or ""
    ext = os.path.splitext(filename.lower())[1]
    if ext not in (".pdf", ".docx", ".doc"):
        write_json({"error": "仅支持 PDF、DOCX / Word 文档"})
        return
    if ext == ".doc":
        write_json({"error": "暂不支持旧版 .doc，请另存为 .docx 后导入"})
        return
    if not file_data:
        write_json({"error": "missing file data"})
        return
    try:
        raw = base64.b64decode(file_data.split(",", 1)[-1])
    except Exception as error:
        write_json({"error": "文件数据解析失败：" + str(error)})
        return
    if len(raw) > 25 * 1024 * 1024:
        write_json({"error": "文件超过 25MB，请先压缩或拆分"})
        return

    fd, temp_path = tempfile.mkstemp(suffix=ext, prefix="usagi_doc_")
    os.close(fd)
    try:
        with open(temp_path, "wb") as target:
            target.write(raw)
        images = []
        if ext == ".docx":
            text = parse_docx(temp_path)
        else:
            text, images = parse_pdf(temp_path)
        if not text:
            if images:
                write_json({
                    "ok": False,
                    "needs_ocr": True,
                    "title": os.path.splitext(os.path.basename(filename))[0],
                    "images": images,
                    "message": "PDF 没有可靠文字层，已转成页面图片，等待视觉模型 OCR。"
                })
                return
            write_json({"error": "没有提取到可靠文字。若是扫描版 PDF，请配置视觉 OCR 后再导入。"})
            return
        write_json({
            "ok": True,
            "title": os.path.splitext(os.path.basename(filename))[0],
            "text": text[:60000]
        })
    except Exception as error:
        write_json({"error": "文档解析失败：" + str(error)})
    finally:
        try:
            os.unlink(temp_path)
        except Exception:
            pass


if __name__ == "__main__":
    main()
