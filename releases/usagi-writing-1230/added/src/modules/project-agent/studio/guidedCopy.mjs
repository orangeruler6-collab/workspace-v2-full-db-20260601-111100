import { clip, parseObject, publicTopic, resetCopyFrame, textOnly, topicChange } from './model.mjs'
import { historyFor, makeWriter } from './authoring.mjs'
import { collectReferences, splitReferences } from './references.mjs'
import { modelContext } from './skills.mjs'

const approval=/^(?:(?:这个|这版|这份)?(?:方向|大纲|框架|结构)[，,\s]*)?(?:(?:好(?:的|啊|呀)?|就这样|行|可以|满意|认可|确认|同意|通过|没问题|不错|挺好|对|嗯|继续|按这(?:个|版)|就按这(?:个|版)|就这[版个]|OK)[啦的吧了哈呀啊。！!，,\s]*)+(?:方向|大纲|框架|结构)?(?:开始|继续|直接|就)?(?:写(?:成稿|稿|文案|正文|吧)?|出稿|成稿)?[吧啦。！!\s]*$/i
const writeNow=/^(?:(?:确认|认可|通过|就按|按|根据)(?:这(?:个|版|份))?(?:大纲|框架|结构)[，,\s]*)?(?:可以|开始|直接|继续)?(?:写(?:成稿|稿|一版|文案|正文|完整稿|全文)|出稿|成稿)[吧啦。！!\s]*$/
const decline=/^(?:不|不要|不用|先不|不了|不需要|不用了|不搜|不搜了|跳过|算了|直接(?:给|写|搭|出)(?:个|一份)?(?:大纲|框架|稿)?)\s*[了吧。！!]*$/
const noSearch=/(?:不(?:用|要|必|需要|想|再)?|别|跳过|无需)(?:去|再|先|去抖音|在抖音)?(?:抖音|搜|找|查|检索|参考|看同行|样片)|直接(?:出稿|写|起草|成稿)/
const justChat=/你觉得|为什么|为啥|怎么样[呢吗？?]*$|怎么改[好呢？?]|有什么建议|怎么用|先别(?:写|改)|先(?:讨论|聊聊)|只(?:想|要)?(?:聊聊|讨论)|能做什么|[？?]$/
const newRequest=/^(?:你好[呀啊]?|嗨|哈喽|在吗|hello|hi|开始|继续|写稿|写文案|帮我写(?:一篇|一条)?文案|想写文案|来篇文案|直接写|开始写稿)[。！？? ]*$/i
const explicitSearch=/^(?:可[以]|好[的]?|确认|那就)?[，,\s]*(?:(?:请|再|重新|帮我|先)?(?:去|在)?(?:抖音)?(?:搜一搜|搜一下|搜索|搜搜|搜|查一下)|换个关键词(?:搜)?|搜索词(?:是|用)?)[，,:：\s]*[「“"]?([^」”"\n]*)[」”"]?[。！!\s]*$/
const explicitSkip=/^(?:不|不用|不需要|不想|先不|别)(?:去|再|去抖音)?搜(?:索)?(?:抖音)?(?:了|吧)?[，, ]*(?:直接)?(?:给|写|出|做|搭)?(?:个|一份)?(?:大纲|框架|稿)?[了吧。！!\s]*$/
const validKeyword=t=>Boolean(t)&&publicTopic(t)&&t.length<=42&&!/[，,。；;！!？?]/.test(t)&&!/(?:私密|内部|未发布|未上线|预算|客户|甲方|brief|账号密码|电话|微信|联系|报价|排期|保密|商单|地址|[0-9]{8})/i.test(t)
function searchWords(text){
  const match=text.match(explicitSearch)
  if(!match)return null
  const phrase=match[1].replace(/^(?:一下|抖音|同类视频|同行|样片|看看|吧|下)+$/,'').trim()
  return phrase.replace(/[！!。]+$/,'')
}
export function referenceInput(p,message=''){
  return [p.referenceText?.trim(),message.trim()].filter(Boolean).join('\n')
}
export async function guideCopy(p,data,env,tools){
  const {guard,progress,api,signal,style,skills}=env
  const {push,step,intent}=tools
  const ask=makeWriter(api.chatMinimax,signal,guard)
  const action=data.action||'message',message=clip(data.message,10000)
  const history=historyFor(p)
  const user=(text)=>{guard();if(!data.retry)push(p,'user',text)}
  const reply=(text,meta={})=>{guard();push(p,'assistant',text,meta)}
  const run=(kind,args={})=>step(p,{...data,message,action:kind,...args},env)
  const start=action==='start'||action==='retryLinks'||(action==='message'&&(p.referenceText.trim()||p.sources.some(s=>s.pending&&s.active)))
  const input=action==='retryLinks'?p.failedRefs.map(r=>r.url).join('\n'):start?referenceInput(p,message):message
  const {items,request}=splitReferences(input)
  const hasNew=start||items.length>0
  guard()
  async function direction(){
    const resetting=message.match(topicChange)
    if(resetting){
      resetCopyFrame(p,'更换方向前');p.topic='';p.direction='';p.research=null;p.keyword='';p.goal=''
      p.failedRefs=[]
      for(const source of p.sources)if(!source.pending)source.active=false
    }
    const instruction=resetting?splitReferences(resetting[1]).request:request
    const pending=p.sources.filter(s=>s.pending&&s.active)
    const active=()=>p.sources.filter(s=>s.active&&s.text?.trim()&&s.kind!=='仅标题')
    if(!items.length&&!active().length&&!p.topic&&(!instruction||newRequest.test(instruction))){
      user(instruction||'开始写作');reply('这次想写什么？发一句想法、参考链接或客户资料就能开始。我会先和你确认方向。');return
    }
    const listed=[...pending.map(s=>s.title),...items.map(i=>i.name)]
    user([instruction,listed.length?`添加参考 · ${listed.join('、')}`:!instruction?`使用已选的 ${active().length} 份资料`:''].filter(Boolean).join('\n'))
    if(items.some(i=>i.isDoc))p.referenceMode='brief'
    if(instruction&&!newRequest.test(instruction))p.goal=clip([p.goal?.trim(),instruction].filter((s,i,a)=>s&&a.indexOf(s)===i).join('\n').slice(-4400),4400)
    if(items.length){
      const {collected,failed}=await collectReferences(p,items,env)
      guard()
      const lines=collected.map((s,i)=>`${i+1}. ${s.title} · ${s.text.trim().length} 字`)
      if(failed.length)lines.push(...failed.map(r=>`${r.name} · ${r.reason}`))
      reply([`已读 ${collected.length} / ${items.length} 份参考`,...lines].join('\n'),{kind:'references',refs:collected.map(s=>s.id),failed:failed.length})
      if(!collected.length){
        if(action!=='retryLinks')p.referenceText=''
        if(!active().length&&!p.topic)p.guide='start'
        return
      }
    }
    if(action!=='retryLinks')p.referenceText=''
    if(!active().length&&!p.goal&&!p.topic){reply('告诉我你希望观众看完记住什么，我再整理方向。');return}
    progress('正在梳理参考，提炼写作方向')
    const context=modelContext(p,style,skills)
    delete context.参考样片;delete context.当前大纲
    const raw=await ask('现在只确认选题方向。结合需求与每份有效参考提炼一个具体、可以讨论的方向。商单要核对客户必提内容和限制，日常写作要说明可借鉴的讲法。不要写大纲、成稿或自行搜索，不把未读的链接当依据。只返回 JSON {"topic":"不超过26字的选题名","direction":"自然地用两三句话说明准备讲什么、为什么，从哪里切入，最后问用户方向是否合适","keyword":"可安全公开的抖音搜索词，12字内，不能包含客户、隐私、内部信息或未发布内容，不能确定时留空","words":0}，words 仅填写用户明确要求的字数。',{
      写作类型:p.referenceMode==='brief'?'商单写作':'日常写作',本轮想法:instruction||'根据资料梳理方向',资料与要求:context
    },resetting?[]:history,950)
    const result=parseObject(raw)
    const topic=textOnly(result?.topic,80),suggestion=textOnly(result?.direction,860)
    if(!topic||!suggestion)throw new Error('这次没有提炼出明确的方向，参考内容已保留。可重试或再补充一句想法。')
    guard()
    if(p.sections.length||p.draft||p.research)resetCopyFrame(p,'重新确认方向前')
    p.research=null;p.picked='';p.topic=topic;p.direction=suggestion;p.guide='direction'
    p.keyword=p.referenceMode!=='brief'&&validKeyword(textOnly(result.keyword,100))?textOnly(result.keyword,42):''
    if(Number(result.words)>=50&&Number(result.words)<=8000)p.words=Math.round(result.words)
    for(const s of pending)delete s.pending
    reply(suggestion,{kind:'direction',topic})
  }
  function offer(){
    user(message||'方向可以，继续')
    p.guide='offer'
    reply('要去抖音看看同类作品吗？你可以改一下搜索词，或者用现有资料直接搭大纲。',{kind:'offer'})
  }
  function search(keyword){
    const term=String(keyword||'').trim()
    if(!validKeyword(term)){
      user(message||'去抖音搜索');p.guide='offer'
      reply('想搜什么？给我一个能公开的短关键词，客户资料和联系方式请留在项目里。',{kind:'offer'});return
    }
    return run('search',{keyword:term,label:`在抖音搜「${term}」`})
  }
  const stage=p.guide
  if(hasNew||topicChange.test(message)||action==='redirection')return direction()
  if(action==='confirmDirection'&&stage==='direction')return offer()
  if(action==='confirmDraft'&&p.sections.length&&p.sections.every(s=>s.title.trim()))return run('draft',{label:'确认大纲，写成稿'})
  if(action==='refineDirection'){
    user('想换个方向');reply('想换成哪种讲法？你可以说说要吸引的观众，或告诉我想保留哪个细节。',{kind:'revise'});p.guide='direction';return
  }
  if(action==='refineOutline'){
    user('先改大纲');reply('想改哪一段？把想法发给我，或者直接点思维导图里的节点修改。',{kind:'revise'});return
  }
  if(action==='message'&&p.draft.trim()&&!p.draftStale&&!p.sections.length&&stage==='start')p.guide='draft'
  if(action==='message'&&p.sections.length&&!p.locked&&stage!=='results')p.guide='outline'
  if(p.guide==='start'){
    if(action==='message'&&/^(?:你能做什么|怎么用|你是谁|先聊聊|先讨论)/.test(message))return run('discuss')
    if(action==='outline'&&p.sections.length)return run('outline')
    return direction()
  }
  if(p.guide==='direction'){
    if(approval.test(message)||writeNow.test(message))return offer()
    if(action==='message'&&/^(?:好的?|行|可以|认可|确认|这个方向可以|方向可以|就这样|继续)[，,。\s]*(?:先)?(?:不搜|不用搜|跳过|直接搭大纲)/.test(message))return run('skip')
    if(action==='message'&&/^(?:好的?|行|可以|确认|这个方向可以|方向可以)?[，,。\s]*(?:先|再)?(?:去|在)?抖音(?:搜一搜|搜索|搜搜|搜一下|搜|看看)(?:同类|同类视频|同行|样片|吧|看)?[。！!\s]*$/.test(message))return offer()
    if(action==='message'&&justChat.test(message)&&!/(?:换|改|想要|变成)/.test(message))return run('discuss')
    if(action==='message'&&(decline.test(message)||/^(?:不(?:行|对|认可|满意|好|合适)|再改改|先改改|要改)[吧。！!]*$/.test(message))){user(message);reply('哪里没对上？告诉我你想调整的地方，我重新提一个方向。',{kind:'revise'});return}
    if(action==='message'&&explicitSkip.test(message))return run('skip')
    if(action==='message'&&searchWords(message)!==null&&searchWords(message))return search(searchWords(message))
    if(action!=='message'){reply('先确认一下方向，或者告诉我你想怎么调整。',{kind:'direction',topic:p.topic});return}
    return direction()
  }
  if(action==='search')return search(data.keyword)
  if(action==='offer')return offer()
  if(action==='draft'&&!p.locked&&p.sections.length){reply('这版大纲可以了吗？确认后我再写成稿。',{kind:'outline'});p.guide='outline';return}
  if(action==='draft'&&p.guide!=='draft')return run('outline')
  if(action!=='message')return run(action)
  const inferred=intent(p,message)
  if(['offer','results'].includes(p.guide)){
    if(/^(?:不行|不对|不认可|不满意|不合适|再改改|先改改)[吧。！!]*$/.test(message)){
      user(message);reply(p.guide==='results'?'想改一下搜索词，还是换条推荐？':'想换一个搜索词，还是调整选题方向？',{kind:'revise'});return
    }
    if(noSearch.test(message)||decline.test(message)||/直接.*大纲|先.*大纲|不要这批/.test(message))return run('skip')
    if(justChat.test(message)||/对比|比较|哪条|合适吗/.test(message))return run('discuss')
    const words=searchWords(message)
    if(words!==null)return search(words||p.keyword)
    if(p.guide==='results'){
      if(['choose','alternate','discuss'].includes(inferred))return run(inferred)
      if(approval.test(message)&&p.research?.recommended)return run('choose')
      if(inferred==='search')return search(p.keyword)
      return run('discuss')
    }
    if(approval.test(message)||/^(去|看|搜|搜吧|查一下|去抖音看看|看一下|要|要搜|就搜这个)[吧。！!]*$/.test(message))return search(p.keyword)
    if(/调整|方向|改成|换成|想要/.test(message))return direction()
    // A free-form answer is a suggestion, never implicit permission to publish it to search.
    if(validKeyword(message))p.keyword=message
    return offer()
  }
  if(justChat.test(message)&&!/(?:能不能改|帮我改|改成|替换)/.test(message))return run('discuss')
  if(p.guide==='outline'){
    if(approval.test(message)||writeNow.test(message)||/^(?:可以|好的?|行|同意|确认|认可|没问题)[了，,。\s]*(?:按这(?:个|版)(?:框架|大纲))?(?:开始|直接|继续)?(?:写|出)(?:稿|成稿|正文|文案)?[吧了。！!\s]*$/.test(message)){
      if(!p.sections.length||p.sections.some(s=>!s.title.trim())){reply('请先补全大纲里的空白标题。',{kind:'outline'});return}
      return run('draft')
    }
    if(/^(?:不(?:行|好|认可|满意|合适|要|对)|先改改|再改改|要改)[了吧。！!]*$/.test(message)){
      user(message);reply('先不写正文。说说想换掉哪一段，或者直接在思维导图里改。',{kind:'revise'});return
    }
    return run('outline')
  }
  if(/大纲|框架|脑图/.test(message)&&!/(?:按|遵守|保持|保留).*?(?:大纲|框架)/.test(message))return run('outline')
  return run('draft')
}
