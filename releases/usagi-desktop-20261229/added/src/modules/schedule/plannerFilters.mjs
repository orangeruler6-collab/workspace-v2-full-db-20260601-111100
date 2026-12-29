function includesAny(term, values) {
  return !term || values.some(value => String(value ?? '').toLowerCase().includes(term))
}

export function plannerCellMatches(item, term) {
  const tasks = item._parallel_items?.length ? [item, ...item._parallel_items] : [item]
  return tasks.some(task => includesAny(term, [
    task.account, task.content, task.person, task.remark, task.type, task.workflow_stage,
    task.todo?.title, task.todo?.assignee, ...(Array.isArray(task.participants) ? task.participants : []).map(member => member.person)
  ]))
}

export function todoMatches(todo, level, filter, query, groupLabel) {
  if (filter === 'open' && todo.status === 'done') return false
  if (filter === 'soon' && level !== 'today' && level !== 'soon') return false
  if (filter === 'overdue' && level !== 'overdue') return false
  if (filter === 'important' && (todo.status === 'done' || !Number(todo.important))) return false
  if (filter === 'done' && todo.status !== 'done') return false
  return includesAny(query.trim().toLowerCase(), [groupLabel, todo.title, todo.detail, todo.assignee, todo.created_by])
}
