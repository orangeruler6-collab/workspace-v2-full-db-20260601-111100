import test from 'node:test'
import assert from 'node:assert/strict'
import { rankingIssue, readRanking, refreshFeedback } from './ranking.mjs'

const accounts = [{ platform:'douyin' }, { platform:'bilibili' }]
const rows = [{ account:accounts[0], video:{ updatedAt:'2026-12-29T10:00:01Z' } }]
const task = { startedAt:'2026-12-29T10:00:00Z', completed:2, requested:2, failed:0 }

test('only the opening default may use a visibly labelled seven-day fallback', async () => {
  const calls = []
  const load = ({ window }, options) => {
    calls.push([window, options.force])
    return { accounts, items:window === '7d' ? rows : [] }
  }
  const result = await readRanking(load, { allowFallback:true, force:true })
  assert.equal(result.range, '7d')
  assert.equal(result.fallback, true)
  assert.deepEqual(calls, [['3d',true],['7d',true]])
  calls.length = 0
  for (const range of ['24h','3d','30d']) {
    const requested = await readRanking(load, { range, allowFallback:range !== '3d' })
    assert.equal(requested.fallback, false)
    assert.equal(requested.range, range)
  }
  assert.equal(calls.length, 3)
})

test('no expansion for new watchlists, partial platforms or invalid primary responses', async () => {
  for (const data of [{ accounts:[],items:[] },{ accounts, items:rows }]) {
    let calls = 0
    const out = await readRanking(() => { calls++; return data }, { allowFallback:true })
    assert.equal(calls, 1)
    assert.equal(out.data, data)
    assert.equal(out.fallback, false)
  }
  await assert.rejects(readRanking(() => ({}), { allowFallback:true }), /不完整/)
})

test('failed or empty fallback leaves original range and account list intact', async () => {
  for (const fail of [true,false]) {
    const initial = { accounts, items:[] }
    const out = await readRanking(({ window }) => {
      if (window === '3d') return initial
      if (fail) throw Error('network')
      return { accounts:[],items:[] }
    }, { allowFallback:true })
    assert.equal(out.data, initial)
    assert.equal(out.range, '3d')
    assert.equal(out.fallback, false)
  }
})

test('processing accounts does not imply that videos were updated', () => {
  const data = { accounts, refresh:task, items:rows }
  for (const sample of [{ ...data, items:[] }, { ...data, refresh:{ ...task, startedAt:'2026-12-29T10:01:00Z' } }, { ...data, refresh:{ ...task,completed:0 } }]) {
    const feedback = refreshFeedback(sample)
    assert.equal(feedback.warning, true)
    assert.match(feedback.text, /登录/)
    assert.doesNotMatch(feedback.text, /采集完成/)
  }
  assert.equal(refreshFeedback(data,'douyin').warning, false)
  assert.equal(refreshFeedback(data,'bilibili').warning, true)
  assert.equal(refreshFeedback(data,'all').warning, false)
})

test('partial refresh reports failures without exposing collector commands', () => {
  const msg = refreshFeedback({ accounts, items:rows, refresh:{ ...task,completed:1, failed:1 } })
  assert.equal(msg.warning,true)
  assert.match(msg.text,/1\/2/)
  for (const detail of ['错误','cookie','TIMED OUT','bridge','登录','任务已切换']) {
    const warning = rankingIssue(Error('LOCAL_TEST_MARKER ' + detail), 'refresh')
    assert.doesNotMatch(warning, /LOCAL_TEST_MARKER/)
  }
})

test('a different platform returning videos does not clear the currently readable board', () => {
  const previous = { accounts, items: rows }
  const onlyBili = { accounts, items: [{ account: accounts[1], video: rows[0].video }], refresh: task }
  const miss = refreshFeedback(onlyBili, 'douyin', previous)
  assert.equal(miss.keepPrevious, true)
  assert.match(miss.text, /未采集到抖音/)
  assert.equal(refreshFeedback(onlyBili, 'bilibili', previous).warning, false)
  assert.equal(refreshFeedback(onlyBili, 'all', previous).warning, false)
  assert.equal(refreshFeedback(onlyBili, 'douyin', null).keepPrevious, false)
  const older = { ...previous, refresh: { ...task, startedAt: '2026-12-29T11:00:00Z' } }
  assert.equal(refreshFeedback(older, 'douyin', previous).keepPrevious, true)
})
