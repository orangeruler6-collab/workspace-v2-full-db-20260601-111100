from pathlib import Path
import hashlib, json
base=Path(__file__).resolve().parent
meta=json.loads((base/'manifest.json').read_text(encoding='utf8'))
def digest(p):return hashlib.sha256(p.read_text(encoding='utf-8-sig').encode()).hexdigest()
assert digest(base/'publishing.patch')==meta['sha256']
for entry in meta['files']:
 assert digest(Path(entry['path']))==entry['after'],entry['path']
print('Verified backend release contents',len(meta['files']))
