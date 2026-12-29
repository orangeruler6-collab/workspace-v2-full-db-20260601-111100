import test from 'node:test'
import assert from 'node:assert/strict'
import { chatTitle, groupHistory, projectExcerpt, resultSummary, sourceList, toolState } from './chatRecords.mjs'
import { renderChatMarkdown } from './chatMarkdown.mjs'

const now = new Date(2026,0,2,0,15)
const ago = days => new Date(2026,0,2-days,23,25).getTime()
const history = [0,1,4,6,7,20].map((days,i) => ({id:i+1, title:`项目助手 - 选题 ${i+1}`, updated_at:ago(days)/(i%2?1000:1)}))

test('conversation groups use local calendar days, and a pin appears only once', () => {
  const groups = groupHistory([...history,{id:7}],new Set(['6']),'',now)
  assert.deepEqual(groups.map(group => [group.label,group.items.map(row=>row.draft.id)]),[
    ['置顶',[6]],['今天',[1]],['昨天',[2]],['近 7 天',[3,4]],['更早',[5,7]]
  ])
  assert.equal(groups[1].items[0].time,'23:25')
  assert.equal(groups[3].items[0].time,'12/29')
  assert.equal(groups.at(-1).items.at(-1).time,'')
  assert.equal(chatTitle(history[0]),'选题 1')
})
test('history search includes the body and summary, ignoring case', () => {
  const rows = [{id:1,messages:[{content:'我的 CPM 数据'}]},{id:2,summary:'cpm'},{id:3,input:'累计涨粉'}]
  assert.deepEqual(groupHistory(rows,new Set(),' CpM ')[0].items.map(row=>row.draft.id),[1,2])
  assert.deepEqual(groupHistory(rows,new Set(),'赞'),[])
})
test('project picker only shares the visible excerpt from the selected version', () => {
  const project={name:'双人求生',kind:'copy',topic:'岛上第一天',angle:'分工',sections:[{title:'开头',points:['打赌']}],draft:'先来打个赌。',versions:['旧版'],sources:[{text:'原素材'}],thread:[{text:'讨论'}]}
  assert.equal(projectExcerpt(project),'《双人求生》 · 文案写作\n选题 · 岛上第一天\n切入点 · 分工\n当前稿件 · 先来打个赌。')
  assert.match(projectExcerpt({...project,draft:''}),/框架 · 1. 开头\n打赌/)
  assert.equal(projectExcerpt({kind:'copy',sources:project.sources,thread:project.thread}),'')
  assert.match(projectExcerpt({kind:'comment',comments:[{text:'有下集吗？'}]}),/评论 · 有下集吗？/)
  assert.match(projectExcerpt({...project,draft:'文'.repeat(8000)}),/仅摘录前 6000 字/)
})
test('sources deduplicate by label and detail, statuses keep failures separate', () => {
  assert.deepEqual(sourceList([{label:'数据',summary:'一组'},{name:'数据',detail:'一组'},{label:'数据',summary:'二组'},' 附件 ',null,{}]),[{label:'数据',summary:'一组'},{label:'数据',summary:'二组'},{label:'附件',summary:''}])
  assert.deepEqual(['completed','failed','skipped','progress'].map(t=>toolState(t).tone),['done','failed','quiet','busy'])
})
test('rich replies keep links, escape text, and do not transform inline code', () => {
  const out=renderChatMarkdown('## 参考\n[查看详情](https://example.org/a?b=2&c=3)\n原文：https://example.org/b。\n`**https://example.org**` **结论** <i>文本</i>')
  assert.equal(out.match(/<a /g)?.length,2)
  assert.match(out,/href="https:\/\/example.org\/a\?b=2&amp;c=3" target="_blank" rel="noopener noreferrer">查看详情<\/a>/)
  assert.match(out,/<\/a>。/)
  assert.match(out,/<code>\*\*https:\/\/example.org\*\*<\/code> <strong>结论<\/strong> &lt;i&gt;文本&lt;\/i&gt;/)
  assert.doesNotMatch(renderChatMarkdown('[本机](file:///tmp/a) [邮件](mailto:example@example.org)'),/<a /)
})
test('markdown tables handle escaped pipes, inline code and alignment', () => {
  const out=renderChatMarkdown('| 项目 | 排期 | 金额 |\n| --- | :---: | ---: |\n| 样片\\|试播 | `周二|周三` | 1,500 |')
  assert.match(out,/class="agent-table-scroll"/)
  assert.match(out,/<td>样片\|试播<\/td><td class="center"><code>周二\|周三<\/code><\/td><td class="number">1,500<\/td>/)
  assert.doesNotMatch(renderChatMarkdown('甲 | 乙\n---|---|---'),/<table/)
})
test('code fences preserve indentation during streaming and list numbering survives breaks', () => {
  assert.equal(renderChatMarkdown('```html\n  <b>**标题**</b>'),'<pre><code>  &lt;b&gt;**标题**&lt;/b&gt;</code></pre>')
  assert.equal(renderChatMarkdown('3. 审核\n4. 交付'),'<ol start="3"><li>审核</li><li>交付</li></ol>')
})

test('inspector shows a concise preview without markdown table separators', () => {
  assert.deepEqual(resultSummary({content:'## 账号复盘\n**4** 个账号\n| 账号 | 成果 |\n| --- | --- |\n| 小夏 | 已发布 |'}),{title:'账号复盘',details:'4 个账号'})
  assert.deepEqual(resultSummary({content:'| 账号 | 成果 |\n| --- | --- |\n| 小夏 | 已发布 |\n| 星河 | 未发布 |\n[看详情](https://example.org/)'}),{title:'账号、成果 · 2 条',details:'看详情'})
})
