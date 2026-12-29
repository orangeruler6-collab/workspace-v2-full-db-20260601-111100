import test from 'node:test'
import assert from 'node:assert/strict'
import {
  addVersion, changeCopyTopic, indexMention, intentFor, newProject, newWorkspace, parseSections,
  publicTopic, readResearchAdvice, readTranscript, restoreVersion, restoreWorkspace,
  samplesFromResult, shortHeadline, videoLink
} from './model.mjs'
import { analyzeExample, historyFor, modelReply, serviceError, topicForSearch } from './authoring.mjs'
import { modelContext, relevantMaterials, skillContext, skillFromMarkdown, skillMarkdown } from './skills.mjs'
import { pushMessage, runWork, updateCommentLink, workIntent } from './workflow.mjs'
import { diagramLayout } from './diagram.mjs'

const topic='双人海岛生存挑战'
const script='两个人要靠什么度过第一晚？我只带了鱼竿。结果船上有一盏灯。你会选哪一个？'
const url=n=>`https://www.douyin.com/video/${String(n).padStart(18,'7')}`
const rows=Array.from({length:12},(_,i)=>({
  platform:'douyin',title:`海岛挑战第 ${i+1} 天 #挑战 #双人求生`,url:url(i+1),
  author:`样片${i+1}`,stats:{views:365,likes:50,favorites:0}
}))
const research={references:rows,usedQueries:[topic],failedQueries:[]}
const advice={recommended:'dy-11',items:[{id:'dy-11',why:'提出了难题',idea:'开头先抛出赌约'},{id:'fake',why:'虚构'}]}
const outline={reply:'先讲清赌约',angle:'赌约',opening:'选一件装备',pivot:'发现意外线索',closing:'回到选择',
  evidence:'不存在的引文',quotes:{opening:'两个人要靠什么',pivot:'从未说过的话',closing:'你会选哪一个？'},
  sections:[{title:'赌约',points:['开头给出选择','各自行动']},{title:'意外收获',points:['回扣开头']}]}

function lab(overrides={}) {
  const records=[],controller=new AbortController()
  const {signal}=controller
  const api={
    generatePublishCopy:async()=>({research}),
    transcribeVideo:async()=>({source:'asr',text:script}),
    chatMinimax:async({system})=>{
      if(system.includes('你现在只看到了'))return JSON.stringify(advice)
      if(system.includes('成稿。只返回'))return '我们的新稿'
      if(system.includes('细化执行方案'))return '当前这一节的执行内容'
      if(system.includes('只返回合法 JSON'))return JSON.stringify(outline)
      return '仅给具体建议'
    },
    generateCommentsResilient:async()=>({commentItems:[{text:'新问题？'}]}),
    ...overrides
  }
  const tracked=Object.fromEntries(Object.entries(api).map(([key,call])=>[key,(...args)=>{
    records.push({key,args});return call(...args)
  }]))
  const env={api:tracked, signal, guard:()=>signal.throwIfAborted(), progress:()=>{},
    style:{rawStyle:'只用短句'},skills:'优先讲故事'}
  return {records,controller,env,by:key=>records.filter(r=>r.key===key).map(r=>r.args),
    run:(p,input)=>runWork(p,typeof input==='string'?{message:input}:input,env)}
}

test('the first turn searches only the public topic and compares all twelve without transcription or a draft',async()=>{
  const p=newProject(),t=lab()
  p.sources=[{title:'项目内部',text:'只供团队参考',active:true}];p.preferences='约定';p.angle='做成悬念'
  await t.run(p,topic)
  assert.deepEqual(t.records.map(r=>r.key),['generatePublishCopy','chatMinimax'])
  const [body,options]=t.records[0].args
  assert.deepEqual(body,{platform:'douyin',sourceText:topic,topicHint:topic,researchOnly:true,candidateCount:1})
  assert.equal(options.signal,t.controller.signal)
  const request=JSON.parse(t.records[1].args[0].prompt)
  assert.equal(request.作品.length,12)
  assert.equal(request.作品.some(row=>row.url),false)
  assert.equal(request.切入点,p.angle)
  assert.equal(p.thread.at(-1).rowId,'dy-11')
  assert.match(p.thread.at(-1).text,/用第 11 条/)
  assert.equal(p.thread.at(-1).text.includes('#挑战'),false)
  assert.equal(p.draft,'');assert.equal(p.picked,'');assert.equal(p.sections.length,0)
  assert.deepEqual(p.research.rows[0].stats,{likes:50})
})

