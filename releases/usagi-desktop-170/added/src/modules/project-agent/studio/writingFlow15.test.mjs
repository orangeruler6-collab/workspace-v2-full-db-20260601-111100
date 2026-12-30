import test from 'node:test'
import assert from 'node:assert/strict'
import { createLocalWriter, nextScope } from '../../../api/desktopAgy.mjs'
import { newProject } from './model.mjs'
import { analyzeExample, researchEvidence } from './authoring.mjs'
import { modelContext } from './skills.mjs'
import { runWork } from './workflow.mjs'

const clips=[1,2,3].map(i=>({
  url:'https://www.douyin.com/video/701010101010101000'+i,title:'老街游记 '+i,caption:'第'+i+'次探店',author:'测试作者'+i,platform:'douyin'
}))
const segments=[
  {id:'a',startMs:0,endMs:2800,text:'老街还藏着什么？'},
  {id:'b',startMs:2800,endMs:6100,text:'转身撞见了糖画铺。'},
  {id:'c',startMs:6100,endMs:9400,text:'你会先去哪家？'}
]
const transcript=segments.map(s=>s.text).join('')
const original={text:transcript,segments,durationMs:9400,timestampSource:'asr_utterance',author:'测试作者',title:'老街游记',
  sourceStats:{likeCount:93456,playCount:112233},mediaUrl:'/uploads/cache/clip.mp4'}
const outline={sections:[{title:'跟着糖香进老街',points:['跟拍老师傅的手']},{title:'找下一家',points:['提问']}],reply:'从闻到糖香开始，最后再问路。',
  quotes:{opening:'老街还藏着什么？',pivot:'未出现的台词',closing:'你会先去哪家？'},timecodes:{opening:{startMs:775}}}

function lab(opts={}){
  const p=newProject(),controller=new AbortController(),calls=[],searches=[],transcribes=[]
  const api={local:true,async chatMinimax({system,prompt}){
    calls.push({system,prompt})
    if(system.includes('只确认选题方向'))return JSON.stringify({topic:'老街游玩',direction:'跟着香味走进老街，好吗？',keyword:'老街游记'})
    if(system.includes('正在决定是否参考'))return '先搜老街游记看看同行怎么开场吗？'
    if(system.includes('你现在只看到了')){
      const {作品}=JSON.parse(prompt),id=作品[0].id
      return JSON.stringify({recommended:id,items:[{id,why:'标题有空间感',idea:'保留问题'}]})
    }
    if(system.includes('成稿。只返回'))return '新的版本'
    if(system.includes('只返回合法 JSON'))return JSON.stringify(outline)
    if(system.includes('只返回 JSON {"action"'))return JSON.stringify({action:'chat',reply:'建议先核对这段。'})
    return '建议只参考开头。'
  },async generatePublishCopy(body){searches.push(body);return {research:{references:clips}}},
  async transcribeWorkbenchVideo(body){transcribes.push(body);return original},...opts}
  const env={api,signal:controller.signal,guard:()=>controller.signal.throwIfAborted(),progress(){}}
  const run=(message='',action='message',data={})=>runWork(p,{message,action,...data},env)
  const prepare=async()=>{await run('跟拍老街师傅','start');await run('方向可以');await run('就搜这个')}
  return {p,run,calls,searches,transcribes,prepare,controller,api}
}

test('local AGY drives the direction and search offer through its scoped desktop bridge',async t=>{
  const {p,api,run,searches}=lab()
  const requests=[],before=globalThis.window
  t.after(()=>{if(before===undefined)delete globalThis.window;else globalThis.window=before})
  globalThis.window={usagiDesktop:{agy:{onEvent(){return ()=>{}},async run(input){
    requests.push(input)
    const text=input.prompt.includes('只确认选题方向')?JSON.stringify({topic:'访谈',direction:'只讲这一家如何？',keyword:'糖画'}):'你希望看看同类视频吗？'
    return {ok:true,text}
  }}}}
  api.chatMinimax=createLocalWriter(()=>nextScope('copy',p.id),()=>{})
  await run('老街糖画','start')
  await run('','confirmDirection')
  assert.equal(p.guide,'offer')
  assert.equal(requests.length,2)
  assert(requests.every(r=>r.scope==='copy:'+p.id))
  assert.match(requests[1].prompt,/只讲这一家/)
  assert.equal(p.thread.at(-1).text,'你希望看看同类视频吗？')
  assert.equal(searches.length,0)
})

