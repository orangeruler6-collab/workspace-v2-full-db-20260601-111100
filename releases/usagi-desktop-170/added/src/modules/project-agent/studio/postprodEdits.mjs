// The model can describe edits, never supply executable templates or media paths.
export const editGuide = [
  '讨论、询问、检查时正常回答。用户明确要修改时间线且资料足够时，简述取舍，在回复末尾附唯一一个 ```usagi-edit 代码块，内容是严格 JSON，下一行用 ``` 结束。',
  '格式 {"label":"简短方案名","ops":[操作对象]}。用户会先预览再手动应用，不要说已经修改。最多 12 项，仅引用本轮摘要中存在的 id，时间为秒，最多三位小数。',
  '支持 {"op":"move","id":"片段ID","startSec":2}、{"op":"shorten","id":"音视频片段ID","durationSec":3}（仅缩短尾部，最少0.1秒）、{"op":"remove","id":"片段ID"}（只移出时间线，须用户明确要求）、{"op":"volume","id":"音轨片段ID","volume":0.6}（0至1）。不会自动移动后续片段。',
  '新增透明标题 {"op":"title","text":"标题","style":"rise","color":"#FFD885","startSec":0,"durationSec":2.5}。标题最多24字，style 可选 rise 上浮、pop 弹入或 fade 淡入，时长 0.5 至 12 秒。不要输出脚本、HTML、路径或额外字段。未支持的操作请说明如何手动完成。'
].join('\n')

const styles = { rise: '上浮', pop: '弹入', fade: '淡入' }
const fields = {
  move: ['op', 'id', 'startSec'],
  shorten: ['op', 'id', 'durationSec'],
  volume: ['op', 'id', 'volume'],
  remove: ['op', 'id'],
  title: ['op', 'text', 'style', 'color', 'startSec', 'durationSec']
}
const round = n => Math.round(n * 1000) / 1000
const clone = data => JSON.parse(JSON.stringify(data))
const valid = (condition, message) => { if (!condition) throw new Error(message) }
const bounded = (n, min, max) => Number.isFinite(n) && n >= min && n <= max && round(n) === n
const validText = (value, limit) => typeof value === 'string' && value.trim() && [...value].length <= limit &&
  !/[<>\\\u0000-\u001f\u202a-\u202e\u2066-\u2069]|:\/\//u.test(value)

function checkKeys(object, schema) {
  valid(object && typeof object === 'object' && !Array.isArray(object) &&
    Object.keys(object).length === schema.length && schema.every(k => Object.hasOwn(object, k)),
  '修改方案包含缺失或不支持的字段。')
}