test('link validation, duplicate references, incomplete stats and hallucinated recommendations',()=>{
  const valid=url(7)
  assert.equal(videoLink(`复制口令 ${valid}。`),valid)
  for(const bad of ['https://www.douyin.com.evil.invalid/video/8','https://www.douyin.com:123/video/1','https://www.douyin.com/user/4','https://www.bilibili.com/video/BV1ABC']){
    assert.equal(videoLink(bad),'')
  }
  const list=samplesFromResult({research:{references:[null,{},rows[0],{...rows[0],url:rows[0].url+'?x=1'}, {...rows[1],platform:'bilibili'}]}})
  assert.equal(list.length,1)
  assert.equal(readResearchAdvice(JSON.stringify(advice),list),null)
  assert.equal(readResearchAdvice('{"recommended":"dy-1","items":[]}',list),null)
  assert.equal(readResearchAdvice('这次没有足够证据',list),null)
  assert.equal(shortHeadline('我们的选择 #话题 #同题'),'我们的选择')
})

test('choosing a different numbered source transcribes only that source and verifies each evidence fragment',async()=>{
  const t=lab(),p=newProject()
  await t.run(p,topic);await t.run(p,'用第二条做参考')
  assert.equal(t.by('transcribeVideo').length,1)
  assert.equal(t.by('transcribeVideo')[0][1],rows[1].url)
  assert.equal(p.picked,'dy-2')
  assert.equal(p.thread.at(-1).analysis.spoken,true)
  assert.deepEqual(p.thread.at(-1).analysis.quotes,{opening:'两个人要靠什么',closing:'你会选哪一个？'})
  assert.equal(p.thread.at(-1).analysis.evidence,'')
  assert.equal(p.draft,'');assert.equal(p.tab,'map')
  p.sections[0].title='我改过的标题'
  await t.run(p,'确认')
  const draft=JSON.parse(t.records.at(-1).args[0].prompt)
  assert.equal(draft.创作上下文.当前大纲[0].标题,'我改过的标题')
  assert.equal(draft.创作上下文.参考样片.转写,script)
  assert.equal(p.draft,'我们的新稿')
})

test('asking for a different recommendation reuses the list, excludes the previous suggestion and respects approval',async()=>{
  const t=lab(),p=newProject()
  await t.run(p,topic)
  const next=lab({chatMinimax:async ({system,prompt})=>{
    if(!system.includes('你现在只看到了'))return JSON.stringify(outline)
    const data=JSON.parse(prompt)
    assert.equal(data.作品.length,11)
    assert.equal(data.作品.some(v=>v.id==='dy-11'),false)
    assert.match(data.选片偏好,/反转/)
    return JSON.stringify({recommended:'dy-8',items:[{id:'dy-8',why:'结局有反转',idea:'强调意外发现'}]})
  }})
  await next.run(p,'换一条推荐，想看有反转的')
  assert.equal(p.research.recommended,'dy-8')
  assert.equal(p.research.rows[10].why,'提出了难题')
  assert.equal(next.records.length,1)
  await next.run(p,'好的')
  assert.equal(p.picked,'dy-8')
  assert.equal(next.by('transcribeVideo')[0][1],rows[7].url)
  assert.equal(p.draft,'')
})

test('a missing, outdated or out of range clip is never replaced by the default recommendation',async()=>{
  const t=lab(),p=newProject();await t.run(p,topic)
  for(const message of ['用第零条','用第十三条','选第99条','参考第200条']){
    await assert.rejects(t.run(p,message),/指定的样片/)
  }
  await assert.rejects(t.run(p,{action:'choose',researchId:'expired',rowId:'dy-2'}),/指定的样片/)
  assert.equal(t.by('transcribeVideo').length,0)
  assert.equal(indexMention('第十一条'),10)
  await t.run(p,'就用你推荐的')
  assert.equal(t.by('transcribeVideo')[0][1],rows[10].url)
})

