'use strict';
const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {EventEmitter}=require('node:events');
const sqlite3=require('sqlite3');
const {createKpiTargetsRoute,readKpiTargets,notifyKpiSaved}=require('./profitKpiTargets.cjs');

const root=fs.mkdtempSync(path.join(os.tmpdir(),'profit-kpi-test-'));
const dbFile=path.join(root,'data','pm_performance.db');
fs.mkdirSync(path.dirname(dbFile));
after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:3}));
const plan=(month,groups=[],head={})=>({
  month,mcn:{groups,head,people:[{id:'confidential'}]},messages:['private-data']
});
const group=(name,grossMarginTarget)=>({name,grossMarginTarget,signedOrderTarget:999,secret:'private-data'});
const insert=(rows)=>new Promise((ok,no)=>{
  const db=new sqlite3.Database(dbFile);
  db.serialize(()=>{
    db.run('CREATE TABLE IF NOT EXISTS pm_performance_plans(month TEXT PRIMARY KEY, data_json TEXT NOT NULL)');
    for(const [month,item] of Object.entries(rows))db.run('INSERT OR REPLACE INTO pm_performance_plans VALUES (?,?)',[month,typeof item==='string'?item:JSON.stringify(item)]);
  });
  db.close(err=>err?no(err):ok());
});
const get=(body={})=>new Promise(resolve=>createKpiTargetsRoute(root)({_method:'GET',_auth:{id:42},year:2026,...body},resolve));
function watch(year) {
  const res=new EventEmitter(), messages=[];
  res.writeHead=(code,headers)=>{assert.equal(code,200);assert.match(headers['Content-Type'],/text\/event-stream/);};
  res.write=text=>messages.push(text.trim().replace(/^data: /,''));
  createKpiTargetsRoute(root,true)({_method:'GET',_auth:{id:12},_res:res,year},assert.fail);
  return {messages,close:()=>res.emit('close')};
}
test('reading a missing database never creates it',async()=>{
  await assert.rejects(readKpiTargets(root,2026));
  assert(!fs.existsSync(dbFile));
  assert.match((await get()).error,/读取失败/);
  assert(!fs.existsSync(dbFile));
});
test('authenticated read only, bounded year, no plan or recipient information',async()=>{
  for(const body of [{_auth:null},{_method:'POST'},{year:'2026-12'},{year:null}]){
    assert.deepEqual(Object.keys(await get(body)),['error']);
  }
  await insert({
    '2026-12':plan('2026-12',[group('内容一组','3.25'),group('经纪二组',0),group('内容五组',''),group('unknown',55)],
      {contentShortVideo:1.01,brokerageCreatorEco:4.06,callNetAdminGrossMargin:0.1,costExpense:9}),
    '2025-12':plan('2025-12',[group('内容一组',20)]),
    '2027-01':plan('2027-01',[group('内容一组',10)])
  });
  const before=fs.readFileSync(dbFile);
  const result=await get();
  assert.deepEqual(result.months,{12:{department:51700,groups:{'内容一组':32500,'经纪二组':0}}});
  assert.doesNotMatch(JSON.stringify(result),/private|confidential|999|unknown/);
  assert.deepEqual(fs.readFileSync(dbFile),before);
});
test('invalid rows are isolated, empty and explicit zero differ',async()=>{
  await insert({
    '2026-01':'bad json','2026-02':plan('2026-03'),
    '2026-03':plan('2026-03',[group('经纪一组',2),group('经纪一组',3),group('内容七组',-1),group('内容二组','oops')]),
    '2026-04':plan('2026-04',[],{contentShortVideo:0}),
    '2026-05':plan('2026-05',[],{contentShortVideo:'oops'}),
    '2026-06':plan('2026-06',[group('内容四组','  ')])
  });
  const {months:m}=await get();
  assert.equal(m[1],null);
  assert.equal(m[2],null);
  assert.deepEqual(m[3],{groups:{'经纪一组':null,'内容七组':null,'内容二组':null}});
  assert.equal(m[4].department,0);
  assert.equal(m[5].department,null);
  assert.deepEqual(m[6],{groups:{}});
  assert.equal(m[12].groups['内容一组'],32500);
});
test('only the requested year and database are notified, latest save wins even in one second',async()=>{
  const a=watch(2026), b=watch(2026),c=watch(2025);
  try {
    const before=await get();
    assert.deepEqual(a.messages,[before.revision]);
    notifyKpiSaved(path.join(root,'other'),'2026-12');
    assert.equal(a.messages.length,1);
    for(const value of [4,7]){
      await insert({'2026-12':plan('2026-12',[group('内容一组',value)])});
      notifyKpiSaved(root,'2026-12');
      const latest=await get();
      assert.equal(latest.months[12].groups['内容一组'],value*10000);
      assert.equal(a.messages.at(-1),latest.revision);
    }
    assert.equal(a.messages.length,3);
    assert.equal(new Set(a.messages).size,3);
    assert.deepEqual(a.messages,b.messages);
    assert.equal(c.messages.length,1);
    b.close();
    notifyKpiSaved(root,'2026-01');
    assert.equal(b.messages.length,3);
    assert.equal(a.messages.length,4);
  } finally { a.close(); b.close(); c.close(); }
});
