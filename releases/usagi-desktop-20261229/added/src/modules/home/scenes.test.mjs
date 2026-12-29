import test from 'node:test'
import assert from 'node:assert/strict'
import { dayScenes, sceneAt, scenePreference } from './scenes.mjs'

test('the six scenes cover the local day and each named slot changes on its boundary', () => {
  const expected = ['midnight','midnight','midnight','midnight','midnight','midnight',
    'day','day','day','day','day','lunch','lunch','lunch','teatime','teatime','teatime',
    'golden','golden','night','night','night','night','midnight']
  assert.deepEqual(expected.map((_, hour) => sceneAt(hour).id), expected)
  assert.equal(new Set(dayScenes.map(({ title }) => title)).size, 6)
  assert.equal(sceneAt(0).schedule, '23:00 – 06:00')
  assert.equal(sceneAt(11).greeting, '中午好')
})

test('manual artwork can be pinned, including legacy day/night settings, and invalid choices fall back to auto', () => {
  assert.equal(scenePreference(null), 'auto')
  assert.equal(scenePreference('broken'), 'auto')
  for (const scene of dayScenes) {
    assert.equal(scenePreference(scene.id), scene.id)
    assert.equal(sceneAt((scene.start + 10) % 24, scene.id).id, scene.id)
  }
  assert.equal(sceneAt(13, 'unknown').id, 'lunch')
  assert.equal(sceneAt(8, 'night').id, 'night')
  assert.equal(sceneAt(8, 'auto').id, 'day')
})