export function readEditReply(reply) {
  const text = String(reply || '').replace(/\r\n?/g, '\n')
  const start = text.search(/^[ \t]*```usagi-edit\b/im)
  if (start < 0) return { content: text }
  const content = text.slice(0, start).trim()
  const block = text.slice(start).trim()
  const match = block.length <= 8192 && block.match(/^```usagi-edit[ \t]*\n([\s\S]*?)\n[ \t]*```$/i)
  if (match) {
    try { return { content, plan: JSON.parse(match[1]) } } catch { /* invalid or multiple blocks */ }
  }
  return { content, error: '修改方案格式不完整，请让助手重新生成。' }
}

// Compact local change detector. Do not persist a second copy of paths, URLs or effect code.
export function timelineStamp(project) {
  const raw = JSON.stringify([project.width, project.height, project.fps, project.overrides?.__nleTracksMeta, project.tracks])
  let a = 0, b = 1
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i)
    a = Math.imul(31, a) + c | 0
    b = Math.imul(16777619, b ^ c)
  }
  return `${raw.length}.${a}.${b}`
}

// OpenFilm's frame callback is shared by the sandboxed stage and desktop renderer.
// No model-provided strings are interpolated into this document.
const titleHtml = `<!doctype html><html><head><meta charset="utf-8">
<style>
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent}
body{display:grid;place-items:center}
#type{font:900 7.8vmin/1.25 "Microsoft YaHei",sans-serif;text-align:center;max-width:84vw;position:relative;
overflow-wrap:anywhere;letter-spacing:.04em;text-shadow:0 .3vmin 1.6vmin #0b112add,0 .14vmin .35vmin #101329cc;-webkit-text-stroke:.12vmin #10132970}
#type::after{content:"";display:block;width:18%;margin:1.6vmin auto 0;height:.6vmin;background:currentColor;
border-radius:1vmin;box-shadow:0 .1vmin .6vmin #0b112a66}
</style></head><body><div id="type"></div><script>
window.film={frame(t,how){
  const p=how.params||{}, el=document.getElementById('type')
  const duration=how.duration||p.duration||2.5
  const progress=Math.min(1,Math.max(0,t/Math.min(.48,duration*.4)))
  const u=1-progress
  el.textContent=p.headline||''
  el.style.top=p.position==='上方'?'-28%':p.position==='下方'?'26%':'0'
  el.style.color=/^#[0-9a-f]{6}$/i.test(p.accent)?p.accent:'#ffffff'
  el.style.opacity=String(Math.max(0,Math.min(1-u*u, (duration-t)/Math.min(.28,duration*.25))))
  el.style.transform=p.motion==='上浮'?'translateY('+(10*u*u*u)+'vmin)':
    p.motion==='弹入'?'scale('+(1-.52*u*u*u+.14*Math.sin(progress*Math.PI)*u)+')':'none'
}}
</script></body></html>`

function makeTitle(op, fps) {
  const params = { headline: op.text, accent: op.color, motion: styles[op.style], duration: op.durationSec, position: '上方' }
  return {
    id: `motion_${globalThis.crypto.randomUUID()}`, trackKind: 'motion', trackId: 'track-effect-main',
    title: op.text, startSec: op.startSec, durationSec: op.durationSec,
    motionConfig: {
      templateId: 'usagi-title-v1', kind: 'openfilm_html', fps: Number(fps) || 30, codeHtml: titleHtml, params,
      paramSchema: [
        { key: 'headline', type: 'text', label: '标题', default: params.headline },
        { key: 'accent', type: 'color', label: '颜色', default: params.accent },
        { key: 'position', type: 'select', label: '位置', options: ['上方','居中','下方'], default: params.position },
        { key: 'motion', type: 'select', label: '入场', options: Object.values(styles), default: params.motion }
      ]
    }
  }
}

const lanes = { motion: 'effect', effect: 'effect', text: 'subtitle', subtitle: 'subtitle' }
const laneId = c => c.trackId || `track-${lanes[c.trackKind] || c.trackKind || 'video'}-main`
const interval = c => `${c.startSec} – ${round(c.startSec + c.durationSec)} 秒`
const percent = n => `${round(n * 100)}%`

// Always recalculate from the live project, including when restoring a saved proposal.
// The caller commits the complete result in one undo step, only after approval.
export function prepareEdit(project, plan, stamp) {
  valid(stamp && stamp === timelineStamp(project), '时间线已变化，请按当前草稿重新生成方案。')
  checkKeys(plan, ['label', 'ops'])
  valid(validText(plan.label, 48), '方案名称需要在 48 字以内。')
  valid(Array.isArray(plan.ops) && plan.ops.length && plan.ops.length <= 12, '每个方案需要 1 至 12 项修改。')
  const tracks = clone(project.tracks || [])
  const visibleIds = new Set(tracks.slice(0, 24).map(c => String(c.id || '')))
  const layout = project.overrides?.__nleTracksMeta || {}
  const used = new Map()
  const rows = []
  let firstTitle
  for (const op of plan.ops) {
    valid(typeof op?.op === 'string' && Object.hasOwn(fields, op.op), '方案中存在不支持的操作。')
    checkKeys(op, fields[op.op])
    if (op.op === 'title') {
      valid(validText(op.text, 24) && typeof op.style === 'string' && Object.hasOwn(styles, op.style) &&
        typeof op.color === 'string' && /^#[0-9a-f]{6}$/i.test(op.color), '请检查标题内容、颜色或入场样式。')
      valid(bounded(op.startSec, 0, 86400) && bounded(op.durationSec, .5, 12), '标题的起点或时长超出范围。')
      valid(!layout['track-effect-main']?.locked, '请先解锁特效轨。')
      const clip = makeTitle(op, project.fps)
      firstTitle ||= clip.motionConfig
      tracks.push(clip)
      rows.push({ name: '标题动效', title: op.text, detail: `${interval(clip)} · ${styles[op.style]} · ${op.color}`, color: op.color })
      continue
    }
    valid(validText(op.id, 80) && visibleIds.has(op.id), '方案引用了本次摘要以外的片段。')
    const matches = tracks.filter(c => String(c.id) === op.id)
    valid(matches.length === 1, '片段不存在或编号重复。')
    const clip = matches[0]
    valid(!clip.locked && !layout[laneId(clip)]?.locked, '请先解锁要修改的片段或轨道。')
    valid(['video', 'audio', 'text', 'subtitle', 'motion', 'sticker'].includes(clip.trackKind), '该片段暂不支持自动修改。')
    valid(Number.isFinite(clip.startSec) && clip.startSec >= 0 && Number.isFinite(clip.durationSec) && clip.durationSec > 0, '片段时间信息不完整。')
    const edits = used.get(op.id) || new Set()
    valid(!edits.has(op.op) && !(edits.size && op.op === 'remove'), '同一片段的修改重复或互相冲突。')
    edits.add(op.op)
    used.set(op.id, edits)
    const title = String(clip.title || op.id).split(/[\\/]/).pop().slice(0, 80)
    if (op.op === 'move') {
      valid(bounded(op.startSec, 0, 86400) && op.startSec !== clip.startSec, '请指定不同的有效起点。')
      rows.push({ name: '移动', title, detail: `起点 ${clip.startSec} → ${op.startSec} 秒` })
      clip.startSec = op.startSec
    } else if (op.op === 'shorten') {
      valid(['video', 'audio'].includes(clip.trackKind) && bounded(op.durationSec, .1, clip.durationSec) &&
        op.durationSec < clip.durationSec, '只能缩短已有音视频片段，最短为 0.1 秒。')
      const trimStart = Number(clip.trimStartSec ?? clip.trimStart ?? 0)
      const rate = Number(clip.playbackRate ?? 1)
      const trimEnd = round(trimStart + rate * op.durationSec)
      valid(trimStart >= 0 && rate > 0 && Number.isFinite(trimEnd) && trimEnd <= Number(clip.trimEndSec ?? clip.originalDuration ?? Infinity),
        '片段源文件的入点或出点无效。')
      rows.push({ name: '裁短尾部', title, detail: `时长 ${clip.durationSec} → ${op.durationSec} 秒` })
      clip.trimEndSec = trimEnd
      clip.durationSec = op.durationSec
    } else if (op.op === 'volume') {
      valid(clip.trackKind === 'audio' && bounded(op.volume, 0, 1) && op.volume !== (clip.volume ?? 1), '只能为音轨设置不同的 0 至 100% 音量。')
      rows.push({ name: '音量', title, detail: `${percent(clip.volume ?? 1)} → ${percent(op.volume)}${clip.muted ? ' · 保留静音' : ''}` })
      clip.volume = op.volume
    } else {
      rows.push({ name: '移出时间线', title, detail: interval(clip) })
      tracks.splice(tracks.indexOf(clip), 1)
    }
  }
  return { tracks, rows, label: plan.label, firstTitle }
}