test('a public keyword is confirmed, comparison does not choose and an alternate reuses that search',async()=>{
  const {p,run,prepare,calls,searches,transcribes}=lab()
  await prepare()
  assert.deepEqual(searches.map(s=>s.sourceText),['老街游记'])
  assert.equal(p.guide,'results')
  assert.equal(p.research.recommended,'dy-1')
  await run('继续')
  await run('第一条和第二条哪个更好？')
  assert.equal(p.thread.at(-1).kind,'discuss')
  assert.equal(JSON.parse(calls.at(-1).prompt).搜索结果[1].依据,'标题初筛')
  await run('换一条，想要更有悬念的')
  assert.equal(p.research.recommended,'dy-2')
  assert.equal(JSON.parse(calls.at(-1).prompt).作品.length,2)
  assert.equal(searches.length,1)
  assert.equal(transcribes.length,0)
  await run('用你推荐的')
  assert.equal(p.picked,'dy-2')
  assert.equal(transcribes[0].url,clips[1].url)
  assert.equal(transcribes[0].withTimestamps,true)
  assert.equal(p.guide,'outline')
  assert.equal(p.draft,'')
})

test('candidate selection by click and by voice share verified evidence, manual outline review and rejection',async()=>{
  for(const clicked of [true,false]){
    const {p,run,prepare,transcribes}=lab()
    await prepare()
    if(clicked)await run('','choose',{rowId:'dy-3',researchId:p.research.id})
    else await run('帮我转写第三条')
    assert.equal(p.picked,'dy-3')
    assert.equal(transcribes.length,1)
    const analysis=p.thread.at(-1).analysis
    assert.deepEqual(analysis.quotes,{opening:segments[0].text,closing:segments[2].text})
    assert.deepEqual(analysis.timecodes,{opening:{startMs:0,endMs:2800,segmentId:'a'},closing:{startMs:6100,endMs:9400,segmentId:'c'}})
    assert.deepEqual(researchEvidence(p)[2].时间码,analysis.timecodes)
    await run('继续')
    assert.equal(p.thread.at(-1).kind,'discuss')
    assert.equal(p.draft,'')
    await run('不满意')
    await run('可以')
    assert.equal(p.outlineRejected,true)
    assert.equal(p.draft,'')
    await run('把开头改成采访')
    assert.equal(p.guide,'outline')
    assert.equal(p.draft,'')
    await run('确认大纲，开始写稿')
    assert.equal(p.draft,'新的版本')
    assert.equal(p.locked,true)
  }
})

test('out-of-range and unapproved or ambiguous selections cannot cause external actions or drafting',async()=>{
  const {p,run,prepare,searches,transcribes,api}=lab()
  await prepare()
  await run('参考第99条')
  assert.match(p.thread.at(-1).text,/只有 3 条/)
  api.chatMinimax=async()=>JSON.stringify({action:'draft',reply:'先确定选哪条。'})
  for(const line of ['不要选第二条','别再推荐','参考第二条吗？','选第一条还是第二条？','继续'])await run(line)
  assert.equal(searches.length,1)
  assert.equal(transcribes.length,0)
  assert.equal(p.draft,'')
  assert.equal(p.picked,'')
})

test('direct references retain timed text and real metadata, then selection reuses the full source without a second ASR',async()=>{
  const {p,run,transcribes}=lab()
  await run('这次聚焦老街 '+clips[0].url+'?from=test')
  const source=p.sources[0]
  assert.equal(source.text,transcript)
  assert.deepEqual(source.segments,segments)
  assert.deepEqual(source.stats,{likes:93456})
  assert.equal(source.durationSec,9.4)
  assert(!source.mediaUrl)
  assert.equal(p.guide,'direction')
  await run('方向可以')
  await run('搜吧')
  await run('参考第一条')
  assert.equal(p.picked,'dy-1')
  assert.equal(transcribes.length,1)
  assert.equal(p.research.rows[0].transcriptOrigin,'项目已有转写')
  assert.equal(p.thread.at(-1).analysis.timecodes.opening.startMs,0)
})

