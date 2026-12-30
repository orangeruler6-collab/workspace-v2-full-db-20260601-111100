"""Reconstruct or verify a source overlay without writing to the input. Python 3.9+."""
import argparse
import hashlib
import json
import re
from pathlib import Path, PurePosixPath

HERE = Path(__file__).resolve().parent
CFG = json.loads((HERE / 'manifest.json').read_text('utf-8'))
INTERNAL = 'apps/usagi-desktop/src/pet/hakimi3d/'


def sha(data):
    return hashlib.sha256(data).hexdigest()


def resolve_file(root, name):
    path = PurePosixPath(name)
    if (not name.startswith(('apps/usagi-desktop/', 'server/', 'src/'))
            or path.as_posix() != name or '..' in path.parts or '\\' in name or ':' in name):
        raise ValueError(f'Invalid path {name}')
    target = root / path
    if target.resolve() != target.absolute() or not target.resolve().is_relative_to(root):
        raise ValueError(f'Links not permitted at {name}')
    return target


def split(data):
    if data and not data.endswith(b'\n'):
        raise ValueError('Expected a trailing LF')
    return data.split(b'\n')[:-1]


def text(data, item):
    return data if item.get('binary') else data.replace(b'\r\n', b'\n')


def encode(data, item, state):
    info = item[state]
    if sha(data) != info['sha256']:
        raise ValueError(f"Checksum mismatch at {state} {item['path']}")
    if info.get('crlf') is True:
        data = data.replace(b'\n', b'\r\n')
    elif info.get('crlf'):
        endings = set(info['crlf'])
        data = b''.join(line + (b'\r\n' if n in endings else b'\n') for n, line in enumerate(split(data)))
    if sha(data) != info['rawSHA256']:
        raise ValueError(f"Line endings differ at {state} {item['path']}")
    return data


def read_patch():
    data = (HERE / 'changes.patch').read_bytes()
    if sha(data) != CFG['patchSHA256']:
        raise ValueError('Damaged patch')
    chunks = {}
    lines = split(data)
    i = 0
    while i < len(lines):
        if not lines[i].startswith(b'--- a/'):
            raise ValueError('Missing patch header')
        name = lines[i][6:].decode('utf-8')
        if name in chunks or lines[i+1] != b'+++ b/' + name.encode('utf-8'):
            raise ValueError('Duplicate or inconsistent patch header')
        chunks[name] = []
        i += 2
        while i < len(lines) and lines[i].startswith(b'@@ '):
            match = re.fullmatch(rb'@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@', lines[i])
            if not match:
                raise ValueError('Unexpected hunk')
            a, n, b, m = (int(v) if v is not None else 1 for v in match.groups())
            left = lines[i+1:i+1+n]
            right = lines[i+1+n:i+1+n+m]
            if (len(left) != n or len(right) != m or any(x[:1] != b'-' for x in left)
                    or any(x[:1] != b'+' for x in right)):
                raise ValueError('Unexpected patch lines')
            chunks[name].append(((a - (n > 0), [x[1:] for x in left]), (b - (m > 0), [x[1:] for x in right])))
            i += n + m + 1
    return chunks


def transform(data, hunks, reverse):
    original = split(data)
    out = []
    cursor = 0
    for left, right in hunks:
        (start, removed), (end, inserted) = (right, left) if reverse else (left, right)
        if start < cursor or start > len(original) or original[start:start+len(removed)] != removed:
            raise ValueError('Hunk differs from source')
        out.extend(original[cursor:start])
        if len(out) != end:
            raise ValueError('Hunk offset mismatch')
        out.extend(inserted)
        cursor = start + len(removed)
    out.extend(original[cursor:])
    return b''.join(x + b'\n' for x in out)


def rebuild(root, internal=None, reverse=False, verify=False):
    chunks = read_patch()
    result = {}
    seen = set()
    for item in CFG['files']:
        name = item['path']
        source = resolve_file(root, name)
        if name.casefold() in seen:
            raise ValueError(f'Duplicate {name}')
        seen.add(name.casefold())
        if item['before'] is None:
            external = name.startswith(INTERNAL)
            if external != (item['source'] == 'internal'):
                raise ValueError(f'Unexpected asset metadata {name}')
            if reverse or verify:
                raw = source.read_bytes()
            else:
                if source.exists():
                    raise ValueError(f'Already exists in baseline {name}')
                if external and not internal:
                    raise ValueError('Supply --internal pointing to the approved source tree with the team assets')
                raw = resolve_file(internal if external else HERE / 'added', name).read_bytes()
            data = encode(text(raw, item), item, 'after')
            if verify and raw != data:
                raise ValueError(f'Raw bytes differ {name}')
            if not reverse:
                result[name] = data
            continue
        raw = source.read_bytes()
        hunks = chunks.pop(name)
        data = text(raw, item)
        origin, target = ('after', 'before') if reverse or verify else ('before', 'after')
        checked = encode(data, item, origin)
        if verify and checked != raw:
            raise ValueError(f'Raw bytes differ {name}')
        updated = transform(data, hunks, reverse or verify)
        result[name] = encode(updated, item, target)
    if chunks:
        raise ValueError('Unexpected entries in patch')
    return result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    group = p.add_mutually_exclusive_group(required=True)
    group.add_argument('--base', type=Path, help='Original deployed source')
    group.add_argument('--reverse', type=Path, help='Updated source, to reconstruct previous versions of changed files')
    group.add_argument('--verify', type=Path, help='Check the changed and added files in an updated tree')
    p.add_argument('--internal', type=Path, help='Team source root containing the 13 internal assets')
    p.add_argument('--out', type=Path, help='New folder to receive only the source overlay')
    args = p.parse_args()
    if args.verify:
        if args.out or args.internal:
            p.error('--verify requires only the updated source root')
        rebuild(args.verify.resolve(), verify=True)
        print('Checked', len(CFG['files']), 'files and reverse patch')
        return
    if not args.out or (args.base and not args.internal):
        p.error('Supply --out for a new directory and --internal for forward reconstruction')
    root = (args.base or args.reverse).resolve()
    out = args.out.resolve()
    if out.exists() or out.is_relative_to(root) or out.is_relative_to(HERE):
        p.error('Choose a new output folder outside the input and release package')
    results = rebuild(root, args.internal.resolve() if args.internal else None, bool(args.reverse))
    out.mkdir(parents=True, exist_ok=False)
    for name, data in results.items():
        target = resolve_file(out, name)
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open('xb') as file:
            file.write(data)
        if target.read_bytes() != data:
            raise ValueError(f'Write verification failed {name}')
    print('Reconstructed', len(results), 'files')


if __name__ == '__main__':
    main()
