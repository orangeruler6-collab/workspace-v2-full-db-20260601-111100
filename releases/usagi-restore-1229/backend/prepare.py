"""Derive the routed modules from the exact, installed baseline without bundling site data."""
from pathlib import Path
import sys,json,hashlib,argparse

home=Path(__file__).resolve().parent
digest=lambda data:hashlib.sha256(data).hexdigest()

def add(text,after,line):
    assert text.count(after)==1,after
    return text.replace(after,after+'\n'+line)

def patch(name,data):
    nl='\n'
    source=data.decode('utf8')
    if name=='profit.cjs':
        source=add(source,"const sqlite3 = require('sqlite3');","const { createKpiTargetsRoute } = require('../lib/profitKpiTargets.cjs');")
        source=add(source,"module.exports = function createProfitRoutes(deps) {","  const kpiRoot = deps.root || process.env.USAGI_RUNTIME_ROOT || path.resolve(__dirname, '../..');")
        source=add(source,"    '/api/profits': collection,","    '/api/profits/kpi-targets': createKpiTargetsRoute(kpiRoot),\n    '/api/profits/kpi-targets/events': createKpiTargetsRoute(kpiRoot, true),")
    elif name=='pmPerformance.cjs':
        source=add(source,"const sqlite3 = require('sqlite3');","const { notifyKpiSaved } = require('../lib/profitKpiTargets.cjs');")
        source=add(source,"          [month, JSON.stringify(plan), updatedBy, nowSec]\n        );","        notifyKpiSaved(root, month);")
    elif name=='tools.cjs':
        source=add(source,"const path = require('path');","const { createTikHubPlayRoutes } = require('../lib/tikHubPlayCount.cjs');")
        a=source.index("    '/api/douyin/play-count-status': function(body, cb) {")
        b=source.index("    '/api/posttools/video-download': function(body, cb) {",a)
        source=source[:a]+"    ...createTikHubPlayRoutes(root),\n\n"+source[b:]
    else:raise ValueError(name)
    return source.replace('\n',nl).encode('utf8')

def overlay(data,entries):
    marker=b'function install() {'
    assert data.count(marker)==1
    text="""// Restore the desktop KPI, performance and manual play query routes.
if (target === 'release') {
  const restored = %s;
  for (const [logical, expected] of Object.entries(restored)) {
    const bytes = fs.readFileSync(path.join(root,'output/profit-kpi-20261229',logical));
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
    assert digest((base/m['helper']['path']).read_bytes())==m['helper']['sha256']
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
