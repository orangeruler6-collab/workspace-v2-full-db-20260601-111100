import { test } from 'node:test'
import assert from 'node:assert/strict'
import { profitKpiForPeriod } from './profitKpi.mjs'

const plan = {
  year: 2027, months: {
    1: { department: 140000, groups: { 内容四组: 65000, 经纪二组: 0 } },
    2: { department: 0, groups: { 内容四组: 42000, 经纪二组: null } }
  }
}
const query = (month, group) => profitKpiForPeriod(plan, 2027, month, group)

test('select the exact month, scope and group, never use department as a fallback', () => {
  assert.deepEqual(query(1, null), { state: 'ready', amount: 140000 })
  assert.deepEqual(query('01', '内容四组'), { state: 'ready', amount: 65000 })
  assert.deepEqual(query(2, '内容四组'), { state: 'ready', amount: 42000 })
  for (const name of ['', 'MCN总经办', '内容六组', 'constructor']) {
    assert.deepEqual(query(1, name), { state: 'missing' })
  }
  assert.deepEqual(query(12, '内容四组'), { state: 'missing' })
})

test('a saved zero is a real target, distinct from missing and invalid data', () => {
  assert.deepEqual(query(1, '经纪二组'), { state: 'ready', amount: 0 })
  assert.deepEqual(query(2, null), { state: 'ready', amount: 0 })
  assert.deepEqual(query(2, '经纪二组'), { state: 'invalid' })
  assert.deepEqual(query(13, null), { state: 'invalid' })
})

test('a slow response from a previous year cannot satisfy this year', () => {
  assert.deepEqual(profitKpiForPeriod(plan, 2026, 1, '内容四组'), { state: 'loading' })
  assert.deepEqual(profitKpiForPeriod(null, 2027, 1, null), { state: 'loading' })
  for (const months of [null, [], undefined, 'error']) {
    assert.deepEqual(profitKpiForPeriod({ year: 2027, months }, 2027, 1, null), { state: 'error' })
  }
})

test('never extrapolate a partial year or report a missing year as zero', () => {
  const missing = Array.from({ length: 10 }, (_, i) => i + 3)
  assert.deepEqual(query('', '内容四组'), { state: 'partial', missing })
  assert.deepEqual(query('', null), { state: 'partial', missing })
  assert.deepEqual(query('', '经纪二组'), { state: 'invalid' })
  assert.deepEqual(query('', 'MCN总经办'), { state: 'missing' })
})

test('sum a full calendar year exactly once, including saved zeros and later corrections', () => {
  const months = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [
    i + 1, { department: 3000, groups: { 内容四组: i * 100 } }
  ]))
  const get = group => profitKpiForPeriod({ year: 2027, months }, 2027, '', group)
  assert.deepEqual(get(null), { state: 'ready', amount: 36000 })
  assert.deepEqual(get('内容四组'), { state: 'ready', amount: 6600 })
  months[2].groups.内容四组 = 375
  assert.deepEqual(get('内容四组'), { state: 'ready', amount: 6875 })
  delete months[5].department
  assert.deepEqual(get(null), { state: 'partial', missing: [5] })
  assert.deepEqual(get('内容四组'), { state: 'ready', amount: 6875 })
})

test('invalid snapshots must not cause fabricated percentages', () => {
  for (const row of [null, {}, { groups: [] }, ...[-1, '0', 1.2, 2 ** 55].map(department => ({ groups: {}, department }))]) {
    const malformed = { year: 2026, months: { 12: row } }
    assert.deepEqual(profitKpiForPeriod(malformed, 2026, 12, null), { state: 'invalid' })
  }
})
