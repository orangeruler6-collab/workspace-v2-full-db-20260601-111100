import {
  addVersion, changeCopyTopic, clip, indexMention, intentFor, isSkipSearch, mergeSections, normalizedTopic,
  publicTopic, readTranscript, resetCopyFrame, shortHeadline, textOnly, topicChange, uid, videoLink
} from './model.mjs'
import {
  analyzeExample, composeOutline, discuss, expandSection, findExamples, historyFor,
  makeWriter, serviceError, suggestExample, topicForSearch, writeCopy
} from './authoring.mjs'
import { modelContext, relevantMaterials } from './skills.mjs'

export const actionLabels = {
  search:'先去抖音看同行怎么拍', recommend:'帮我比较这些样片', alternate:'换一条推荐，看看其他角度', choose:'参考这条，拆解口播',
  headline:'仅从标题提炼切入点', manual:'拆解我提供的视频', skip:'跳过样片，先搭框架',
  outline:'先搭一个大纲', draft:'按这个框架写成稿', discuss:'聊聊这个想法',
  expand:'细化这一节', expandAll:'写完剩余空白章节', audit:'帮我检查方案', transcribe:'提取视频文案', comments:'生成一组评论'
}

export function pushMessage(p, role, text, meta={}) {
  p.thread.push({id:uid(),role,text,at:Date.now(),contextId:p.contextId||'',...meta})
  p.updated=Date.now()
  if(p.thread.length>120)p.thread.splice(0,p.thread.length-120)
}

export function updateCommentLink(p, value, platform=p.platform) {
  const normalized=videoLink(value,platform)
  if(p.videoFrom && (normalized!==p.videoFrom || platform!==p.platform)){
    p.videoText='';p.videoTitle='';p.videoFrom=''
  }
  p.videoUrl=value;p.platform=platform
}

export function workIntent(p, text) {
  if(p.kind==='copy' && videoLink(text)&&!isSkipSearch(text)&&!/先别|先不|不用转写|只(?:想|要)?讨论/.test(text))return 'manual'
  if(p.kind==='comment'&& /先转写|提取文案|只转写/.test(text))return 'transcribe'
  return intentFor(p,text)
}

function chooseSection(p, sectionId, text) {
  const index=indexMention(text)
  if(index>=0)return p.sections[index]
  return p.sections.find(s=>s.id===(sectionId||p.focus))||p.sections[0]
}

function setOutline(p, next, label) {
  addVersion(p,label)
  p.sections=p.kind==='plan'?mergeSections(p.sections,next.sections):next.sections
  p.focus=p.sections[0]?.id||''
  p.locked=false
  if(next.angle&&!p.angle){p.angle=next.angle;p.suggestedAngle=next.angle}
  p.tab='map'
}

