import test from 'node:test'
import assert from 'node:assert/strict'
import { newProject,newWorkspace,restoreWorkspace } from './model.mjs'
import { runWork } from './workflow.mjs'
import { fileSource,splitReferences } from './references.mjs'
import { relevantMaterials } from './skills.mjs'
import { mergeWorkspaces } from './sync.mjs'

const dy='https://www.douyin.com/video/7123456789012345678'
const short='https://v.douyin.com/aBcDe/'
const bilibili='https://www.bilibili.com/video/BV1ab999'
const fs='https://example.feishu.cn/docx/abcdef'
const wecom='https://doc.weixin.qq.com/doc/abcdef'
const brief='客户预算 12345，内部资料，不要对外提供'
const direction={topic:'两人挑战',direction:'从第一晚的分工入手，可以吗？',keyword:'海岛挑战'}
const sections=[{title:'怎么分工',points:['两人选装备']},{title:'能否坚持到天亮',points:['揭晓结果']}]
function lab(overrides={}){
  const calls=[],ac=new AbortController(),p=newProject()
  const api={
    chatMinimax:async({system})=>{
      if(system.includes('只确认选题方向'))return JSON.stringify(direction)
      if(system.includes('只看到了同类作品'))return JSON.stringify({recommended:'dy-1',items:[{id:'dy-1',why:'标题有冲突'}]})
      if(system.includes('只返回合法 JSON'))return JSON.stringify({sections,reply:'先分工后看结局。'})
      return system.includes('只返回可直接编辑')?'测试成稿':'具体建议'
    },
    transcribeVideo:async()=>({text:'我们在天黑前定下两个目标，先选一件工具。',title:'测试作品'}),
    readDocument:async()=>({text:brief,title:'客户想法'}),
    generatePublishCopy:async()=>({research:{references:[{platform:'douyin',url:dy,title:'用一根鱼竿过夜？'},{platform:'douyin',url:short,title:'怎样在海岛生存'}]}}),
    ...overrides
  }
  const env={signal:ac.signal,guard:()=>ac.signal.throwIfAborted(),progress(){},api:Object.fromEntries(Object.entries(api).map(([k,v])=>[k,(...args)=>{calls.push([k,...args]);return v(...args)}]))}
  const run=(message='',action,extra={})=>runWork(p,{message,action,...extra},env)
  const by=k=>calls.filter(c=>c[0]===k)
  return {p,run,by,ac,calls}
}
test('the first message asks for direction, never searches or writes even for 直接写',async()=>{
  const {p,run,by}=lab()
  await run('直接写一篇双人海岛游戏文案')
  assert.equal(p.guide,'direction');assert.equal(p.draft,'');assert.equal(by('generatePublishCopy').length,0)
  await run('不满意');assert.equal(p.guide,'direction');assert.equal(by('chatMinimax').length,1)
  await run('改成朋友互坑的搞笑路线');assert.equal(by('chatMinimax').length,2)
  await run('方向可以');assert.equal(p.guide,'offer');assert.equal(by('generatePublishCopy').length,0)
})
test('daily reference box accepts mixed links, deduplicates canonical IDs, skips failed captions, retries only failed',async()=>{
  let failed=true
  const {p,run,by}=lab({transcribeVideo:async(platform,url)=>url===short&&failed?{source:'metadata',text:'只有作品简介'}:{text:'有证据的真实转写内容 '+platform}})
  p.referenceText=`链接一${dy}，链接二${short}、${bilibili}\n${dy}?from=abc`
  await run('需要有争议的悬念','start')
  assert.equal(p.sources.length,2);assert.equal(by('transcribeVideo').length,3);assert.equal(p.failedRefs.length,1)
  assert.equal(p.referenceText,'');assert.equal(p.guide,'direction');assert.equal(by('generatePublishCopy').length,0)
  assert.equal(JSON.stringify(by('chatMinimax')).includes('只有作品简介'),false)
  failed=false;await run('','retryLinks');assert.equal(by('transcribeVideo').length,4);assert.equal(p.failedRefs.length,0);assert.equal(p.sources.length,3)
})
test('sending documents from the composer detects brief, no suggested private query, approved words only',async()=>{
  const {p,run,by}=lab();await run(`${fs}\n${wecom}\n请整理需求`)
  assert.equal(p.referenceMode,'brief');assert.equal(by('readDocument').length,2);assert.equal(p.keyword,'')
  await run('','confirmDirection');await run('可以');await run('搜一下客户预算');await run('这段文字是内部资料')
  assert.equal(by('generatePublishCopy').length,0)
  await run('搜一下 海岛生存')
  const req=by('generatePublishCopy')[0][1];assert.equal(req.sourceText,'海岛生存');assert.equal(req.researchOnly,true)
  assert(!JSON.stringify(req).includes('客户'));assert.equal(p.guide,'results');assert.equal(p.research.rows.length,2)
})
test('an unsupported or failed link alone cannot be treated as evidence',async()=>{
  const {p,run,calls}=lab();await run('https://placeholder.test/video/1');assert.equal(calls.length,0);assert.equal(p.failedRefs.length,1);assert.equal(p.sources.length,0)
  assert.equal(splitReferences('https://u:p@v.douyin.com/1/').items.length,0)
  assert.equal(splitReferences('https://doc.weixin.qq.com.invalid/doc/abc').items[0].isDoc,false)
})
test('partial success survives cancellation and ignores a late response',async()=>{
  const {p,run,ac}=lab({transcribeVideo:async(platform,url)=>{if(url===short)ac.abort();return {text:'第一份材料'}}})
  await assert.rejects(run(`${dy} ${short}`),{name:'AbortError'});assert.equal(p.sources.length,1);assert.equal(p.sources[0].url,dy);assert.equal(p.direction,'')
})
test('a no-search run asks for outline review, revises on rejection, writes after approval and preserves versions',async()=>{
  const {p,run,by}=lab();await run('写双人海岛挑战');await run('可以');await run('不用搜了，直接看大纲')
  assert.equal(by('generatePublishCopy').length,0);assert.equal(p.guide,'outline');assert.equal(p.draft,'');assert.equal(p.locked,false)
  await run('不认可');assert.equal(p.draft,'');await run('把开头改成问句');assert.equal(p.draft,'');assert.equal(p.guide,'outline')
  await run('','draft');assert.equal(p.draft,'');await run('按这个大纲写成稿');assert.equal(p.draft,'测试成稿');assert(p.locked)
  await run('再短一点');assert(p.versions.some(v=>v.label==='上一版稿件'));assert.equal(p.guide,'draft')
  await run('改一版大纲');assert.equal(p.guide,'outline');assert(p.draftStale)
})
test('choosing from search transcribes only that work and waits for approval before a draft',async()=>{
  const {p,run,by}=lab();await run('海岛挑战');await run('好');await run('','search',{keyword:'海岛挑战'})
  assert.equal(by('transcribeVideo').length,0);assert(p.research.recommended)
  await run('参考第二条');assert.equal(by('transcribeVideo')[0][2],short);assert.equal(p.guide,'outline');assert.equal(p.draft,'')
  await run('','confirmDraft');assert.equal(p.guide,'draft');assert.equal(p.draft,'测试成稿')
})
test('staged commercial documents and composer share the same flow, bad files do not cancel valid ones',async()=>{
  const {p,run,by}=lab();await run('','files',{files:[{size:45,name:'合同.txt',text:async()=>brief},{size:10,name:'错的.exe'}]})
  assert.equal(p.sources.length,1);assert(p.sources[0].pending);assert.equal(p.referenceMode,'brief')
  await run('按客户要求走');assert(!p.sources[0].pending);assert.equal(p.guide,'direction');assert.equal(by('generatePublishCopy').length,0)
  await assert.rejects(fileSource({name:'a.pdf',size:21*1024*1024},{}),/20 MB/)
})
test('all active materials contribute within budget; inactive materials and titles never do',()=>{
  const p=newProject();p.sources=[...Array.from({length:13},(_,i)=>({title:String(i),text:'文'.repeat(12000),active:true})),{kind:'仅标题',active:true,text:'标题'},{active:false,text:'禁用'}]
  const refs=relevantMaterials(p);assert.equal(refs.length,13);assert.equal(refs.reduce((sum,i)=>sum+i.text.length,0),14000)
})
test('old projects migrate without losing work; merge does not overwrite a second device',()=>{
  const old=newWorkspace();const p=old.projects[0];p.tab='samples';p.draft='保留这个版本';delete p.guide
  const saved=restoreWorkspace(old);assert.equal(saved.projects[0].guide,'draft');assert.equal(saved.projects[0].tab,'brief')
  const a=structuredClone(saved),b=structuredClone(saved);a.projects[0].draft='甲';b.projects[0].draft='乙';b.projects[1].topic='计划'
  const {state,duplicates}=mergeWorkspaces(saved,a,b);assert.equal(duplicates,1);assert.equal(state.projects.length,4)
  assert.equal(state.projects.find(p=>p.id===state.current.copy).draft,'甲');assert(state.projects.some(p=>p.draft==='乙'));assert.equal(state.projects.find(p=>p.kind==='plan').topic,'计划')
})

