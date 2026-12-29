import { publicVideoLink } from '../../tools/references.mjs'

export const workModes = [
  { id:'copy', title:'文案写作', short:'文案', tabs:[['brief','文案框架'],['samples','抖音样片'],['map','思维导图'],['library','素材库'],['draft','稿件']] },
  { id:'plan', title:'方案写作', short:'方案', tabs:[['brief','大纲骨架'],['map','方案脑图'],['detail','内容细化'],['library','素材库'],['draft','完整方案']] },
  { id:'comment', title:'评论生成', short:'评论', tabs:[['brief','视频与风格'],['library','素材库'],['draft','评论清单']] }
]
export const uid = () => globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2,12)}`
export const clip = (value, max=1000) => String(value ?? '').trim().slice(0, max)
export const textOnly = (value, max=1000) => typeof value === 'string' || typeof value === 'number' ? clip(value,max) : ''
export const cleanName = (value) => clip(value,72).replace(/[\\/:*?"<>|\u0000-\u001f]/g,'-').replace(/[ .]+$/,'') || '乌萨奇创作'
export function newProject(kind='copy') {
  return {id:uid(), kind, updated:Date.now(), name:'', topic:'', angle:'', goal:'', date:'', audience:'',
    text:'', styleId:'', words:500, skillIds:[], preferences:'', sources:[], thread:[], versions:[], draft:'',
    searchFirst:true, research:null, picked:'', sections:[], focus:'', locked:false, manualUrl:'', keyword:'',
    contextId:'', suggestedAngle:'', draftStale:false,
    videoUrl:'', videoText:'', videoFrom:'', videoTitle:'', voice:'自然讨论', commentCount:10, emoji:'low',
    platform:'douyin', comments:[], tab:'brief' }
}
export function projectName(project) {
  return project.name || clip(project.topic || project.videoTitle || project.thread?.find(m=>m.role==='user')?.text,32) || `未命名${workModes.find(m=>m.id===project.kind)?.short || '项目'}`
}
export function newWorkspace() {
  const projects=workModes.map(m=>newProject(m.id))
  return {version:1,mode:'copy',projects,current:Object.fromEntries(projects.map(p=>[p.kind,p.id])),skills:[],stars:[],habit:'',habitOn:true}
}
export function restoreWorkspace(data) {
  if (!data || data.version!==1 || !Array.isArray(data.projects)) return newWorkspace()
  const state=newWorkspace()
  const validKind=k=>workModes.some(m=>m.id===k)
  const projects=data.projects.filter(p=>p?.id && validKind(p.kind)).map(p=>({...newProject(p.kind),...p}))
  for (const initial of state.projects) {
    if(!projects.some(p=>p.kind===initial.kind)) projects.push(initial)
    const match=projects.find(p=>p.kind===initial.kind && p.id===data.current?.[p.kind]) || projects.find(p=>p.kind===initial.kind)
    state.current[initial.kind]=match.id
  }
  state.projects=projects
  if(validKind(data.mode)) state.mode=data.mode
  state.habit=clip(data.habit,800);state.habitOn=data.habitOn!==false
  state.skills=(Array.isArray(data.skills)?data.skills:[]).filter(item=>item?.id && item.name && item.body)
  state.stars=Array.isArray(data.stars)?data.stars:[]
  return state
}
export function cleanModelText(value) {
  return String(value || '').replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi,'').trim().replace(/^```(?:markdown|md|text|json)?\s*\n?([\s\S]*?)\n?```$/i,'$1').trim()
}
export function parseObject(raw) {
  const text=cleanModelText(raw)
  try {
    const parsed=JSON.parse(text.slice(text.indexOf('{'),text.lastIndexOf('}')+1))
    return parsed && typeof parsed==='object' && !Array.isArray(parsed) ? parsed : null
  } catch { return null }
}
export function videoLink(input, platform='douyin') {
  const matches=String(input||'').match(/https?:\/\/[^\s<>"'，。！？【】（）]+/ig)||[]
  for(const s of matches){
    const link=publicVideoLink(s.replace(/[.,;!?)：、；]+$/g,''))
    if(!link)continue
    const url=new URL(link)
    if(url.port)continue
    const douyin=/(^|\.)(?:douyin|iesdouyin)\.com$/i.test(url.hostname)
    if(douyin && platform==='douyin' && (/\/(?:video|note|share\/video)\/\d+/.test(url.pathname) || /^v\./.test(url.hostname) && url.pathname.length>1 || /^\d+$/.test(url.searchParams.get('modal_id')||'')))return link
    if(!douyin && platform==='bilibili' && (/\/video\/(?:BV[0-9a-z]+|av\d+)/i.test(url.pathname) || /(^|\.)b23\.tv$/i.test(url.hostname) && url.pathname.length>1))return link
  }
  return ''
}
export function normalizedTopic(value) {
  return clip(value,150).replace(/https?:\/\/[^\s]+/gi,'')
    .replace(/^(?:请|能不能|可以|麻烦|帮我|给我|先(?=去|在|搜|找|看)|(?:去|在|上)?抖音上?|搜一下|搜一搜|搜搜|搜索|搜|找一下|找找|查一下|(?:我想|我要|想)?(?:写|做)(?:一个|个|一篇|一条|一版)?|聊聊|关于|选题是|选题|[:：，,\s])+/,'')
    .replace(/(?:的?同类视频|的?参考视频|的?营销号|的?样片|的?口播稿|的?短视频文案|的?文案|怎么拍|怎么做|看看同行|[，。！?？\s])+$/,'').trim().slice(0,54)
}
export function publicTopic(value) {
  const topic=String(value||'').trim()
  if(!topic || topic.length>58 || /https?:\/\/|[\r\n]|[\w.%-]+@\S+|1[3-9]\d{9}|(?:密码|密钥|机密|保密|未公开|身份证|内部资料|客户预算)/i.test(topic))return ''
  return topic
}
export function shortHeadline(title) {
  const full=clip(title,240), concise=full.replace(/(?:\s*#[^#\s]+)+\s*$/u,'').trim()||full
  return concise.length>46?`${concise.slice(0,45)}…`:concise
}
export function samplesFromResult(result) {
  const raw=Array.isArray(result?.research?.references)?result.research.references:[]
  const rows=[], seen=new Set()
  for(const ref of raw) {
    if(!ref || (ref.platform && ref.platform!=='douyin'))continue
    const url=videoLink(ref.url), title=textOnly(ref.title||ref.caption,240)
    if(!url || !title)continue
    const key=url.match(/(?:\/video\/|modal_id=)(\d+)/)?.[1] || url.split(/[?#]/)[0]
    if(seen.has(key))continue
    seen.add(key)
    const stats={}
    for(const field of ['likes','comments','favorites','shares']) {
      const n=Number(ref.stats?.[field]);if(Number.isFinite(n)&&n>0)stats[field]=n
    }
    rows.push({id:`dy-${rows.length+1}`,platform:'douyin',url,title,author:textOnly(ref.author,60),caption:textOnly(ref.caption,660),query:textOnly(ref.query,64),stats})
    if(rows.length>=12)break
  }
  return rows
}
export function readResearchAdvice(raw, rows) {
  // A suggestion can only point at an actual search result. URLs and figures always come from the service.
  const data=parseObject(raw);if(!data)return null
  const advice={}
  for(const item of Array.isArray(data.items)?data.items:[]) {
    const row=rows.find(r=>r.id===item?.id)
    if(!row)continue
    const why=textOnly(item.why,245), idea=textOnly(item.idea,245)
    if(why||idea)advice[row.id]={why,idea}
  }
  const recommended=rows.find(r=>r.id===data.recommended && advice[r.id])
  if(!recommended)return null
  return {advice,recommended:recommended.id}
}
export function readTranscript(data) {
  const origin=String(data?.source||data?.transcriptionSource||'').toLowerCase()
  if(data?.fallback || /(?:^|[:_ -])(metadata|title|description|caption)(?:$|[:_ -])/.test(origin))return ''
  const text=textOnly(data?.text || data?.transcript_text || data?.transcript || data?.transcription,28000)
  if(!text || text===String(data?.title||'').trim() || /^(?:转写失败|暂无字幕|无法提取|没有识别到|error[:：])/i.test(text))return ''
  return text
}
export function parseSections(value) {
  const sections=[]
  for (const item of Array.isArray(value)?value:[]) {
    const title=textOnly(item?.title||item?.name||item,100).replace(/^[#*\s]+/,'')
    if(!title)continue
    const points=(Array.isArray(item?.points)?item.points: Array.isArray(item?.children)?item.children:[])
      .map(point=>textOnly(point?.title || point,280)).filter(Boolean).slice(0,12)
    sections.push({id:uid(),title,points,content:'',confirmed:false})
    if(sections.length>=16)break
  }
  return sections
}
export function outlineFromText(text) {
  const sections=[]
  for(const line of cleanModelText(text).split('\n')) {
    const name=line.replace(/^\s*(?:(?:[-+*•]|#{1,4})\s*|(?:\d+|[一二三四五六七八九十]+)[、.．）)]\s*)/,'').replace(/\*\*/g,'').trim()
    if(!name)continue
    if(/^(?:\s{2,}|\t|\s*[-+*•]\s+)/.test(line)&&sections.length)sections.at(-1).points.push(name)
    else sections.push({title:name,points:[]})
  }
  return parseSections(sections)
}
export function outlineText(sections=[]) {
  return sections.map((section,index)=>[`${index+1}. ${section.title}`,...section.points.map(s=>`    - ${s}`)].join('\n')).join('\n')
}
export function planText(project) {
  if(!project.sections.length)return ''
  return [`# ${project.topic || projectName(project)}`,...project.sections.map((section,i)=>`## ${i+1}. ${section.title}\n\n${section.content || section.points.map(t=>`- ${t}`).join('\n') || '待补充'}`)].join('\n\n')
}
export function resultText(project) {
  return project.kind==='plan'?planText(project):project.kind==='comment'?project.comments.map((v,i)=>`${i+1}. ${v.text}`).join('\n'):project.draft
}
export function addVersion(project,label) {
  const {sections,focus,locked,draft,comments,topic,angle,picked,draftStale,suggestedAngle}=project
  if(!sections.length&&!draft&&!comments.length)return
  const sample=project.research?.rows.find(r=>r.id===picked)
  const data=JSON.stringify({sections,focus,locked,draft,comments,topic,angle,picked,draftStale,suggestedAngle,
    researchId:project.research?.id,sample})
  if(project.versions[0]?.data===data)return
  project.versions=[{id:uid(),label,at:Date.now(),data},...project.versions].slice(0,10)
}
export function restoreVersion(project,version) {
  const parsed=JSON.parse(version.data)
  addVersion(project,'恢复前')
  if(parsed.sample && parsed.sample.id===parsed.picked && videoLink(parsed.sample.url)){
    const current=project.research?.id===parsed.researchId&&project.research?.rows.find(r=>r.id===parsed.picked)
    if(current)Object.assign(current,parsed.sample)
    else project.research={id:uid(),topic:parsed.topic,rows:[parsed.sample],queries:[],failed:[],recommended:'',at:Date.now(),origin:'版本参考'}
  }else if(project.research?.id!==parsed.researchId || !project.research?.rows.some(r=>r.id===parsed.picked)){
    parsed.picked=''
    if(project.topic!==parsed.topic)project.research=null
  }
  if(project.topic!==parsed.topic)project.keyword=''
  project.contextId=uid()
  delete parsed.researchId;delete parsed.sample
  Object.assign(project,parsed)
}
export function resetCopyFrame(p,label) {
  addVersion(p,label)
  if(p.suggestedAngle===p.angle)p.angle=''
  p.suggestedAngle='';p.picked='';p.sections=[];p.focus='';p.locked=false
  p.draftStale=Boolean(p.draft.trim());p.contextId=uid()
}
export function changeCopyTopic(p,value) {
  const next=clip(value,140)
  if(p.kind!=='copy'||p.topic===next)return
  if(p.topic.trim()||p.research)resetCopyFrame(p,'更换选题前')
  p.topic=next;p.keyword='';p.research=null;p.manualUrl=''
}
export function mergeSections(previous,next) {
  const byTitle=new Map(previous.map(s=>[s.title,s]))
  return next.map(row=>{
    const old=byTitle.get(row.title)
    if(!old)return row
    return {...row,id:old.id,content:old.content,confirmed:old.confirmed&&old.points.join('\n')===row.points.join('\n')}
  })
}
export function isSkipSearch(value) {
  return /(?:跳过|不用|别|不要|不必|无需|不想|不需要|先不|不)(?:再|去|先|用)?(?:看同行|找样片|找参考|搜|检索|参考|调研|查抖音|样片|这条)|直接(?:出稿|写|起草|成稿)/.test(value)
}
export const topicChange=/^(?:把)?(?:换(?:一个|个|成|一下)?(?:选题|主题)|(?:主题|选题)改|这次改写)(?:为|成|写|是)?[，,：:\s]*(.*)$/
export function intentFor(project,message) {
  const text=clip(message,10000)
  if(project.kind==='comment')return 'comments'
  if(/先别(?:写|改|搜)|只(?:想|要)?(?:聊聊|讨论|问问)|先讨论|怎么改[好呢？?]|你觉得|先说说|先聊聊|帮我想(?:想|几个)|有什么建议|能做什么|怎么用[呢吗？?]*$/.test(text))return 'discuss'
  if((project.kind==='plan'||project.research||project.sections.length||project.draft)&&/为什么|为啥|有没有必要|说说理由/.test(text)&&!topicChange.test(text)&&!/(?:搜|选题是|想写|想做)/.test(text))return 'discuss'
  if(/^(?:你好[呀啊]?|嗨|哈喽|在吗|hello|hi|帮我写(?:一篇|一条)?文案|想写文案|写文案|来篇文案)[。！？? ]*$/i.test(text))return 'clarify'
  if(project.kind==='plan') {
    if(/风险|审核|合规|查漏|排查|检查/.test(text))return 'audit'
    if(project.sections.length&&/(?:全部|完整|一口气).*(?:方案|正文|细化)|逐节写完/.test(text))return 'expandAll'
    if(project.sections.length&&/(?:展开|细化|详写|写正文|写这一节|改这一节)/.test(text))return 'expand'
    return project.sections.length&&!/大纲|骨架|脑图|框架/.test(text)?'discuss':'outline'
  }
  if(topicChange.test(text))return 'retopic'
  const skip=isSkipSearch(text),hasDraft=Boolean(project.draft&&!project.draftStale)
  if(project.research?.recommended && /换(?:一|个|另|下|另外)*(?:条|支)(?:推荐|样片|视频)?|(?:再|重新|另)推荐|还有(?:别的|其他).*推荐|这条不(?:行|合适|喜欢)/.test(text))return 'alternate'
  if(!skip && /(?:去|重新|再|帮我|先|在)?(?:搜[一搜下索]*|找|看看|检索|查一查).{0,18}(?:抖音|同行|同类|样片|营销号|参考)|换一批|换个关键词|^(?:再|重新|去抖音|在抖音|帮我|请)?搜/.test(text))return 'search'
  if(!skip&&project.research&&/(?:比较|对比|区别|哪条|哪个好|哪一条|合适吗|怎么样[呢啊？?]*$)/.test(text))return 'discuss'
  if(!skip&&project.research && /(?:采用|参考|用|选|按照|就按|就要|拆(?:解)?|借鉴|仿照|分析)\s*(?:第|#)?\s*[0-9零一二三四五六七八九十]+(?=\s*(?:条|个|号|支|[。！,，]|$))|^第\s*[0-9零一二三四五六七八九十]+\s*条(?:吧|就行|可以|作为参考|做参考|做框架)?[。！ ]*$/.test(text))return 'choose'
  if(!skip&&project.searchFirst&&!project.picked&&!project.research&&!project.sections.length&&!hasDraft)return 'search'
  if(!skip&&project.research?.recommended && /(?:用|选|按|参考|就)[你说的那]*推荐的|就(?:用|选|按)?这条|(?:拆解?|参考)(?:一下)?这条/.test(text))return 'choose'
  if(!skip&&project.research?.recommended&&!project.picked&&project.thread.at(-1)?.kind==='suggestion'&&/^(?:好|可以|行|就它|确认|继续|没问题)[啦的吧了。，！! ]*$/.test(text))return 'choose'
  if(!skip&&project.sections.length&&!hasDraft&&/^(?:好|可以|确认|行|没问题|就这样|按这个|开始吧|继续)[啦的吧了。，！! ]*$/.test(text))return 'draft'
  if(skip && !/直接(?:写|成稿|出稿)/.test(text))return 'skip'
  if(/(?:框架|大纲|脑图|思维导图|切入点)/.test(text) && !/成稿|完整稿/.test(text))return 'outline'
  if(/(?:出稿|成稿|写稿|直接写|开始写|写一[条篇版份]|写(?:完整|正文|口播|文案)|写成|改写|润色|扩写|续写|重写|改成|精简|短一点|缩短)/.test(text))return 'draft'
  if(hasDraft&&!/[?？]|为什么|怎么改|先别改/.test(text)&&/改一|再改|删掉|重新来|口语|自然一点|再短|再长|换个|换成|压缩|整篇|保留|加上/.test(text))return 'draft'
  if(!project.sections.length&&!hasDraft&&(!project.research||skip))return 'outline'
  return 'discuss'
}
export function indexMention(text) {
  const match=String(text).match(/(?:第|#|用|选|按照|参考|就按|就要|采用|细化|展开|拆解?|分析|借鉴|仿照)\s*([0-9]+|[零一二三四五六七八九十]+)(?:\s*(?:条|个|段|节|章|号|支|[，。,.！!\s]|$))/)
  if(!match)return -1
  const number=Number(match[1])||['','一','二','三','四','五','六','七','八','九','十','十一','十二','十三','十四','十五','十六'].indexOf(match[1])
  return number>0?number-1:Number.POSITIVE_INFINITY
}
export function saveFile(filename,data,type='text/plain;charset=utf-8') {
  const url=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type}));const node=document.createElement('a')
  node.href=url;node.download=filename;document.body.append(node);node.click();node.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)
}
