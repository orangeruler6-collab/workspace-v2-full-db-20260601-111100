export const statuses = [
  { id:'all', label:'全部成员' },
  { id:'enabled', label:'已启用' },
  { id:'pending', label:'待激活' },
  { id:'disabled', label:'已停用' },
  { id:'left', label:'已离职' }
]

export function memberStatus(person) {
  if (person.is_on_job === false || person.is_on_job === 0) return 'left'
  if (person.is_pending) return 'pending'
  return person.active ? 'enabled' : 'disabled'
}

export function filterDirectory(people, filters) {
  const keyword = String(filters.keyword || '').trim().toLowerCase()
  const rows = people.filter(person => {
    if (filters.type && person.employee_type !== filters.type) return false
    if (filters.group === '__none__' ? person.group_name : (filters.group && filters.group !== person.group_name)) return false
    if (filters.role && person.role !== filters.role) return false
    if (filters.erp && Boolean(person.erp_linked) !== (filters.erp === 'linked')) return false
    return !keyword || [person.display_name, person.username, person.group_name, person.title]
      .some(value => String(value || '').toLowerCase().includes(keyword))
  })
  const counts = { all:rows.length, enabled:0, pending:0, disabled:0, left:0 }
  const visible = []
  for (const person of rows) {
    const status = memberStatus(person)
    counts[status]++
    if (filters.status === 'all' || !filters.status || filters.status === status) visible.push(person)
  }
  return { counts, visible }
}
