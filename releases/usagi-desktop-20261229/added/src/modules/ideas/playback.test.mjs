import test from 'node:test'
import assert from 'node:assert/strict'
import { clockTime, videoStats, mediaIdentity, savedPosition, rememberPosition, forgetPositions, hotlistClip, mediaTarget } from './playback.mjs'

test('session resume separates reused IDs by media file, clears short and completed clips and expires the oldest entry', () => {
  const item = { id: 12, localMediaUrl: '/clips/a' }
  const k = mediaIdentity(item)
  const next = mediaIdentity({ ...item, localMediaUrl: '/clips/b' })
  rememberPosition(k, 23, 120)
  assert.equal(savedPosition(k, 120), 23)
  assert.equal(savedPosition(next, 120), 0)
  assert.equal(savedPosition(k, 22), 0)
  rememberPosition(k, 119, 120)
  assert.equal(savedPosition(k, 120), 0)
  rememberPosition(k, 1.2, 4)
  assert.equal(savedPosition(k, 4), 0)
  for (let i = 0; i <= 100; i++) rememberPosition('clip' + i, 12, 60)
  assert.equal(savedPosition('clip0', 60), 0)
  assert.equal(savedPosition('clip100', 60), 12)
  forgetPositions()
  assert.equal(savedPosition('clip100', 60), 0)
})

test('zero counts stay visible while missing fields are hidden, and the source platform survives conversion', () => {
  const row = { video:{id:'x',url:'https://b23.tv/sample',title:'样片',stats:{ likes:0, views:12345, favorites:null, shares:-1 }}, account:{ platform:'bilibili', name:'小夏' } }
  assert.equal(mediaTarget(row).platform, 'bilibili')
  assert.equal(mediaTarget({video:{url:''}}), null)
  const clip = hotlistClip(row, 7, {mediaUrl:'/local/123'})
  assert.equal(clip.rank, 7)
  assert.equal(clip.platform, 'bilibili')
  assert.equal(clip.sourceAuthorName, '小夏')
  assert.deepEqual(videoStats(clip).map(m => m.value), ['1.2万', '0'])
  assert.equal(clockTime(3662.8), '1:01:02')
  assert.equal(clockTime(NaN), '0:00')
})
