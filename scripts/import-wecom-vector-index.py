# -*- coding: utf-8 -*-
"""Import a WeCom document index into the appropriate vector collections.

The importer is idempotent: records use stable IDs derived from collection,
source URL and chunk number. Existing records created by this importer for the
same source are replaced, while manually maintained records are untouched.
"""

import argparse
import concurrent.futures
import hashlib
import json
import os
import re
import sys
import threading
import time
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SERVER = ROOT / 'server'
sys.path.insert(0, str(SERVER))


def load_private_env():
    path = ROOT / '.env'
    if not path.exists():
        return
    for raw in path.read_text(encoding='utf-8-sig').splitlines():
        line = raw.strip()
        if not line or line.startswith('#') or '=' not in line:
            continue
        key, value = line.split('=', 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


load_private_env()

import feishu_reader  # noqa: E402
import vector_store  # noqa: E402
import wecom_profit  # noqa: E402


LINK_RE = re.compile(r'\[([^\]]*)\]\((https?://[^)]+)\)')
SECTION_NAMES = ('业务相关工具合集', '部门联系方式', '内部培训材料', '团队经验沉淀', '项目方案收集')
RESTRICTED_TITLES = ('各工具账号密码',)
WECOM_READ_LOCK = threading.Lock()
LAST_WECOM_READ = 0.0


def read_index(url):
    return read_wecom_with_throttle(url)


def read_wecom_with_throttle(url, retries=4):
    global LAST_WECOM_READ
    with WECOM_READ_LOCK:
        for attempt in range(retries):
            delay = 1.5 - (time.monotonic() - LAST_WECOM_READ)
            if delay > 0:
                time.sleep(delay)
            try:
                result = wecom_profit.read_wecom_document(url)
                LAST_WECOM_READ = time.monotonic()
                return result
            except Exception as exc:
                LAST_WECOM_READ = time.monotonic()
                message = str(exc)
                if 'frequency limit' not in message or attempt >= retries - 1:
                    raise
                time.sleep(5 * (attempt + 1))


def parse_index(text):
    section = ''
    items = []
    for line in str(text or '').splitlines():
        for name in SECTION_NAMES:
            if name in line:
                section = name
                break
        match = LINK_RE.search(line)
        if not match or not section:
            continue
        title = match.group(1).strip() or '未命名资料'
        url = match.group(2).strip()
        cells = [cell.strip() for cell in line.strip().strip('|').split('|')]
        author = ''
        for cell in cells:
            if cell and not LINK_RE.search(cell) and cell not in (title, section, '文档名称', '文档材料'):
                if cell not in ('每月更新', '假期更新', '/'):
                    author = cell
        items.append({'section': section, 'title': title, 'url': url, 'author': author})
    unique = {}
    for item in items:
        unique[item['url']] = item
    return list(unique.values())


def classify(item):
    section = item['section']
    title = item['title']
    if section == '项目方案收集':
        scene = '项目复盘' if any(word in title for word in ('案例', '复盘', '总结')) else '项目方案'
        return 'projects', scene
    if section == '团队经验沉淀':
        if any(word in title for word in ('总结', '报告', '调研')):
            return 'cases', '数据复盘'
        return 'knowledge', '培训资料'
    if section == '内部培训材料':
        return 'knowledge', '培训资料'
    if section == '部门联系方式':
        return 'knowledge', '制度规范'
    return 'knowledge', '业务流程'


def fetch_source(item):
    title = item['title']
    if any(keyword in title for keyword in RESTRICTED_TITLES):
        return {**item, 'status': 'restricted', 'text': '', 'resolved_title': title, 'error': '敏感凭据资料不入库'}
    url = item['url']
    try:
        if 'feishu.cn/' in url or 'larksuite.com/' in url:
            result = feishu_reader.main({'params': {'url': url}})
            text = str(result.get('text') or '').strip()
            resolved_title = str(result.get('title') or title).strip()
            if not text:
                raise RuntimeError(str(result.get('error') or result.get('errors') or '飞书文档读取为空'))
        elif 'doc.weixin.qq.com/' in url:
            text = read_wecom_with_throttle(url)
            resolved_title = title
        else:
            return {**item, 'status': 'linked', 'text': '', 'resolved_title': title, 'error': '附件链接仅保留索引'}
        return {**item, 'status': 'parsed', 'text': text, 'resolved_title': resolved_title, 'error': ''}
    except Exception as exc:
        return {**item, 'status': 'linked', 'text': '', 'resolved_title': title, 'error': str(exc)[:500]}


def split_chunks(text, max_chars=6000, max_total=120000):
    text = str(text or '').strip()[:max_total]
    if not text:
        return []
    # The local store exposes one row as one UI card. Keep a document in one
    # record so implementation chunks never look like duplicated materials.
    return [text]


def stable_prefix(collection, url):
    digest = hashlib.sha256(url.encode('utf-8')).hexdigest()[:20]
    return f'wecom-index:{collection}:{digest}'


def replace_source_records(item, dry_run=False):
    collection, scene = classify(item)
    if item['status'] == 'restricted':
        return {'title': item['title'], 'collection': 'excluded', 'records': 0, 'status': item['status'], 'error': item['error']}

    existing = []
    conn = vector_store.get_db()
    existing = conn.execute(
        "SELECT id, text FROM vector_items WHERE collection=? AND type='wecom-index-import' AND link=? ORDER BY id",
        (collection, item['url'])
    ).fetchall()
    conn.close()
    if item['status'] == 'linked' and any('正文暂未自动解析' not in str(row['text'] or '') for row in existing):
        return {
            'title': item.get('resolved_title') or item['title'],
            'collection': collection,
            'records': 1,
            'status': 'cached',
            'chars': max((len(str(row['text'] or '')) for row in existing), default=0),
            'error': item.get('error') or ''
        }

    chunks = split_chunks(item.get('text'))
    if not chunks:
        chunks = ['该资料已建立可跳转索引，正文暂未自动解析。']
    prefix = stable_prefix(collection, item['url'])
    title = item.get('resolved_title') or item['title']
    account = title if collection == 'projects' else 'MCN事业部'

    if not dry_run:
        conn = vector_store.get_db()
        conn.execute(
            "DELETE FROM vector_items WHERE collection=? AND type='wecom-index-import' AND link=?",
            (collection, item['url'])
        )
        conn.commit()
        conn.close()

    for index, chunk in enumerate(chunks, 1):
        header = [
            f'资料名称：{title}',
            f'所属栏目：{item["section"]}',
            f'来源链接：{item["url"]}'
        ]
        if item.get('author'):
            header.append(f'文档撰写者：{item["author"]}')
        if len(chunks) > 1:
            header.append(f'正文分块：{index}/{len(chunks)}')
        text = '\n'.join(header) + '\n\n' + chunk
        if not dry_run:
            result = vector_store.add_item(collection, {
                'id': f'{prefix}:{index:03d}',
                'text': text,
                'account': account,
                'scene': scene,
                'type': 'wecom-index-import',
                'source': item['section'],
                'case_tags': title,
                'link': item['url'],
                'golden_line': f'来源：{item["section"]}'
            })
            if not result.get('success'):
                raise RuntimeError(result.get('error') or '向量记录写入失败')
    return {
        'title': title,
        'collection': collection,
        'records': len(chunks),
        'status': item['status'],
        'chars': len(item.get('text') or ''),
        'error': item.get('error') or ''
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--url', required=True)
    parser.add_argument('--workers', type=int, default=3)
    parser.add_argument('--dry-run', action='store_true')
    parser.add_argument('--report', default=str(ROOT / '.tmp' / 'wecom-vector-import-report.json'))
    args = parser.parse_args()

    source = read_index(args.url)
    items = parse_index(source)
    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, min(args.workers, 5))) as pool:
        fetched = list(pool.map(fetch_source, items))
    results = [replace_source_records(item, args.dry_run) for item in fetched]

    summary = {}
    for result in results:
        key = result['collection']
        summary.setdefault(key, {'documents': 0, 'records': 0, 'parsed': 0, 'linked': 0, 'restricted': 0})
        summary[key]['documents'] += 1
        summary[key]['records'] += result.get('records', 0)
        status = result.get('status', 'linked')
        summary[key][status] = summary[key].get(status, 0) + 1

    report = {
        'source_url': args.url,
        'dry_run': args.dry_run,
        'source_documents': len(items),
        'summary': summary,
        'items': results
    }
    report_path = Path(args.report)
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps({'source_documents': len(items), 'summary': summary, 'report': str(report_path)}, ensure_ascii=False))


if __name__ == '__main__':
    main()