test('only clearly stated writing actions can change content, questions leave the draft untouched',async()=>{
  const p=newProject(),t=lab()
  await t.run(p,'你好')
  assert.equal(p.topic,'');assert.equal(t.records.length,0)
  await t.run(p,'我只想讨论一下为什么选这个角度')
  assert.equal(p.topic,'');assert.equal(t.by('generatePublishCopy').length,0)
  assert.equal(intentFor(p,'为什么新手总在第一天失败？'),'search')
  await t.run(p,topic)
  for(const text of ['为什么你推荐第十一条？','对比一下第一条和第二条','我想先讨论一下框架','哪一条适合我？']){
    const count=t.records.length;await t.run(p,text)
    assert.equal(t.records.length,count+1);assert.equal(p.thread.at(-1).kind,'discuss')
  }
  assert.equal(t.by('transcribeVideo').length,0);assert.equal(p.draft,'')
})

test('a search retry retains the topic and an explicit keyword changes only the search term',async()=>{
  const t=lab(),p=newProject();await t.run(p,topic)
  await t.run(p,'重新搜双人荒岛挑战')
  assert.equal(t.by('generatePublishCopy').at(-1)[0].topicHint,'双人荒岛挑战')
  assert.equal(p.topic,topic)
  assert.equal(JSON.parse(t.records.at(-1).args[0].prompt).选题,topic)
  await t.run(p,'换个关键词，生存教学')
  assert.equal(p.research.topic,'生存教学')
  const id=p.research.id
  const empty=lab({generatePublishCopy:async()=>({research:{references:[]}})})
  await assert.rejects(empty.run(p,{action:'search',keyword:'无人岛'}),/没有搜到/)
  assert.equal(p.research.id,id);assert.equal(empty.records.length,1)
})

test('generic prompts and private details are excluded from Douyin and no API receives them for keyword extraction',async()=>{
  const p=newProject()
  for(const input of ['你好','写文案','想写文案','继续','在吗','先搜样片','帮我写一篇文案']){
    await assert.rejects(topicForSearch(p,input,()=>assert.fail('unexpected planner')),/选题/)
  }
  for(const input of ['未公开的内部资料','客户预算 8 万','联系方式 13'+'123456789','邮件 info'+'@example.test']){
    assert.equal(publicTopic(input),'')
    const t=lab();await assert.rejects(t.run(newProject(),input),/公开/);assert.equal(t.records.length,0)
  }
  const text=await topicForSearch(p,'做双人挑战，需要写500字，悬念开场',async()=>JSON.stringify({topic,words:500,angle:'第一夜'}))
  assert.equal(text,topic);assert.equal(p.angle,'第一夜')
})

test('a metadata fallback is never treated as speech, manual transcript and headline-only analyses stay distinct',async()=>{
  const t=lab({transcribeVideo:async()=>({source:'metadata',text:'作品名称'})}),p=newProject()
  await t.run(p,topic);await t.run(p,'选第3条')
  assert.equal(p.thread.at(-1).kind,'no-transcript');assert.equal(p.sections.length,0)
  await t.run(p,{action:'headline',rowId:'dy-3'})
  const titleOnly=p.thread.at(-1)
  assert.equal(titleOnly.analysis.spoken,false);assert.deepEqual(titleOnly.analysis.quotes,{})
  p.research.rows[2].transcript=script
  await t.run(p,{action:'choose',rowId:'dy-3'})
  assert.equal(t.by('transcribeVideo').length,1)
  assert.equal(p.thread.at(-1).analysis.spoken,true)
  assert.equal(titleOnly.analysis.spoken,false);assert.deepEqual(titleOnly.analysis.quotes,{})
  await t.run(p,{action:'headline',rowId:'dy-3'})
  assert.equal(modelContext(p).参考样片.转写,'')
})

