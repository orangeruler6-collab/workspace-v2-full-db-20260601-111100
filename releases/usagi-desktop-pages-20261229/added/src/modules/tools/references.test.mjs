import assert from 'node:assert/strict'
import test from 'node:test'
import { availablePlays, publicVideoLink, referenceStats } from './references.mjs'

test('sample links only open public Douyin and Bilibili web addresses', () => {
  for (const url of ['https://www.bilibili.com/video/BV123', 'https://v.douyin.com/123/', 'https://b23.tv/x']) {
    assert.equal(publicVideoLink(url), url)
  }
  for (const url of ['javascript:void(0)', 'https://douyin.com.invalid/test', 'http://test@douyin.com/', '']) {
    assert.equal(publicVideoLink(url), '')
  }
})

test('references omit Douyin views, zero placeholders and invalid counts', () => {
  const stats = { views:500, likes:120000, comments:'', favorites:null, shares:0 }
  assert.deepEqual(referenceStats({ platform:'douyin', stats }), [{ key:'likes', name:'点赞', value:'12万' }])
  assert.equal(referenceStats({ platform:'bilibili', stats })[0].name, '播放')
  assert.deepEqual(availablePlays({ comprehensivePlayCount:0, naturalPlayCount:undefined }), [])
  assert.deepEqual(availablePlays({ comprehensive_play_count:6500, naturalPlayCount:'-' }), [{ name:'综合播放', value:6500 }])
})
