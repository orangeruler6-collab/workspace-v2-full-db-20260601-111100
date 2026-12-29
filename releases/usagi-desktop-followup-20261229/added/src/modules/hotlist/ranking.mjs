// A fallback is allowed only on first opening an empty default ranking. Keep
// the selected interval and the data's actual interval together at all times.
export async function readRanking(load, { range = '3d', force = false, allowFallback = false } = {}) {
  const primary = await load({ window: range }, { force })
  if (!Array.isArray(primary?.items)) throw new Error('热榜数据不完整')
  const current = { data: primary, range, fallback: false }
  if (!allowFallback || range !== '3d' || primary.items.length || !primary.accounts?.length) return current
  try {
    const week = await load({ window: '7d' }, { force })
    if (Array.isArray(week?.items) && week.items.length) return { data: week, range: '7d', fallback: true }
  } catch { /* Keep the valid three-day response if the extra lookup fails. */ }
  return current
}

export function rankingIssue(error, action = 'load') {
  const reason = String(error?.message || '')
  if (/登录|未授权|验证|cookie|captcha|签名已失效|unauthenticated/i.test(reason)) {
    return action === 'load' ? '工作台登录已失效，请重新登录。' : '请检查采集浏览器的登录和验证状态，再重新采集。'
  }
  if (/断开|未连接|bridge|detached|浏览器扩展/i.test(reason)) return '采集浏览器连接中断，请检查浏览器连接后重试。'
  if (/超时|网络|fetch|timeout|timed out|offline/i.test(reason)) return '暂时无法连接热榜服务，请稍后重试。'
  if (/正在刷新|任务已切换|未找到视频热榜采集任务/.test(reason)) return '采集任务状态有变，请稍后重载榜单。'
  return action === 'load' ? '榜单暂时无法读取，请重试。' : '本次采集未完成，请检查采集端登录状态后重试。'
}

export function refreshFeedback(snapshot, platform = 'all', previous = null) {
  const rows = snapshot?.items || []
  const task = snapshot?.refresh || {}
  const started = Date.parse(task.startedAt)
  const scope = platform === 'douyin' || platform === 'bilibili' ? platform : 'all'
  const belongs = row => (row.account?.platform || row.video?.platform) === scope
  const hadRows = !!previous?.items?.some(row => scope === 'all' || belongs(row))
  const hasScope = scope !== 'all' && (hadRows || snapshot?.accounts?.some(account => account.platform === scope))
  const visible = hasScope ? rows.filter(belongs) : rows
  const name = hasScope ? (scope === 'douyin' ? '抖音' : 'B站') : ''
  const dated = visible.map(row => Date.parse(row.video?.updatedAt)).filter(Number.isFinite)
  const noFreshRows = Number.isFinite(started) && dated.length === visible.length && dated.every(at => at < started)
  if (!visible.length || noFreshRows || task.completed === 0) {
    const text = visible.length ? `本次未更新${name}作品。` : `所选时段未采集到${name}作品。`
    const keepPrevious = hadRows || (!rows.length && !!previous?.items?.length)
    return { warning: true, keepPrevious, text: text + '请检查采集端登录状态，或切换时间范围。' }
  }
  if (task.failed) return { warning: true, text: `已处理 ${task.completed}/${task.requested} 个账号，${task.failed} 个采集失败。当前榜单共 ${rows.length} 条。` }
  return { warning: false, text: `采集完成，所选时段共 ${rows.length} 条作品。` }
}
