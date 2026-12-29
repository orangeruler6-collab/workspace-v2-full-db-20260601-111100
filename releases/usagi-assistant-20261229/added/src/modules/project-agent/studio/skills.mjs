import { clip, uid, projectName } from './model.mjs'

export const builtInSkills = [
  ['hooks','前三秒抓住人','文案','从结果、误会、问题各试一个开头','围绕选题先给三种自然开场。第一种先展示结果，第二种从反差切入，第三种向受众抛一个具体问题。推荐一种并解释适配性。进入成稿时只用选定的一种。'],
  ['breakdown','拆解同行样片','文案','区分原片证据与我们的改写建议','先说明掌握了哪些证据，再比较开头、信息顺序、转折和落点。引用真实口播时只取最短必要片段。指出同一个结构放进我方账号时哪些细节要换，禁止照搬原句。'],
  ['voice','口播去书面腔','文案','短句、停顿和自然转场','按真人在镜头前说话的节奏改写。每句只推进一件事，把抽象形容词换成有依据的动作和画面。删掉套路式开头、机械分点和空泛总结，保留事实边界和本人的语气。'],
  ['storyboard','分镜脚本','文案','把文字落到具体镜头和声音','按段落分别写出画面、动作、口播和屏幕字，控制每一屏信息量。没有素材的画面标注为拍摄建议。'],
  ['review','交付前自查','通用','找出缺少依据的陈述和遗漏','优先核对名称、时间、参数、受众、承诺、事实来源和交付项。只指出会影响使用的问题，每项给一条具体替换意见。无法验证的内容标为待确认。'],
  ['milestones','倒排执行节奏','方案','从上线节点倒推交付和验收','用目标上线日倒排审核、修改、拍摄、素材和脚本节点，区分制作周期与客户确认时间。未知日期用 T-天数占位，未知责任人写待定，不编造承诺。'],
  ['plan','执行方案细化','方案','项目目标、分工、交付物、风险','按目标、受众与传播切入点、内容打法、分工与排期、预算与效果验证、风险预案组织。每项明确动作、负责角色、交付物和验收依据。没有来源的数字只标待确认。'],
  ['feedback','评论区话题','评论','借真实细节发起自然讨论','从素材中选一个能被观众辨认的细节，生成不同视角的简短讨论问题或观点。避免重复提问，不虚构个人体验、购买记录、评价或身份。']
].map(([id,name,category,description,body])=>({id:`builtin-${id}`,name,category,description,body,origin:'内置'}))
export function selectedSkills(items,ids) {
  return (ids||[]).map(id=>items.find(s=>s.id===id)).filter(Boolean)
}
export function skillContext(items, habit, preference) {
  return [habit && `个人偏好\n${clip(habit,800)}`,preference && `本项目约定\n${clip(preference,800)}`,...items.map(item=>`Skill · ${clip(item.name,50)}\n${clip(item.body,4500)}`)].filter(Boolean).join('\n\n')
}
export function editableSkill(skill={}) {
  return {id:skill.origin==='我的'&&skill.id?skill.id:uid(),origin:'我的',category:skill.category||'通用',name:clip(skill.name,48),description:clip(skill.description,160),body:clip(skill.body,4500)}
}
export function skillFromMarkdown(text, filename='') {
  let raw=String(text||'').replace(/^\uFEFF/,'').replace(/\r/g,'').trim()
  const front=raw.match(/^---\s*\n([\s\S]*?)\n---\s*(?:\n|$)/)
  const field=k=>front?.[1].match(new RegExp(`^${k}:[ \\t]*(.*)$`,'im'))?.[1]?.replace(/^["']|["']$/g,'')?.trim()
  if(front)raw=raw.slice(front[0].length).trim()
  const title=raw.match(/^#\s+([^\n]+)\n/)
  const name=field('name')||title?.[1]||filename.replace(/\.(md|txt|markdown)$/i,'')||'新 Skill'
  const category=field('category')
  return editableSkill({name,description:field('description')||'',category:['通用','文案','方案','评论'].includes(category)?category:'通用',body:(title?raw.slice(title[0].length):raw).trim()})
}
export function skillMarkdown(skill) {
  const line=value=>String(value||'').replace(/[\r\n]+/g,' ')
  return `---\nname: ${line(skill.name)}\ncategory: ${line(skill.category)}\ndescription: ${line(skill.description)}\n---\n\n${skill.body.trim()}\n`
}
export function prepareSkill(raw,kind) {
  return editableSkill({name:'',category:kind==='plan'?'方案':kind==='comment'?'评论':kind==='copy'?'文案':'通用',body:clip(raw,4500)})
}
export function relevantMaterials(project,max=14000) {
  let remaining=max
  return project.sources.filter(s=>s.active!==false).map(s=>{
    const text=clip(s.text,Math.max(0,Math.min(remaining,10000)))
    remaining-=text.length
    return text ? {title:clip(s.title,120),type:s.kind||'资料',text} : null
  }).filter(Boolean)
}
export function modelContext(project,style,skills) {
  const context={项目:projectName(project),选题:project.topic,切入点:project.angle,项目目标:project.goal,受众:project.audience,上线日期:project.date,
    目标字数:project.kind==='copy'?Number(project.words)||500:undefined,账号风格:style?{...style,rawStyle:clip(style.rawStyle,3900)}:undefined,
    当前大纲:project.sections.map(s=>({标题:s.title,要点:s.points})),技能及约定:skills,选中素材:relevantMaterials(project)}
  const chosen=project.research?.rows.find(row=>row.id===project.picked)
  if(chosen){
    const transcript=chosen.analysis?.spoken===false?'':clip(chosen.transcript,6400)
    context.参考样片={标题:chosen.title,作者:chosen.author,依据:transcript?chosen.transcriptOrigin||'口播转写':'仅标题及发布文案',转写:transcript,发布文案:chosen.caption,结构建议:chosen.analysis}
  }
  return context
}
