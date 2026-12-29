import { projectName, workModes } from './model.mjs'

export function chatTitle(draft) {
  return String(draft?.title || draft?.input || '').replace(/^项目助手\s*[-–—·]\s*/, '').trim() || '未命名对话'
}

// Use local calendar dates. Yesterday can be 23 or 25 hours away.
const dayKey = date => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000
const pad = n => String(n).padStart(2, '0')
export function groupHistory(drafts, pinned, search, now = new Date()) {
  const query = search.trim().toLocaleLowerCase()
  const names = ['置顶', '今天', '昨天', '近 7 天', '更早']
  const groups = names.map(label => ({ label, items: [] }))
  for (const draft of drafts) {
    const title = chatTitle(draft)
    if (query && ![title, draft.input, draft.output, draft.summary, ...(draft.messages || []).map(m => m?.content || m?.text)].some(val => String(val || '').toLocaleLowerCase().includes(query))) continue
    const stamp = Number(draft.updated_at || draft.created_at)
    const date = new Date(stamp * (stamp > 1e12 ? 1 : 1000))
    const valid = stamp > 0 && Number.isFinite(date.getTime())
    const elapsed = valid ? dayKey(now) - dayKey(date) : Infinity
    const marked = pinned.has(String(draft.id))
    const group = marked ? 0 : elapsed <= 0 ? 1 : elapsed === 1 ? 2 : elapsed < 7 ? 3 : 4
    const time = !valid ? '' : elapsed <= 0 ? `${pad(date.getHours())}:${pad(date.getMinutes())}` : `${date.getMonth()+1}/${date.getDate()}`
    groups[group].items.push({ draft, marked, title, time })
  }
  return groups.filter(group => group.items.length)
}

// The browser only sends fields the user can review in the picker. Never attach
// whole projects, raw videos, uploads, older versions or another chat transcript.
export function projectExcerpt(project) {
  if (!project) return ''
  const parts = [[ '选题', project.topic || project.videoTitle ], ['切入点', project.angle], ['目标',project.goal], ['受众',project.audience]]
  const outline = (project.sections || []).map((item,i) => `${i + 1}. ${item.title}\n${item.content || (item.points || []).join('、')}`).join('\n')
  if (project.draft) parts.push(['当前稿件',project.draft])
  else if (outline) parts.push(['框架',outline])
  if (project.kind === 'comment') {
    const comments = (project.comments || []).map(item => typeof item === 'string' ? item : item?.text).filter(Boolean)
    if (comments.length) parts.push(['评论',comments.join('\n')])
    else if (project.videoText) parts.push(['视频文案',project.videoText])
  }
  const text = parts.filter(([,v]) => String(v || '').trim()).map(([label,value]) => `${label} · ${value}`).join('\n')
  if (!text) return ''
  const kind = workModes.find(m => m.id === project.kind)?.title || '工作项目'
  const all = `《${projectName(project)}》 · ${kind}\n${text}`
  return all.length > 6000 ? all.slice(0,6000) + '\n（仅摘录前 6000 字）' : all
}

export function sourceList(items) {
  if (!Array.isArray(items)) return []
  const seen = new Set()
  const rows = []
  for (const item of items) {
    const label = String(typeof item === 'string' ? item : item?.label || item?.name || item?.title || '').trim()
    const summary = String(item?.summary || item?.detail || '').trim()
    const key = JSON.stringify([label, summary])
    if (!label || seen.has(key)) continue
    rows.push({ label, summary })
    seen.add(key)
  }
  return rows
}

export function toolState(status) {
  if (['done','success','completed','ok'].includes(status)) return { tone:'done', label:'完成' }
  if (['failed','error'].includes(status)) return { tone:'failed', label:'未完成' }
  if (['skipped','cancelled','canceled','stopped'].includes(status)) return { tone:'quiet', label:status === 'skipped' ? '已跳过' : '已停止' }
  return { tone:'busy', label:'进行中' }
}

// Results are short reading previews. Export and copy always use the untouched reply.
export function resultSummary(message) {
  const lines = String(message?.content || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean)
  const clean = line => line.replace(/^(?:#{1,6}|>|[-+*]) +/,'').replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/gi,'$1').replace(/\*\*|__|`/g,'').trim()
  let heading = '', table = '', details = '', rows = 0
  for (let i=0; i<lines.length; i++) {
    const line = lines[i]
    if (line.includes('|') && lines[i+1]?.includes('|') && /^[|:\s-]+$/.test(lines[i+1])) {
      const fields = line.split('|').map(clean).filter(Boolean)
      i++
      let count = 0
      while (lines[i+1]?.includes('|')) { i++; count++ }
      if (!table) {
        table = fields.slice(0,3).join('、') + (fields.length > 3 ? '等' : '')
        rows = count
      }
    } else if (!heading && /^#/.test(line)) heading = clean(line)
    else if (!details && !/^```|^[-*_]{3,}$/.test(line)) details = clean(line)
    if (table && details) break
  }
  const title = heading || (table ? `${table} · ${rows} 条` : message?.images?.length ? '图片生成' : message?.files?.[0]?.name || '')
  return { title, details: details.slice(0,160) || table || '查看回复' }
}
