import test from 'node:test'
import assert from 'node:assert/strict'
import { accountMetric, rankAccounts, summarizeMetric } from './ranking.mjs'

const samples = [20, 0, 15, null, 8].map((views,i) => ({
  id:`c${i}`, account:i === 2 ? 'A' : 'ABCDE'[i], groupName:i < 3 ? '甲' : '乙',
  metricsByRange:{month:{views, fans: i - 2, likes:0}}, yesterdayViews:99, totalViews:113
}))

test('overview does not extrapolate yesterday or invent views', () => {
  assert.equal(accountMetric(samples[0], 'year', 'views'), null)
  assert.equal(accountMetric(samples[0], 'all', 'views'), 113)
  assert.equal(accountMetric(samples[0], 'yesterday', 'views'), null)
  assert.deepEqual(summarizeMetric(samples,'month','views'), {count:3, value:43})
  assert.deepEqual(summarizeMetric(samples,'month','likes'), {count:5, value:0})
})
test('rankings consolidate by account, id or group and keep negative fan changes', () => {
  assert.deepEqual(rankAccounts(samples,'month','views','name').map(item => item.value), [35,8])
  assert.deepEqual(rankAccounts(samples,'month','views','id').map(item => item.value), [20,15,8])
  const rows = rankAccounts(samples,'month','fans','group')
  assert.deepEqual(rows.map(row => row.value),[3,-3])
  assert.deepEqual(rows.map(row => row.width),[100,100])
  assert.deepEqual(rows.map(row => row.rank),[1,2])
})