function selectedRow(p, data) {
  const reference=p.research
  if(!reference || (data.researchId && reference.id!==data.researchId))return null
  const index=indexMention(data.message)
  if(!data.rowId&&index>=0)return reference.rows[index]
  if(!data.rowId&&/(?:第|#|用|选|参考|拆解?)\s*[0-9零一二三四五六七八九十]/.test(data.message))return null
  return reference.rows.find(r=>r.id===(data.rowId||reference.recommended))
}

function attachVideo(p,url) {
  if(!url)throw new Error('请粘贴一条有效的抖音作品链接，分享口令里的链接也可以。')
  if(!p.research)p.research={id:uid(),topic:p.topic,rows:[],queries:[],failed:[],recommended:'',at:Date.now(),origin:'手动添加'}
  let row=p.research.rows.find(r=>r.url===url)
  if(!row){
    p.research.rows.push({id:uid(),url,title:'手动添加的抖音作品',manual:true,author:'',caption:'',stats:{},platform:'douyin'})
    row=p.research.rows.at(-1)
  }
  p.manualUrl=''
  return row
}

function commentPayload(p, skills, message) {
  const script=clip(p.videoText,24000)||relevantMaterials(p).filter(s=>s.type!=='仅标题').map(s=>s.text).join('\n')
  if(!script)throw new Error('先给我视频链接，或者粘贴、导入一段视频文案。')
  const scenario=[
    `评论风格为${p.voice}。请围绕原稿里看得见的细节写自然讨论，不虚构观众身份、个人经历或使用感受。`,
    p.angle, message.replace(/https?:\/\/\S+/g,''),skills
  ].filter(Boolean).join('\n')
  return {
    script, count:Math.max(5,Math.min(100,Math.round(Number(p.commentCount)||10))),
    scenario,videoUrl:videoLink(p.videoUrl,p.platform),mode:'comment',divergenceLevel:'medium',
    emojiLevel:p.emoji,fastMode:true,platform:p.platform,contentCategory:p.category||'game',
    commentReplyCount:0,commentLikeCount:0,includeDanmaku:false,danmakuCount:0
  }
}

// Each run is bound to one project and account. No result is applied after the owner changes.
export async function runWork(project, data, env) {
  const p=project
  const {api,signal,guard,progress,style,skills}=env
  const ask=makeWriter(api.chatMinimax,signal,guard)
  const reply=(text,meta={})=>{guard();pushMessage(p,'assistant',text,meta)}
  const context=()=>modelContext(p,style,skills)
  let message=clip(data.message,10000)
  let action=data.action||workIntent(p,message)
  const userLine=message||data.label||actionLabels[action]
  guard()
  if(action==='retopic'){
    const next=message.match(topicChange)?.[1]?.trim()
    if(next){
      const topic=await topicForSearch({topic:''},next,ask)
      guard()
      changeCopyTopic(p,topic)
      message=topic
      action=p.searchFirst?'search':'outline'
    }else action='clarify'
  }
  const history=historyFor(p)
  if(!data.retry)pushMessage(p,'user',userLine)
  if(action==='clarify'){
    p.tab='brief'
    reply(p.kind==='plan'?'这次要做什么方案？说说项目名、目标，或给我一份 Brief。':'这次想写什么选题？说个游戏、产品或具体事件。也可以把参考视频的抖音链接发给我。')
    return
  }
  if(p.kind==='comment'){
    const link=videoLink(message)||videoLink(message,'bilibili')
    if(link)updateCommentLink(p,link,videoLink(link)?'douyin':'bilibili')
    if(p.videoUrl.trim()&&!videoLink(p.videoUrl,p.platform))throw new Error('视频链接与平台不符。请检查链接，或清空链接后使用文案。')
    const url=videoLink(p.videoUrl,p.platform)
    if(action==='transcribe' || (url&&!p.videoText.trim())){
      if(!url)throw new Error('请先填入抖音或哔哩哔哩视频链接。')
      progress('正在提取视频口播')
      const result=await api.transcribeVideo(p.platform,url,signal,'tool')
      guard()
      const transcript=readTranscript(result)
      if(!transcript)throw new Error('没能提取到口播，请粘贴文案后再继续。')
      p.videoText=transcript;p.videoTitle=textOnly(result.title,140);p.videoFrom=url
      if(action==='transcribe'){p.tab='brief';reply(`提取了 ${transcript.length} 字。可以在右侧校对，再选评论风格。`);return}
    }
    if(!p.videoText.trim()&&!url&&message.length>=18&&!/生成|帮我写|评论风格/.test(message))p.videoText=message
    const payload=commentPayload(p,skills,p.videoText===message?'':message)
    progress(`正在准备 ${payload.count} 条评论`)
    const result=await api.generateCommentsResilient(payload,{
      signal,onJobStarted:env.onJobStarted,
      onProgress:status=>{if(!signal.aborted&&status?.message)progress(textOnly(status.message,88))}
    })
    guard()
    const list=result?.commentItems?.length?result.commentItems:result?.comments
    const comments=(Array.isArray(list)?list:[]).map(item=>({id:uid(),text:textOnly(item?.text||item?.content||item,1500)})).filter(c=>c.text)
    if(!comments.length)throw new Error('这次没有收到有效评论，原清单已保留。')
    addVersion(p,'上一组评论')
    p.comments=comments;p.tab='draft'
    reply(`整理了 ${comments.length} 条「${p.voice}」评论。可以逐条调整，或告诉我哪一种语气更接近你的想法。`,{kind:'comments'})
    return
  }
  if(action==='search'||action==='recommend'||action==='alternate'){
    p.tab='samples'
    if(action==='search'){
      progress('正在整理公开搜索词')
      const requested=clip(data.keyword,160)
      if(requested && !publicTopic(requested))throw new Error('请用简短、可公开的搜索词，去掉联系方式和内部资料。')
      const topic=requested||await topicForSearch(p,message,ask)
      guard()
      if(!p.topic.trim())p.topic=topic
      p.keyword=topic
      progress(`正在抖音搜索「${topic}」`)
      const research=await findExamples(topic,api.generatePublishCopy,signal)
      guard()
      if(p.picked)resetCopyFrame(p,'更换样片前')
      p.research=research;p.picked=''
      reply(`找到 ${research.rows.length} 条「${topic}」相关作品。点紫色标题就能看原片。`,{kind:'search',researchId:p.research.id})
    }
    const research=p.research
    if(!research?.rows.length)throw new Error('还没有可比较的作品，先搜一个选题吧。')
    progress('正在比较切入点，挑选框架参考')
    const alternate=action==='alternate'
    const excluded=alternate?[...new Set([...(research.previous||[]),research.recommended].filter(Boolean))]:[]
    const choice=await suggestExample(ask,research,p,style,excluded,alternate?message:'')
    guard()
    if(!choice){
      if(!alternate)research.recommended=''
      reply(alternate?'这批里没有找到更合适的新参考。你可以换个搜索词，或者告诉我更想看哪种拍法。':'这批标题里没有找到足够明确的参考。可以自己挑一条、换个关键词，或跳过这一步。',{kind:'review',researchId:research.id})
      return
    }
    for(const row of research.rows){
      if(!alternate)Object.assign(row,{why:'',idea:''})
      if(choice.advice[row.id])Object.assign(row,choice.advice[row.id])
    }
    research.previous=excluded
    research.recommended=choice.recommended
    const index=research.rows.findIndex(row=>row.id===choice.recommended)
    const row=research.rows[index]
    reply(`我们可以用第 ${index+1} 条《${shortHeadline(row.title)}》做框架参考。\n${[row.why,row.idea].filter(Boolean).join('\n')}`,{kind:'suggestion',rowId:row.id,researchId:research.id})
    return
  }
  if(['choose','manual','headline'].includes(action)){
    p.tab='samples'
    const row=action==='manual'?attachVideo(p,videoLink(message||data.url||p.manualUrl)):selectedRow(p,data)
    if(!row)throw new Error('没有找到指定的样片。请从本次搜索结果中选择一条。')
    if(action==='headline'&&row.manual&&row.title==='手动添加的抖音作品')throw new Error('这条链接还没有可用标题。可以补充口播再试。')
    const ref={rowId:row.id,researchId:p.research.id}
    if(action!=='headline'&&!row.transcript){
      progress('正在提取所选视频的口播')
      try {
        const result=await api.transcribeVideo('douyin',row.url,signal,'tool')
        guard()
        if(result?.title && row.manual)row.title=textOnly(result.title,200)
        row.transcript=readTranscript(result)
        if(row.transcript){row.transcriptOrigin='视频转写';row.transcriptError=''}
      } catch(error) {
        guard()
        row.transcriptError=serviceError(error,'未拿到视频口播')
      }
      if(!row.transcript){
        row.transcriptError=row.transcriptError||'只拿到了作品信息，暂时没有口播。'
        reply(`${row.transcriptError}\n可以重试或在样片下补充口播。${row.manual&&!row.caption?'':'也可以只从标题找切入点。'}`,{kind:'no-transcript',...ref})
        return
      }
    }
    if(!p.topic.trim())p.topic=row.manual&&row.title==='手动添加的抖音作品'?clip(row.transcript,36):clip(row.title,52)
    if(!p.topic.trim())throw new Error('先补充一个具体选题。')
    const sample=action==='headline'?{...row,transcript:''}:row
    progress(sample.transcript?'正在拆解原片口播并改成我们的框架':'正在从标题提炼我方切入点')
    const input=context()
    delete input.参考样片
    const switching=Boolean((p.picked&&p.picked!==row.id)||p.draft||p.sections.length)
    if(switching){
      input.当前大纲=[]
      if(p.suggestedAngle===p.angle)input.切入点=''
    }
    const next=await analyzeExample(ask,sample,p,input)
    guard()
    if(switching)resetCopyFrame(p,'采用新样片前')
    setOutline(p,next,'采用新样片前')
    p.picked=row.id;row.analysis=next.analysis
    reply(next.analysis.reason||'把可借鉴的顺序整理进了右侧框架。你想先改哪一段？',{kind:'analysis',analysis:next.analysis,...ref})
    return
  }
  if(!p.topic.trim() && !['discuss','audit'].includes(action) && message && !/^(?:开始|继续|写稿|写大纲|搭大纲|写方案|先搭框架|生成|直接写|直接出稿|先不搜|不用搜|跳过|跳过样片|(?:用|根据|按照|按)(?:现有|已有|这些|我的)?(?:素材|材料|资料|Brief)(?:搭纲|搭大纲|写大纲|搭框架|写方案))[。！ ]*$/i.test(message)){
    p.topic=normalizedTopic(message.replace(/^(?:(?:先不|不用|不想|不要|不必|别|不)(?:去|再)?(?:搜(?:索)?(?:抖音)?(?:样片)?|参考(?:样片)?|找样片)|跳过样片|直接写)[，, ]*/,''))||clip(message,52)
    if(message.length>80&&!p.goal)p.goal=clip(message,2000)
  }
  if(action==='discuss'||action==='audit'){
    progress(action==='audit'?'正在检查交付和排期':'正在梳理想法')
    reply(await discuss(ask,p,context(),message||userLine,history,action==='audit'),{kind:action})
    return
  }
  if(action==='skip'||isSkipSearch(message)){
    p.searchFirst=false
  }
  if(!p.topic.trim()&&!p.sections.length&&(!p.draft||p.draftStale)&&!p.sources.some(s=>s.active)){
    p.tab='brief'
    reply(p.kind==='plan'?'这份方案要解决什么问题？可以告诉我项目名和要交付的内容，或在素材库导入 Brief。':'这次想写什么？说个具体选题，或把已有资料放进素材库。')
    return
  }
  if(action==='outline'||action==='skip'){
    progress(p.kind==='plan'?'正在搭建方案骨架':'正在整理切入点和文案框架')
    const skip=action==='skip'&&p.research
    const input=context()
    if(skip){delete input.参考样片;input.当前大纲=[];if(p.suggestedAngle===p.angle)input.切入点=''}
    const next=await composeOutline(ask,p,input,message||userLine,skip?[]:history)
    guard()
    if(skip)resetCopyFrame(p,'跳过参考前')
    setOutline(p,next,'修改大纲前')
    reply(next.reply||`初步分成 ${p.sections.length} 段，右边的脑图可以直接改。`,{kind:'outline'})
    return
  }
  if(action==='draft'){
    progress(p.draft&&!p.draftStale?'正在按反馈改稿':'正在按确认的框架写稿')
    const draft=await writeCopy(ask,p,context(),message||userLine,history)
    guard()
    addVersion(p,p.draft?'上一版稿件':'写稿前的框架')
    p.draft=draft;p.draftStale=false;p.tab='draft';p.locked=true
    reply(`这一版共 ${draft.replace(/\s/g,'').length} 字。可以直接在右侧修改，或告诉我要怎么调。`,{kind:'draft'})
    return
  }
  if(action==='expand'||action==='expandAll'){
    if(!p.locked){p.tab='map';reply('先看一下脑图，确认章节顺序和要点后，我再逐节细化。',{kind:'outline'});return}
    const sections=action==='expandAll'?p.sections.filter(s=>!s.content.trim()):[chooseSection(p,data.sectionId,message)].filter(Boolean)
    if(!sections.length)throw new Error(action==='expandAll'?'所有章节都有了正文，选中某一节就能单独修改。':'没有找到这一节，请从目录里选择。')
    p.tab='detail'
    for(const [index,section] of sections.entries()){
      if(section.confirmed){reply(`「${section.title}」已经定稿。需要改动时先解锁这一节。`);return}
      p.focus=section.id
      progress(`正在细化「${section.title}」 · ${index+1}/${sections.length}`)
      const content=await expandSection(ask,p,context(),message||userLine,section,history)
      guard()
      if(!index)addVersion(p,'细化前')
      section.content=content;section.confirmed=false
    }
    reply(action==='expandAll'?`已补齐 ${sections.length} 节，保留了此前写好的正文。可以逐节检查。`:`「${sections[0].title}」写好了。可以继续提修改意见，或者确认这一节。`,{kind:'chapter',sectionId:sections.at(-1).id})
  }
}
