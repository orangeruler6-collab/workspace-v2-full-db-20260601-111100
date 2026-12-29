'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const os=require('node:os'),path=require('node:path')
const {setTimeout:delay}=require('node:timers/promises')
const {createWorkspace}=require('./assistantWorkspace.cjs')
const {createAccess,documentUrl,contentOf,environment,readWecom,readSheet}=require('./assistantAccess.cjs')
const {createCatalog}=require('./assistantCatalog.cjs')
const {parseOffice}=require('./assistantOffice.cjs')
const {createAssistantRoutes}=require('./assistantRoutes.cjs')
const admin={id:8,role:'admin',username:'test-admin'},member={id:1,role:'member',username:'test-a'},other={id:2,role:'member',username:'test-b'}
async function fixture(t){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'usagi-writing-test-'))
  const store=createWorkspace(root)
  t.after(async()=>{
    await store.close()
    assert.equal(path.dirname(await fs.realpath(root)),await fs.realpath(os.tmpdir()))
    assert(path.basename(root).startsWith('usagi-writing-test-'))
    await fs.rm(root,{recursive:true,force:true,maxRetries:3})
  })
  return {root,...store}
}
const example=()=>({version:1,mode:'copy',current:{copy:'sample'},stars:[],skills:[],habit:'私人规则',projects:[{id:'sample',name:'我的项目',kind:'copy',draft:'测试稿',text:'未发送',referenceText:'未提交的链接',thread:[{role:'system',text:'内部'},{role:'user',text:'问题'}],sections:[],sources:[{title:'参考',text:'非公开客户文件'}],comments:[],skillIds:[],versions:[],updated:123}]})
const save=(state=example(),revision=0)=>({owner:'1',action:'save',revision,state})
test('workspace ownership comes from the authenticated server session only',async t=>{
  const {workspace}=await fixture(t)
  assert.equal((await workspace(member,save())).revision,1)
  for(const auth of [other,admin,null,{}, {id:'../1'}]){
    assert((await workspace(auth,save())).error)
    assert((await workspace(auth,{action:'load',owner:'1'})).error)
  }
  assert.equal((await workspace(other,{action:'load',owner:'2'})).state,null)
  assert.deepEqual((await workspace(member,{action:'load',owner:'1'})).state,example())
})
test('only one competing update wins the same revision; invalid payload never overwrites it',async t=>{
  const {workspace}=await fixture(t)
  await workspace(member,save())
  const writes=await Promise.all(['甲','乙'].map(habit=>workspace(member,save({...example(),habit},1))))
  assert.equal(writes.filter(w=>w.conflict).length,1)
  const state=example();state.projects.push(state.projects[0]);assert((await workspace(member,save(state,2))).error)
  assert((await workspace(member,save(example(),0))).conflict)
  assert.equal((await workspace(member,{owner:1,action:'load'})).revision,2)
})
test('admin team preview exposes submitted work only, cannot mutate projects on behalf of the author',async t=>{
  const {workspace,team}=await fixture(t)
  await workspace(member,save())
  assert((await team(member,{role:'admin',action:'list'})).error)
  const {items}=await team(admin,{action:'list'})
  assert.equal(items.length,1);assert.equal(items[0].owner,'1');assert.equal(items[0].title,'我的项目')
  assert((await team(other,{action:'read',...items[0]})).error)
  const {item}=await team(admin,{action:'read',...items[0]})
  assert.equal(item.draft,'测试稿');assert.equal(item.thread.length,1)
  assert(!/未发送|未提交|私人规则|非公开|内部/.test(JSON.stringify(item)))
  assert((await team(admin,{action:'save',...items[0]})).error)
})
test('all non-deleted chat histories have a separate admin-only, read-only path',async t=>{
  const {root,team}=await fixture(t)
  const {DatabaseSync}=require('node:sqlite');await fs.mkdir(path.join(root,'data'),{recursive:true})
  const db=new DatabaseSync(path.join(root,'data','agent_drafts.db'))
  db.exec('CREATE TABLE agent_drafts (id INTEGER PRIMARY KEY,user_id INTEGER,username TEXT,title TEXT,updated_at INTEGER,input TEXT,output TEXT,messages TEXT,deleted_at INTEGER)')
  for(let id=1;id<=3;id++)db.prepare('INSERT INTO agent_drafts VALUES(?,?,?,?,?,?,?,?,?)').run(id,id,'成员'+id,'对话',7,'问题','答案','[]',id===3?10:0)
  db.close()
  const {items}=await team(admin,{action:'list'});assert.equal(items.length,2)
  const {item}=await team(admin,{action:'read',...items[0]});assert.equal(item.thread[1].text,'答案')
  assert((await team(admin,{action:'read',kind:'chat',owner:2,id:1})).error)
  assert((await team(other,{action:'read',...items[0]})).error)
})
test('the catalog requires whitelisted owner, original shortlist, Douyin ID, real transcript and exact 60000 likes',async t=>{
  const {root}=await fixture(t)
  const account='花无缺',base=path.join(root,'data/style-library/douyin',account)
  for(const p of ['transcripts','videos'])await fs.mkdir(path.join(base,p),{recursive:true})
  const ids=Array.from({length:10},(_,i)=>String(71234567890120+i))
  const store=(name,value)=>fs.writeFile(path.join(base,name),JSON.stringify(value))
  await store('account.json',{id:'A',platform:'douyin',name:account})
  await store('style.meta.json',{sampleVideoIds:[...ids.slice(0,-1),'../bad']})
  for(const [i,id] of ids.entries()){
    const v={platform:i===3?'bilibili':'douyin',id,accountId:i===4?'X':'A',title:'标题'+i,transcriptStatus:i===5?'failed':'completed',stats:{likes:[59999,60000,80000,99999,99999,99999,null,'60000',61000,800000][i],views:9000000}}
    await store(`videos/${id}.json`,v);await fs.writeFile(path.join(base,'transcripts',id+'.txt'),i===2?v.title:`实际口播${i}`)
  }
  const read=createCatalog(root),first=await read()
  assert.equal(first.accounts.length,8);assert.equal(first.minimumLikes,60000);assert.deepEqual(first.items.map(i=>i.stats.likes),[61000,60000])
  await store('account.json',{id:'A',platform:'douyin',name:'其他账号'})
  assert.equal((await read()).items.length,0)
})
test('accepts only the official document providers, rejects credentials and arbitrary URIs',()=>{
  for(const url of ['https://example.feishu.cn/docx/abc','https://example.feishu.cn/wiki/abc','https://example.feishu.cn/sheets/test?sheet=A1'])assert.equal(documentUrl('feishu',url),url)
  for(const url of ['file:///foo','https://example.feishu.cn.evil.test/docx/abc','https://me@foo.feishu.cn/docx/x','http://example.feishu.cn/','https://docs.qq.com/doc/abc'])assert.equal(documentUrl('feishu',url),'')
  assert(documentUrl('wecom','https://doc.weixin.qq.com/doc/abcd'))
  const env=environment('some-user');assert.equal(env.USERPROFILE,'some-user');assert(!Object.hasOwn(env,'WECOM_CLI_ACCESS_TOKEN'));assert(!Object.hasOwn(env,'LARK_APP_SECRET'))
  assert.equal(contentOf({data:{document:{content:'正文'}}}),'正文');assert.equal(contentOf({data:{content:'失败',errcode:8}}),'')
})
for(const platform of ['feishu','wecom'])test(platform+' auth is user-specific, no app fallback and no device code leaves the server',async t=>{
  const {root}=await fixture(t)
  const url=platform==='feishu'?'https://example.feishu.cn/docx/test':'https://doc.weixin.qq.com/doc/test'
  const calls=[]
  let authenticated=false,finish
  const wait=new Promise(ok=>{finish=ok})
  const {access,document,close}=createAccess(root,{
    prepare:async(p,d)=>fs.mkdir(d,{recursive:true}),
    command:async(p,args,d)=>{
      calls.push(args)
      assert.equal(p,platform)
      if(args.includes('--no-wait'))return JSON.stringify({verification_url:'https://accounts.feishu.cn/auth?x=a%2Fb',device_code:'not-public'})
      if(args.includes('qrcode')||args.includes('--output-qrcode'))await fs.writeFile(path.join(d,'authorize.png'),Buffer.from('89504e470d0a1a0a49454e4400000000','hex'))
      if(args.includes('--device-code')||args.includes('init')){await wait;authenticated=true;return '{}'}
      if(args.includes('status'))return JSON.stringify({identities:{bot:{available:true},user:{available:authenticated}}})
      if(args.includes('show'))return 'Status: authorized'
      if(args.includes('+fetch')||args.includes('get'))return JSON.stringify({data:{document:{content:'已读取的测试正文',title:'一次测试'}}})
      return '{}'
    }
  });t.after(close)
  assert((await document(member,{platform,url})).error)
  const start=await access(member,{platform,action:'start'}),poll={platform,action:'poll',sessionId:start.sessionId}
  assert.equal((await access(other,poll)).status,'expired')
  let result
  for(let i=0;i<50;i++){result=await access(member,poll);if(result.qr)break;await delay(8)}
  assert(result.qr.startsWith('data:image/png'));assert(!JSON.stringify(result).includes('not-public'))
  if(platform==='feishu')assert.equal(result.verificationUrl,'https://accounts.feishu.cn/auth?x=a%2Fb')
  finish()
  for(let i=0;i<50;i++){result=await access(member,poll);if(result.status==='authorized')break;await delay(8)}
  assert.equal(result.status,'authorized')
  assert((await document(other,{platform,url})).error)
  assert.equal((await document(member,{platform,url})).text,'已读取的测试正文')
  assert(!calls.some(c=>c.includes('bot')))
  if(platform==='feishu')assert(calls.at(-1).includes('user'))
})
test('cancelled QR authorization cannot change a user identity',async t=>{
  const {root}=await fixture(t)
  const {access,close}=createAccess(root,{prepare:async()=>{},command:async()=>{await delay(15);return '{}'}});t.after(close)
  const start=await access(member,{platform:'wecom',action:'start'})
  await access(member,{platform:'wecom',action:'cancel',sessionId:start.sessionId})
  await delay(35)
  assert.equal((await access(member,{platform:'wecom',action:'status'})).status,'idle')
})
test('Office extraction supports real Excel 97 and modern workbooks, excludes hidden sheets and rejects invalid files',async()=>{
  const x=require('xlsx'),w=x.utils.book_new()
  x.utils.book_append_sheet(w,x.utils.aoa_to_sheet([['品类','数量'],['游戏',5]]),'客户需求')
  x.utils.book_append_sheet(w,x.utils.aoa_to_sheet([['不公开']]),'内部');x.utils.book_set_sheet_visibility(w,'内部',1)
  for(const ext of ['xls','xlsx']){
    const data=await parseOffice({filename:'abc.'+ext,file_data:x.write(w,{type:'base64',bookType:ext})})
    assert.match(data.text,/游戏\s+5/);assert(!data.text.includes('不公开'))
  }
  const bad=await parseOffice({filename:'file.xls',file_data:'ZmlsZQ=='})
  assert(bad.error);assert(!bad.text)
})
test('legacy Word uses the selected piece table and does not scan unreferenced bytes',async()=>{
  const cfb=require('xlsx').CFB,doc=cfb.utils.cfb_new(),main=Buffer.alloc(4096),table=Buffer.alloc(4096)
  const content='商单需求\r首段提问\r'
  main.writeUInt16LE(0xa5ec,0);main.writeUInt16LE(0xc1,2);main.writeUInt16LE(0x200,10)
  main.writeUInt32LE(content.length,0x4c);main.writeUInt32LE(0,0x1a2);main.writeUInt32LE(21,0x1a6)
  main.write(content+'未引用片段',1024,'utf16le');table[0]=2;table.writeUInt32LE(16,1);table.writeUInt32LE(content.length,9);table.writeUInt32LE(1024,15)
  cfb.utils.cfb_add(doc,'WordDocument',main);cfb.utils.cfb_add(doc,'1Table',table)
  const data=await parseOffice({filename:'客户.doc',file_data:cfb.write(doc,{type:'buffer'}).toString('base64')})
  assert.equal(data.text,'商单需求\n首段提问')
})
test('new studio routes require a real authenticated identity and POST before any operation',async t=>{
  const {root}=await fixture(t);const routes=createAssistantRoutes(root)
  assert.equal(Object.keys(routes).length,6)
  for(const [path,handle] of Object.entries(routes)){
    assert(path.startsWith('/api/agent/studio/'))
    for(const body of [{_method:'POST',user_id:1},{_auth:member,_method:'GET'}])assert((await new Promise(r=>handle(body,r))).error)
  }
})

