const clean = value => String(value ?? '').trim()
const stageNames = ['文案', '后期', '待发布', '已发布', '延期']

export function scheduleNames(user) {
  return new Set([user?.real_name, user?.display_name, user?.username].map(clean).filter(Boolean))
}

function collaborators(task) {
  if (Array.isArray(task.participants) && task.participants.length) return task.participants
  const raw = task.participants_json || task.participants
  if (Array.isArray(raw)) return raw
  if (!raw || raw === '[]') return []
  try {
    const rows = JSON.parse(raw)
    return Array.isArray(rows) ? rows : []
  } catch {
    // Older schedules store "姓名：分工；姓名：分工" in the same column.
    return String(raw).split(/[;；]/).map(part => {
      const [person, role] = part.split(/[:：]/)
      return { person, role }
    })
  }
}

function assignment(task, names) {
  if (!task || !names.size || task.todo || task.account === '部门待办' ||
      Number(task.schedule_hidden) || task.person === '__deleted__' ||
      ['canceled', 'cancelled', 'deleted'].includes(task.status)) return null
  const primary = clean(task.person)
  const people = collaborators(task)
  const participant = people.find(row => names.has(clean(row?.person || row?.name || row)))
  if (!names.has(primary) && !participant && !names.has(clean(task.parallel_person))) return null
  const roles = participant?.roles || participant?.role
  return {
    shared: people.length > 1 || !!task.parallel_person || (!!primary && !names.has(primary)),
    roles: Array.isArray(roles) ? roles.map(clean).filter(Boolean).join('、') : clean(roles)
  }
}

export function isMyScheduleItem(item, names) {
  const tasks = item?._parallel_items?.length ? item._parallel_items : [item]
  return tasks.some(task => !!assignment(task, names))
}

function stageOf(task) {
  const stage = clean(task.workflow_stage)
  if (stageNames.includes(stage)) return stage
  if (task.status === 'done') return '已发布'
  if (task.status === 'delayed') return '延期'
  if (/后期|剪辑|合成|调色/.test([task.type, task.content, task.remark, task.doc_title].join(' '))) return '后期'
  return clean(task.doc_url) ? '待发布' : '文案'
}

// Treat a schedule date as a calendar day, regardless of local UTC offset or DST.
function dayNumber(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const day = Date.parse(value + 'T00:00:00Z')
  if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== value) return null
  return day / 86400000
}

export function scheduleWeekOffset(firstMonday, date) {
  const start = dayNumber(firstMonday), target = dayNumber(date)
  return start == null || target == null ? 0 : Math.floor((target - start) / 7)
}

// Only keep the fields displayed by the home card. Never cache the team's response.
export function personalSchedule(tasks, user) {
  const names = scheduleNames(user)
  const rows = new Map()
  for (const task of tasks) {
    const id = clean(task?.id)
    if (!id || rows.has(id)) continue
    const mine = assignment(task, names)
    if (!mine) continue
    const date = clean(task.date).slice(0, 10)
    const day = dayNumber(date)
    const stage = stageOf(task)
    const locked = task.signed_schedule_id && task.signed_status === 'locked'
    const delayed = stage === '延期' || task.status === 'delayed' ||
      (task.signed_schedule_id && task.signed_status === 'inquiry')
    rows.set(id, {
      id, date: day == null ? '' : date, day, group: clean(task.group_name), stage,
      account: clean(task.account), title: clean(task.content) || clean(task.type) || '选题待定',
      type: clean(task.type), ...mine, locked: !!locked, delayed: !!delayed && !locked
    })
  }
  return [...rows.values()]
}

export function scheduleLists(rows, today) {
  const current = dayNumber(today)
  const pending = [], published = [], overdue = []
  let todayCount = 0
  for (const row of rows) {
    const offset = row.day == null ? null : row.day - current
    const done = row.stage === '已发布'
    const late = !done && (row.delayed || (!row.locked && offset != null && offset < 0))
    const label = offset == null ? '待定' : offset === 0 ? '今天' : offset === 1 ? '明天'
      : offset === -1 ? '昨天' : row.date.slice(5).replace('-', '/')
    const item = { ...row, label, late, offset }
    if (done) published.push(item)
    else {
      pending.push(item)
      if (late) overdue.push(item)
      if (offset === 0) todayCount++
    }
  }
  // Keep today's work and upcoming releases above old backlog. The delay filter
  // lets people review every overdue item without paging through future work.
  const bucket = item => item.offset == null ? 3 : item.offset === 0 ? 0 : item.offset < 0 ? 2 : 1
  const closest = (a,b) => bucket(a) - bucket(b) || Math.abs(a.offset) - Math.abs(b.offset)
  return {
    pending: pending.sort(closest), published: published.sort((a,b) => (b.day ?? -Infinity) - (a.day ?? -Infinity)),
    overdue: overdue.sort(closest), todayCount
  }
}