test('clip citations stay partial, keep zero-based timing and preserve the active outline',async()=>{
  const {p,run,prepare,calls,transcribes}=lab()
  await prepare()
  const part={...clips[0],text:segments[0].text,startMs:0,endMs:2800,kind:'时间码选段',active:true,pending:true}
  p.sources.push(part)
  await run('参考第一条')
  assert.equal(transcribes.length,1)
  const copy=structuredClone(p.sections)
  part.pending=true
  await run('','start')
  assert.equal(p.guide,'outline')
  assert.deepEqual(p.sections,copy)
  assert.equal(p.picked,'dy-1')
  assert.equal(p.draft,'')
  assert.equal(part.pending,undefined)
  const selected=modelContext(p).选中素材[0]
  assert.deepEqual(selected,{title:part.title,type:part.kind,startMs:0,endMs:2800,text:part.text,platform:'douyin'})
  assert.deepEqual(JSON.parse(calls.at(-1).prompt).本轮资料.选中素材[0],selected)
})

test('an assumed timestamp, repeated line, title or caption can never authenticate a jump target',async()=>{
  const {p}=lab()
  for(const variant of [{timestampSource:'estimated'},{transcript:transcript+'文'.repeat(12600)+segments[0].text},{segments:[...segments,{...segments[0],id:'d',startMs:9800,endMs:9999}]},{transcript:clips[0].caption},{transcript:clips[0].title},{source:'metadata'}]){
    const row={...clips[0],transcript,segments,...variant}
    const {analysis}=await analyzeExample(async()=>JSON.stringify(outline),row,p,{})
    assert(!analysis.timecodes.opening)
    if(!analysis.spoken)assert.deepEqual(analysis.quotes,{})
  }
})

test('transcript errors keep the project, do not fall back to titles and retry only on a missing desktop endpoint',async()=>{
  const {p,run,prepare,api}=lab()
  await prepare()
  let fallbacks=0
  api.transcribeVideo=async()=>{fallbacks++;return original}
  api.transcribeWorkbenchVideo=async()=>{throw Object.assign(Error('授权失败'),{status:403})}
  await run('用第一条')
  assert.equal(fallbacks,0)
  assert.equal(p.thread.at(-1).kind,'no-transcript')
  assert.equal(p.sections.length,0)
  api.transcribeWorkbenchVideo=async()=>{throw Object.assign(Error('旧版'),{status:404})}
  await run('重试转写')
  assert.equal(fallbacks,1)
  assert.equal(p.picked,'dy-1')
})

test('a spoken request for the current topic respects an edited public query, and a failed clip can be used by title only',async()=>{
  const {p,run,api,searches}=lab()
  await run('老街怎么拍','start')
  await run('方向可以')
  await run('关键词改成 老街师傅')
  assert.equal(searches.length,0)
  await run('去抖音搜索这个选题')
  assert.deepEqual(searches.map(s=>s.topicHint),['老街师傅'])
  await run('换一个')
  assert.equal(p.research.recommended,'dy-2')
  api.transcribeWorkbenchVideo=async()=>({text:clips[2].caption,source:'metadata'})
  await run('第三条')
  assert.equal(p.thread.at(-1).kind,'no-transcript')
  await run('只参考标题')
  assert.equal(p.picked,'dy-3')
  assert.equal(p.thread.at(-1).analysis.spoken,false)
  assert.deepEqual(p.thread.at(-1).analysis.timecodes,{})
  assert.equal(p.draft,'')
})

test('cancelled timed transcription cannot mutate the selected sample',async()=>{
  const {p,run,prepare,api,controller}=lab()
  await prepare()
  api.transcribeWorkbenchVideo=async()=>{controller.abort();return original}
  await assert.rejects(run('参考第二条'),{name:'AbortError'})
  assert.equal(p.picked,'')
  assert.equal(p.research.rows[1].transcript,undefined)
  assert.equal(p.sections.length,0)
})