test('Feishu reads the selected worksheet, including later rows, and rejects clipped responses',async()=>{
  const url='https://example.feishu.cn/sheets/demo?sheet=Target'
  const ranges=[]
  const info={data:{sheets:[{sheet_id:'Other',title:'非目标表',row_count:16,column_count:3},{sheet_id:'Target',title:'第二页',row_count:2013,column_count:27}]}}
  const result=await readSheet(async args=>{
    assert(args.includes('user'))
    if(args.includes('+workbook-info'))return info
    assert(args.includes('Target'));assert(args.includes('--skip-hidden'));assert(!args.includes('Other'))
    ranges.push(args[args.indexOf('--range')+1]);return {data:{annotated_csv:`[row=1] 第一栏,第${ranges.length}页`}}
  },url)
  assert.equal(result.title,'第二页');assert.equal(result.text,'第一栏,第1页\n第一栏,第2页')
  assert.deepEqual(ranges,['A1:AA1500','A1501:AA2013'])
  const partial=await readSheet(async args=>args.includes('+workbook-info')?info:{data:{annotated_csv:'部分内容',has_more:true}},url)
  assert(partial.error);assert(!partial.text)
  assert((await readSheet(async()=>info,url+'BAD')).error)
})
test('WeCom accepts a document returned in its own temporary output folder only',async t=>{
  const {root}=await fixture(t)
  const url='https://doc.weixin.qq.com/doc/test'
  const result=await readWecom(async args=>{
    const relative=path.join(args[args.indexOf('--output-dir')+1],'doc_content.txt')
    await fs.writeFile(path.join(root,relative),'文件型正文')
    return {name:'文档标题',file_path:relative,errcode:0}
  },url,root)
  assert.equal(result.text,'文件型正文');assert.equal(result.title,'文档标题')
  const guard=path.join(root,'other.txt');await fs.writeFile(guard,'其他内容')
  await assert.rejects(readWecom(async()=>({file_path:guard}),url,root))
  assert.equal(await fs.readFile(guard,'utf8'),'其他内容')
  assert(!(await fs.readdir(root)).some(n=>n.startsWith('document-')))
})
test('replaced or cancelled login jobs clean up only their own session folders',async t=>{
  const {root}=await fixture(t),platform='wecom'
  const {access,close}=createAccess(root,{prepare:async(_,dir)=>fs.mkdir(dir,{recursive:true}),command:async()=>{await delay(25);throw new Error('cancelled')}});t.after(close)
  const first=await access(member,{platform,action:'start'})
  const second=await access(member,{platform,action:'start'})
  assert.equal((await access(member,{platform,action:'cancel',sessionId:first.sessionId})).status,'expired')
  await access(member,{platform,action:'cancel',sessionId:second.sessionId})
  const parent=path.join(root,'data','assistant-access','1',platform)
  for(let i=0;i<36;i++){await delay(15);if(!(await fs.readdir(parent)).length)break}
  assert.deepEqual(await fs.readdir(parent),[])
})
