export function agendaOwner(user) {
  return String(user?.id ?? user?.username ?? '')
}

export function dateKey(date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}

export function dueDate(row) {
  if (!row.due_at) return null
  const value = new Date(row.due_at)
  return Number.isFinite(value.getTime()) ? value : null
}

export function dueText(row, now) {
  const date = dueDate(row)
  if (!date) return ''
  const stamp = dateKey(date)
  const prefix = stamp === dateKey(now) ? '今天' : date.getMonth() + 1 + '月' + date.getDate() + '日'
  const time = date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
  return prefix + ' ' + time
}

export function canManageDepartment(user) {
  return user?.role === 'admin' || ['组长','部长'].includes(String(user?.title || '').trim())
}

// Keep group priorities separate from personal tasks. A group task only appears in
// “我的待办” when explicitly assigned to the signed-in user.
export function homeLists(personal, shared, user) {
  const aliases = new Set([user?.real_name, user?.display_name, user?.username].map(name => String(name || '').trim()).filter(Boolean))
  const assigned = row => aliases.has(String(row.assignee || '').trim())
  const rows = shared.filter(row => row && row.id != null && row.title && (assigned(row) || canManageDepartment(user)))
    .map(row => ({ ...row, key: 'schedule/' + row.id, local: false, important: !!Number(row.important), mine: assigned(row) }))
  const all = personal.map(row => ({ ...row, key: 'local/' + row.id, local: true, mine: true })).concat(rows)
  function order(a, b) {
    const deadline = row => dueDate(row)?.getTime() ?? Infinity
    return deadline(a) - deadline(b) || Number(b.created_at || 0) - Number(a.created_at || 0)
  }
  const active = all.filter(row => row.status !== 'done')
  return {
    priority: active.filter(row => row.important).sort(order),
    pending: active.filter(row => row.mine).sort((a,b) => Number(b.important) - Number(a.important) || order(a,b)),
    completed: all.filter(row => row.mine && row.status === 'done'),
    active
  }
}

export function localItems(value) {
  if (!Array.isArray(value)) return []
  return value.filter(row => row && typeof row.title === 'string' && row.title && typeof row.id === 'string')
    .map(({ id, title, important, created_at, status, due_at }) =>
      ({ id, title, important: !!important, created_at, status: status === 'done' ? 'done' : 'open', due_at: due_at || '' }))
}