test('manual clips may be analyzed without a search and reused after a model error',async()=>{
  const t=lab({chatMinimax:async()=>'{no-json}'}),p=newProject()
  assert.equal(workIntent(p,url(1)),'manual')
  await assert.rejects(t.run(p,url(1)),/清晰/)
  assert.equal(p.research.rows[0].transcript,script)
  const retry=lab()
  await retry.run(p,{action:'manual',url:url(1),retry:true})
  assert.equal(retry.by('transcribeVideo').length,0);assert.equal(p.research.rows.length,1)
  assert.equal(p.sections.length,2);assert.equal(p.thread.filter(m=>m.role==='user').length,1)
})

test('changing the subject preserves old text as a version and keeps it out of the next model prompt and history',async()=>{
  const t=lab(),p=newProject();await t.run(p,topic);await t.run(p,'选第三条');await t.run(p,'继续')
  p.draft='上次手动修改的段落'
  pushMessage(p,'user','上次临时要求')
  await t.run(p,'换个选题，太空航行')
  assert.equal(p.topic,'太空航行');assert.equal(p.research.topic,'太空航行')
  assert.equal(p.picked,'');assert.equal(p.sections.length,0);assert.equal(p.angle,'')
  assert.equal(p.draftStale,true)
  assert.equal(historyFor(p).some(m=>m.content==='上次临时要求'),false)
  const old=p.versions[0]
  await t.run(p,'选第二条');await t.run(p,'确认')
  assert.equal(p.draftStale,false)
  const request=t.records.at(-1).args[0]
  assert.equal(JSON.parse(request.prompt).待修改原稿,'')
  assert.doesNotMatch(JSON.stringify(request),/上次临时要求|上次手动修改的段落/)
  restoreVersion(p,old)
  assert.equal(p.topic,topic);assert.equal(p.draft,'上次手动修改的段落')
  assert.equal(modelContext(p).参考样片.作者,rows[2].author)
  assert.equal(modelContext(p).参考样片.转写,script)
})

test('skipping research and later dropping the chosen clip do not reuse that clip when outlining',async()=>{
  const t=lab(),p=newProject()
  await t.run(p,'不用搜抖音，做一条荒岛生存的文案')
  assert.equal(p.searchFirst,false);assert.equal(t.by('generatePublishCopy').length,0)
  assert.equal(p.topic,'荒岛生存');assert.equal(p.tab,'map')
  await t.run(p,{action:'search',keyword:topic});await t.run(p,'用第二条')
  await t.run(p,'跳过样片')
  const request=t.records.at(-1).args[0]
  assert.equal(p.picked,'');assert.deepEqual(request.history,[])
  assert.equal(JSON.parse(request.prompt).创作上下文.参考样片,undefined)
})

test('canceled network work cannot replace the current project or post a late assistant reply',async()=>{
  const p=newProject(),t=lab({generatePublishCopy:async()=>{t.controller.abort();return {research}}})
  await assert.rejects(t.run(p,topic),{name:'AbortError'})
  assert.equal(p.research,null);assert.equal(p.thread.length,1)
  assert.equal(t.by('chatMinimax').length,0)
})

test('a late transcript after cancellation is ignored, a retry transcribes only the chosen row',async()=>{
  const p=newProject(),t=lab({transcribeVideo:async()=>{t.controller.abort();return {text:script}}})
  await t.run(p,topic)
  await assert.rejects(t.run(p,'用第二条'),{name:'AbortError'})
  assert.equal(p.picked,'');assert.equal(p.research.rows[1].transcript,undefined)
  const t2=lab();await t2.run(p,'用第二条');assert.equal(t2.by('transcribeVideo').length,1)
})

test('plan chapters require an approved outline, keep approved prose and fill only remaining blank chapters',async()=>{
  const t=lab(),p=newProject('plan')
  p.sources=[{title:'说明',text:'用海岛挑战吸引老玩家',active:true}]
  await t.run(p,'用现有素材搭纲')
  assert.equal(p.topic,'');assert.equal(p.sections.length,2)
  assert.match(t.records[0].args[0].prompt,/吸引老玩家/)
  await t.run(p,{action:'expandAll'});assert.equal(t.records.length,1)
  p.locked=true;p.sections[0].confirmed=true;p.sections[0].content='已经确认的文字'
  await t.run(p,'展开第一节');assert.equal(t.records.length,1)
  await t.run(p,{action:'expandAll'});assert.equal(t.records.length,2)
  assert.equal(p.sections[0].content,'已经确认的文字');assert.equal(p.sections[1].content,'当前这一节的执行内容')
  assert.match(t.records.at(-1).args[0].prompt,/已经确认的文字/)
})

