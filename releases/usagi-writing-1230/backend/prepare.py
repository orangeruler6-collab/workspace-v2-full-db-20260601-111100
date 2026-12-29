"""Derive the routed modules from the exact, installed baseline without bundling site data."""
from pathlib import Path
import sys,json,hashlib,argparse

home=Path(__file__).resolve().parent
digest=lambda data:hashlib.sha256(data).hexdigest()

def patch(name,data):
    assert name=='agent.cjs'
    marker=b"    '/api/agent/drafts/list': function(body, cb) {"
    assert data.count(marker)==1 and b'assistantRoutes.cjs' not in data
    return data.replace(marker,b"    ...require('../lib/assistantRoutes.cjs').createAssistantRoutes(root),\n\n"+marker)

def overlay(data,entries):
    marker=b'function install() {'
    assert data.count(marker)==1
    text="""// Add the assistant workspace and curated catalog on top of the installed agent routes.
if (target === 'release') {
  const writingStudio = %s;
  for (const [logical, expected] of Object.entries(writingStudio)) {
    const bytes = fs.readFileSync(path.join(root,'output/usagi-writing-20261230',logical));
    if (sha256(bytes) !== expected) throw new Error('Unexpected module ' + logical);
    contents.set(logical,bytes.toString('utf8'));
  }
}

"""%json.dumps(entries,indent=4)
    return data.replace(marker,text.encode('utf8')+marker)

def verify(base,dest=None):
    m=json.loads((home/'manifest.json').read_text(encoding='utf8'))
    built={}
    for name,entry in m['modules'].items():
        src=(base/entry['source'] if 'source' in entry else home/name)
        data=src.read_bytes()
        if 'source' in entry:
            assert digest(data)==entry['before'],str(src)
            data=patch(Path(name).name,data)
        assert digest(data)==entry['after'],name
        built[name]=data
    active={name:digest(body) for name,body in built.items() if name.startswith('server/') and not name.endswith('.test.cjs')}
    loader=m['loader']; raw=(base/loader['path']).read_bytes()
    assert digest(raw)==loader['before']
    candidate=overlay(raw,active)
    assert digest(candidate)==loader['after']
    if dest:
        dest.mkdir(exist_ok=False,parents=True)
        for name,body in built.items():
            target=dest/name
            target.parent.mkdir(exist_ok=True,parents=True)
            target.write_bytes(body)
        (dest/'server-release-loader.cjs').write_bytes(candidate)
    print('Verified',len(active),'runtime modules and application source changes')
    return built,candidate

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--base',type=Path,required=True)
    p.add_argument('--out',type=Path)
    args=p.parse_args()
    verify(args.base,args.out)
