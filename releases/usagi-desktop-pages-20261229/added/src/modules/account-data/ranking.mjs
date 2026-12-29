const fields = {
  all: { views:'totalViews', likes:'totalLikes', fans:'followers' }
}

// Display only a reported period. Yesterday's count cannot predict a week or month.
export function accountMetric(row, range, key) {
  const field = fields[range]?.[key]
  const raw = row?.metricsByRange?.[range]?.[key] ?? (field ? row?.[field] : null)
  if (raw == null || typeof raw === 'boolean' || !String(raw).trim()) return null
  const n = Number(raw)
  return Number.isFinite(n) && !(key === 'views' && n <= 0) ? n : null
}

export function summarizeMetric(rows, range, key) {
  let value = 0
  let count = 0
  for (const row of rows) {
    const n = accountMetric(row, range, key)
    if (n == null) continue
    value += n
    count++
  }
  return { value, count }
}

export function rankAccounts(rows, range, metric, by = 'id') {
  const groups = new Map()
  for (const row of rows) {
    const value = accountMetric(row, range, metric)
    if (value == null) continue
    const key = (by === 'group' ? row.groupName : by === 'name' ? row.account : row.id) || row.id
    const current = groups.get(key) || {
      id: key, account: by === 'group' ? row.groupName : row.account, groupName: row.groupName, count: 0, value: 0
    }
    current.count++
    current.value += value
    if (by === 'group') current.groupName = `${current.count} 个账号`
    if (by === 'name' && current.count > 1) current.groupName = `合并 ${current.count} 个账号`
    groups.set(key, current)
  }
  const sorted = [...groups.values()].sort((a,b) => b.value - a.value)
  const max = Math.max(1, ...sorted.map(row => Math.abs(row.value)))
  return sorted.map((row,i) => ({ ...row, rank:i + 1, width:Math.abs(row.value) / max * 100 }))
}