test('comments use the current transcript and selected preferences, no outbound publishing operations',async()=>{
  const t=lab(),p=newProject('comment');p.voice='细节提问'
  await t.run(p,url(1))
  assert.deepEqual(t.records.map(r=>r.key),['transcribeVideo','generateCommentsResilient'])
  const payload=t.records.at(-1).args[0]
  assert.equal(payload.script,script);assert.match(payload.scenario,/细节提问/);assert.match(payload.scenario,/优先讲故事/)
  assert.equal(p.comments.length,1)
  updateCommentLink(p,url(2))
  assert.equal(p.videoText,'');assert.equal(p.videoFrom,'')
  const bad=lab({transcribeVideo:async()=>({text:'标题',fallback:true})})
  await assert.rejects(bad.run(p,{action:'comments'}),/口播/)
  assert.equal(p.comments[0].text,'新问题？')
  assert.equal(bad.by('generateCommentsResilient').length,0)
})

test('a title-only material is never silently submitted as the script for comments',async()=>{
  const t=lab(),p=newProject('comment')
  p.sources=[{kind:'仅标题',text:'视频标题',active:true}]
  await assert.rejects(t.run(p,{action:'comments'}),/视频文案/)
  assert.equal(t.records.length,0)
})

test('manual notes, reusable skills, and versions survive serialization, unselected materials are omitted',()=>{
  const data=newWorkspace(),p=data.projects[0];changeCopyTopic(p,topic)
  p.sources=[{active:false,text:'隐藏文本'},{title:'文章',text:'使用这段材料',active:true}]
  const rule=skillFromMarkdown('# 自然口播\n\n用短句说清楚。')
  const copy=skillFromMarkdown(skillMarkdown(rule))
  assert.equal(copy.name,rule.name);assert.equal(copy.body,rule.body)
  data.skills=[rule];data.stars=[rule.id]
  for(let i=0;i<15;i++){p.draft=String(i);addVersion(p,'保存')}
  const result=restoreWorkspace(JSON.parse(JSON.stringify(data)))
  assert.equal(result.projects[0].versions.length,10)
  assert.equal(result.stars[0],rule.id)
  assert.equal(relevantMaterials(result.projects[0]).length,1)
  assert.match(skillContext(result.skills,'口语','不要俚语'),/用短句说清楚/)
})

test('diagram collapse preserves data, export includes untruncated long text and leaves never overlap',()=>{
  const long='很长的中文内容'.repeat(12)
  const sections=parseSections([{title:long,points:[long,long,long]},{title:'第二段',points:['承接']}])
  const folded=diagramLayout(topic,sections,[sections[0].id]),full=diagramLayout(topic,sections,[],true)
  assert.equal(folded.branches[0].leaves.length,0)
  assert.equal(full.branches[0].title.join(''),long)
  assert.equal(full.branches[0].leaves[0].lines.join(''),long)
  const end=full.branches[0].leaves.at(-1)
  assert.ok(end.y+end.h<full.branches[1].leaves[0].y)
})

test('invalid model payloads, ASR failures and unrelated service errors remain safe',async()=>{
  for(const value of [{text:'与标题相同',title:'与标题相同'},{text:'转写失败'},{text:'说明',source:'fallback_caption'},{text:'说明',fallback:true}]){
    assert.equal(readTranscript(value),'')
  }
  assert.throws(()=>modelReply({reply:'<think>不可用</think>'}),/有效内容/)
  assert.doesNotMatch(serviceError(new Error('fetch https://example.invalid/')),/https/)
  await assert.rejects(analyzeExample(async()=>'{}',rows[0],newProject(),{}),/清晰/)
})
