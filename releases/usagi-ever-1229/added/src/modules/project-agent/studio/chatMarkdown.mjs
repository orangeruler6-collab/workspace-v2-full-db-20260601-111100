function escapeAgentHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// Parse only the original text. Generated HTML is never fed into a later
// replacement, so emphasis cannot rewrite an anchor attribute or a code span.
const inlineToken = /`([^`\n]+)`|\[([^\]\n]{1,500})\]\((https?:\/\/[^\s<>"'()]+)\)|\*\*([^*\n]+)\*\*|__([^_\n]+)__|(https?:\/\/[^\s<>"'`，。！；、）（【】]+)/gi
function link(url,label) {
  try {
    const parsed = new URL(url)
    if (['https:','http:'].includes(parsed.protocol) && parsed.hostname) {
      return `<a href="${escapeAgentHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeAgentHtml(label)}</a>`
    }
  } catch { /* keep incomplete links as plain text while streaming */ }
  return escapeAgentHtml(label)
}
function renderAgentInline(line) {
  let cursor = 0, html = ''
  for (const match of line.matchAll(inlineToken)) {
    const [token,code,title,url,strong,underline,bare] = match
    html += escapeAgentHtml(line.slice(cursor,match.index))
    if (code) html += `<code>${escapeAgentHtml(code)}</code>`
    else if (url) html += link(url,title)
    else if (bare) {
      const candidate = bare.replace(/[.,;!?)\]]+$/, '')
      html += link(candidate,candidate) + escapeAgentHtml(bare.slice(candidate.length))
    } else html += `<strong>${escapeAgentHtml(strong || underline)}</strong>`
    cursor = match.index + token.length
  }
  return html + escapeAgentHtml(line.slice(cursor))
}
function markdownTableCells(line) {
  const cells = []
  let cell = '', inline = false
  for (const c of line.trim().replace(/^\|/, '')) {
    if (c === '`') inline = !inline
    if (c === '|' && cell.endsWith('\\')) cell = cell.slice(0,-1) + '|'
    else if (c === '|' && !inline) { cells.push(cell.trim()); cell = '' }
    else cell += c
  }
  if (cell) cells.push(cell.trim())
  return cells
}

function isMarkdownTableDivider(line) {
  const cells = markdownTableCells(line)
  return cells.length > 1 && cells.every(cell => /^:?-{3,}:?$/.test(cell))
}

export function renderChatMarkdown(text) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n')
  const blocks = []
  let paragraph = []
  const flushParagraph = () => {
    if (!paragraph.length) return
    blocks.push(`<p>${paragraph.map(renderAgentInline).join('<br>')}</p>`)
    paragraph = []
  }
  for (let index = 0; index < lines.length;) {
    const line = lines[index]
    const trimmed = line.trim()
    if (!trimmed) {
      flushParagraph()
      index += 1
      continue
    }
    if (/^```[\w.+-]*$/.test(trimmed)) {
      flushParagraph()
      const code = []
      index++
      while (index < lines.length && lines[index].trim() !== '```') code.push(lines[index++])
      if (index < lines.length) index++
      blocks.push(`<pre><code>${escapeAgentHtml(code.join('\n'))}</code></pre>`)
      continue
    }
    if (index + 1 < lines.length && trimmed.includes('|') && isMarkdownTableDivider(lines[index + 1])
      && markdownTableCells(line).length === markdownTableCells(lines[index + 1]).length) {
      flushParagraph()
      const headers = markdownTableCells(line)
      const align = markdownTableCells(lines[index+1]).map(cell => cell.endsWith(':') ? (cell.startsWith(':') ? ' class="center"' : ' class="number"') : '')
      const rows = []
      index += 2
      while (index < lines.length && lines[index].trim().includes('|')) {
        rows.push(markdownTableCells(lines[index]))
        index += 1
      }
      const headHtml = headers.map((cell,i) => `<th scope="col"${align[i]}>${renderAgentInline(cell)}</th>`).join('')
      const bodyHtml = rows.map(row => `<tr>${headers.map((_, cellIndex) => `<td${align[cellIndex]}>${renderAgentInline(row[cellIndex] || '')}</td>`).join('')}</tr>`).join('')
      blocks.push(`<div class="agent-table-scroll" tabindex="0" role="region" aria-label="回复表格"><table><thead><tr>${headHtml}</tr></thead><tbody>${bodyHtml}</tbody></table></div>`)
      continue
    }
    const heading = trimmed.match(/^(#{1,4})\s+(.+)$/)
    if (heading) {
      flushParagraph()
      const level = Math.min(4, heading[1].length + 1)
      blocks.push(`<h${level}>${renderAgentInline(heading[2])}</h${level}>`)
      index += 1
      continue
    }
    if (/^[-*_]{3,}$/.test(trimmed)) {
      flushParagraph()
      blocks.push('<hr>')
      index += 1
      continue
    }
    if (/^[-*+]\s+/.test(trimmed)) {
      flushParagraph()
      const items = []
      while (index < lines.length && /^[-*+]\s+/.test(lines[index].trim())) {
        items.push(lines[index].trim().replace(/^[-*+]\s+/, ''))
        index += 1
      }
      blocks.push(`<ul>${items.map(item => `<li>${renderAgentInline(item)}</li>`).join('')}</ul>`)
      continue
    }
    if (/^\d+[.、]\s+/.test(trimmed)) {
      flushParagraph()
      const start = Number(trimmed.match(/^\d+/)[0])
      const items = []
      while (index < lines.length && /^\d+[.、]\s+/.test(lines[index].trim())) {
        items.push(lines[index].trim().replace(/^\d+[.、]\s+/, ''))
        index += 1
      }
      blocks.push(`<ol${Number.isSafeInteger(start) && start !== 1 ? ` start="${start}"` : ''}>${items.map(item => `<li>${renderAgentInline(item)}</li>`).join('')}</ol>`)
      continue
    }
    if (/^>\s?/.test(trimmed)) {
      flushParagraph()
      blocks.push(`<blockquote>${renderAgentInline(trimmed.replace(/^>\s?/, ''))}</blockquote>`)
      index += 1
      continue
    }
    paragraph.push(line)
    index += 1
  }
  flushParagraph()
  return blocks.join('')
}
