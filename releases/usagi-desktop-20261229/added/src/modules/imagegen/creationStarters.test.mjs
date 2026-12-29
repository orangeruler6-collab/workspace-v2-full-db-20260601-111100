import assert from 'node:assert/strict'
import test from 'node:test'
import { creationStarters, promptWithStarter, filterArtwork } from './creationStarters.mjs'

test('composition presets keep the draft and reference tokens when switching', () => {
  const draft = '照着 [[asset:spring-path]] 的配色画一座小木屋。'
  const [cover, poster] = creationStarters
  const first = promptWithStarter(draft, cover)
  assert.equal(promptWithStarter(first, poster), draft + '\n' + poster.description)
  assert.equal(promptWithStarter(first, cover), first)
  assert.equal(promptWithStarter('', cover), cover.description)
})

test('edits to a preset are kept as user content', () => {
  const [cover, poster] = creationStarters
  const draft = cover.description.replace('标题区', '品牌标识区')
  assert.equal(promptWithStarter(draft, poster), draft + '\n' + poster.description)
})

test('gallery search looks in loaded descriptions, authors, dimensions and material names', () => {
  const rows = [
    { prompt:'木屋', username:'Alice', ratio:'16:9', model:'gpt-image-2' },
    { name:'森林.png' },
    { prompt:'海风', username:'小夏' }
  ]
  for (const needle of ['alice', '16:9', '木屋', ' IMAGE-2 ']) assert.deepEqual(filterArtwork(rows, needle), [rows[0]])
  assert.deepEqual(filterArtwork(rows,'森林'), [rows[1]])
  assert.equal(filterArtwork(rows,'   '), rows)
  assert.deepEqual(filterArtwork(rows,'无匹配'), [])
})
