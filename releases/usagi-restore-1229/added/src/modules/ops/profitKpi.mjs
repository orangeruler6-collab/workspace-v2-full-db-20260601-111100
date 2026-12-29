// One response covers one calendar year. Values here are already in yuan.
// An omitted value is unconfigured, a saved zero is real, and null marks bad data.
function readMonth(months, month, group) {
  if (!Object.hasOwn(months, month)) return undefined
  const entry = months[month]
  if (!entry || !entry.groups || typeof entry.groups !== 'object' || Array.isArray(entry.groups)) return null
  const source = group === null ? entry : entry.groups
  const key = group === null ? 'department' : group
  if (!key || !Object.hasOwn(source, key)) return undefined
  const value = source[key]
  return Number.isSafeInteger(value) && value >= 0 ? value : null
}

export function profitKpiForPeriod(plan, year, month, group) {
  if (!plan || plan.year !== Number(year)) return { state: 'loading' }
  if (!plan.months || typeof plan.months !== 'object' || Array.isArray(plan.months)) return { state: 'error' }
  if (month) {
    if (!Number.isInteger(Number(month)) || Number(month) < 1 || Number(month) > 12) return { state: 'invalid' }
    const amount = readMonth(plan.months, Number(month), group)
    if (amount === null) return { state: 'invalid' }
    if (amount === undefined) return { state: 'missing' }
    return { state: 'ready', amount }
  }
  let amount = 0
  const missing = []
  for (let m = 1; m <= 12; m++) {
    const value = readMonth(plan.months, m, group)
    if (value === null) return { state: 'invalid' }
    if (value === undefined) missing.push(m)
    else amount += value
  }
  if (missing.length === 12) return { state: 'missing' }
  if (missing.length) return { state: 'partial', missing }
  return Number.isSafeInteger(amount) ? { state: 'ready', amount } : { state: 'invalid' }
}