test('a failed retry preserves good material, agreed direction and any newly typed references',async()=>{
  const {p,run,by}=lab({transcribeVideo:async(platform,url)=>url===short?{source:'metadata',text:'简介'}:{text:'这篇有真实的口播'}})
  await run(`做一期海岛 ${dy} ${short}`)
  assert.equal(p.sources.length,1);assert.equal(p.guide,'direction')
  p.referenceText=bilibili
  await run('','retryLinks');assert.equal(p.referenceText,bilibili)
  assert.equal(p.guide,'direction');assert.equal(p.failedRefs.length,1);assert.equal(p.sources.length,1)
  assert.equal(by('chatMinimax').length,1)
  p.referenceText='';await run('换个选题 写乐队演出')
  assert.equal(p.failedRefs.length,0);assert(!p.sources[0].active)
  assert(!JSON.stringify(by('chatMinimax').at(-1)).includes('真实的口播'))
})
test('a rejection is never interpreted as search permission, an affirmative decision or a keyword',async()=>{
  const {p,run,by}=lab();await run('写个挑战');await run('再改改');assert.equal(p.guide,'direction')
  await run('好');const keyword=p.keyword
  await run('不行');assert.equal(p.keyword,keyword);assert.equal(by('generatePublishCopy').length,0)
  await run('搜一下双人挑战');await run('不行');assert.equal(by('transcribeVideo').length,0);assert.equal(p.guide,'results')
  await run('跳过');await run('不行');await run('再改改');assert.equal(p.guide,'outline');assert(!p.draft)
})
test('two tabs of one Feishu workbook are different references but repeated links are deduplicated',()=>{
  const book='https://example.feishu.cn/sheets/test'
  const {items}=splitReferences(`${book}?sheet=abc ${book}?sheet=def ${book}?sheet=abc&range=1`)
  assert.equal(items.length,2)
})
test('first sync collapses empty defaults while preserving a local edit and remote projects',()=>{
  const a=newWorkspace(),b=newWorkspace();a.projects[0].text='刚刚输入';b.projects[1].name='服务端方案'
  const {state}=mergeWorkspaces(null,a,b);assert.equal(state.projects.length,3)
  assert.equal(state.current.copy,a.projects[0].id);assert.equal(state.current.plan,b.projects[1].id)
})
test('simultaneous custom skill and project edits retain both copies and each original binding',()=>{
  const saved=newWorkspace();saved.skills=[{id:'first',name:'口播',body:'最初'}];saved.projects[0].skillIds=['first']
  const a=structuredClone(saved),b=structuredClone(saved);a.projects[0].text='甲';b.projects[0].text='乙'
  a.skills[0].body='本地';b.skills[0].body='云端'
  const {state,duplicates}=mergeWorkspaces(saved,a,b);assert.equal(duplicates,2)
  const body=label=>state.skills.find(x=>x.id===state.projects.find(p=>p.text===label).skillIds[0]).body
  assert.equal(body('甲'),'本地');assert.equal(body('乙'),'云端')
})
