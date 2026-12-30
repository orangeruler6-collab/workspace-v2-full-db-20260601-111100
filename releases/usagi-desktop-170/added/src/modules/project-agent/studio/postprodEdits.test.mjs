import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { localConversation } from '../../../api/desktopAgy.mjs'
import { buildMotionSandboxSrcdoc } from '../../../composables/desktopBridgeCore.mjs'
import { editGuide, prepareEdit, readEditReply, timelineStamp } from './postprodEdits.mjs'

const project = {
  id: 'ep1', width: 1080, height: 1920, fps: 30,
  tracks: [
    { id: 'a', title: '南极', trackKind: 'video', localPath: 'D:\\sources\\clip.mp4', startSec: 0, durationSec: 5, trimStartSec: 3, trimEndSec: 13, playbackRate: 2 },
    { id: 'b', title: '旁白', trackKind: 'audio', startSec: 2, durationSec: 4, volume: .8, muted: false },
    { id: 'c', title: '副标题', trackKind: 'text', startSec: 3, durationSec: 1, text: '海上' }
  ]
}
const title = { op: 'title', text: '海上日记', style: 'rise', color: '#B8F572', startSec: 0, durationSec: 2.5 }
const makePlan = (...ops) => ({ label: '开场', ops })
const review = (plan, draft = project) => prepareEdit(draft, plan, timelineStamp(draft))
const asReply = plan => `先缩短片头。\n\`\`\`usagi-edit\n${JSON.stringify(plan)}\n\`\`\``

test('only a complete, explicitly designated final plan can become a proposal', () => {
  const plan = makePlan(title)
  assert.deepEqual(readEditReply(asReply(plan).replaceAll('\n', '\r\n')), { content: '先缩短片头。', plan })
  for (const ordinary of ['讨论剪辑', JSON.stringify(plan), '```json\n{}\n```', '```html\n<script>abc</script>\n```']) {
    assert.deepEqual(readEditReply(ordinary), { content: ordinary })
  }
  for (const broken of [asReply(plan).slice(0, -2), asReply(plan) + '\n继续说明', asReply(plan) + '\n' + asReply(plan), asReply('a'.repeat(9000))]) {
    assert.ok(readEditReply(broken).error)
  }
})

test('mock desktop stream delivers the complete proposal through localConversation without running tools', async () => {
  const output = asReply(makePlan(title))
  let onEvent, proposal, chunks = '', stopped = false
  const bridge = {
    onEvent(fn) { onEvent = fn; return () => { stopped = true } },
    async run({ requestId, prompt }) {
      assert.match(prompt, /usagi-edit/)
      onEvent({ requestId, kind: 'delta', text: output.slice(0, 3) })
      onEvent({ requestId, kind: 'delta', text: output.slice(3) })
      return { text: output }
    }
  }
  await localConversation({ message: editGuide }, {
    agyScope: 'test', onDelta: p => { chunks += p.delta },
    onDone: p => { proposal = readEditReply(p.reply) },
    onClientToolCalls: () => assert.fail('unexpected desktop tool')
  }, undefined, bridge)
  assert.equal(chunks, output)
  assert.equal(stopped, true)
  assert.deepEqual(proposal.plan, makePlan(title))
})

test('review is atomic and preserves source, speed, timing and unrelated properties', () => {
  const original = structuredClone(project)
  const plan = makePlan(
    { op: 'shorten', id: 'a', durationSec: 3.1 }, { op: 'move', id: 'b', startSec: 1.5 },
    { op: 'volume', id: 'b', volume: .2 }, { op: 'remove', id: 'c' }, title
  )
  const { rows, tracks } = review(plan)
  assert.deepEqual(project, original)
  assert.equal(rows.length, 5)
  assert.equal(tracks.length, 3)
  assert.deepEqual(tracks[0], { ...project.tracks[0], durationSec: 3.1, trimEndSec: 9.2 })
  assert.deepEqual(tracks[1], { ...project.tracks[1], startSec: 1.5, volume: .2 })
  assert.equal(tracks[2].trackKind, 'motion')
  assert.doesNotMatch(JSON.stringify({ rows, stamp: timelineStamp(project), plan }), /sources|\.mp4|codeHtml/)
  assert.throws(() => review(makePlan(...plan.ops, { op: 'remove', id: 'b' })))
  assert.deepEqual(project, original)
})

test('reject untrusted data, duplicate operations, unknown or omitted clips and locked tracks', () => {
  for (const invalid of [
    { ...title, codeHtml: '<script/>' }, { ...title, text: '<img src=x>' },
    { ...title, text: 'file:///run' }, { ...title, color: 'url(x)' }, { ...title, style: '__proto__' },
    { ...title, durationSec: Infinity }, { ...title, startSec: -1 }, { ...title, durationSec: '1' },
    { op: 'remove', id: 'nonexistent' }, { op: 'remove', id: 'a', path: 'abc' },
    { op: 'volume', id: 'a', volume: .3 }, { op: 'volume', id: 'b', volume: 2 },
    { op: 'move', id: 'a', startSec: NaN }, { op: 'shorten', id: 'a', durationSec: 6 },
    { op: 'shorten', id: 'a', durationSec: .01 }, { op: 'exec' }, null
  ]) assert.throws(() => review(makePlan(invalid)))
  assert.throws(() => review(makePlan()))
  assert.throws(() => review(makePlan(...Array(13).fill(title))))
  const move = { op: 'move', id: 'a', startSec: 1 }
  assert.throws(() => review(makePlan(move, move)))
  assert.throws(() => review(makePlan(move), { ...project, tracks: [...project.tracks, project.tracks[0]] }))
  assert.throws(() => review(makePlan(move), { ...project, tracks: [...Array(24).fill(project.tracks[1]), project.tracks[0]] }))
  const locked = { ...project, overrides: { __nleTracksMeta: { 'track-video-main': { locked: true }, 'track-effect-main': { locked: true } } } }
  assert.throws(() => review(makePlan(move), locked), /解锁/)
  assert.throws(() => review(makePlan(title), locked), /解锁/)
})

test('an old proposal cannot be applied after timeline, source, lock, or canvas changes', () => {
  const saved = JSON.parse(JSON.stringify({ plan: makePlan(title), stamp: timelineStamp(project) }))
  assert.equal(prepareEdit(structuredClone(project), saved.plan, saved.stamp).rows.length, 1)
  for (const changed of [
    { ...project, width: 1920 }, { ...project, fps: 24 }, { ...project, tracks: [] },
    { ...project, tracks: project.tracks.map(c => ({ ...c, localPath: 'changed' })) },
    { ...project, overrides: { __nleTracksMeta: { custom: { locked: true } } } }
  ]) assert.throws(() => prepareEdit(changed, saved.plan, saved.stamp), /时间线已变化/)
})

test('fixed OpenFilm title round-trips through real NLE adapter and draws deterministic frames', async () => {
  const source = readFileSync(new URL('../../postprod/adapter/timelineAdapter.js', import.meta.url))
  const { fromUsagiProject, toUsagiProject } = await import(`data:text/javascript;base64,${source.toString('base64')}`)
  for (const style of ['rise', 'pop', 'fade']) {
    const { tracks } = review(makePlan({ ...title, style }))
    const draft = { ...project, tracks }
    const saved = toUsagiProject(fromUsagiProject(draft), draft)
    const motion = saved.tracks.find(c => c.trackKind === 'motion').motionConfig
    assert.equal(motion.kind, 'openfilm_html')
    assert.equal(motion.params.headline, title.text)
    assert.deepEqual(motion.paramSchema.map(item => item.key), ['headline','accent','position','motion'])
    assert.ok(!motion.codeHtml.includes(title.text))
    assert.match(buildMotionSandboxSrcdoc(motion.codeHtml, motion.params, 0), /connect-src 'none'/)
    const el = { style: {} }
    const context = { window: {}, document: { getElementById: () => el } }
    runInNewContext(motion.codeHtml.match(/<script>([\s\S]*?)<\/script>/)[1], context)
    const frame = t => context.window.film.frame(t, { params: motion.params })
    frame(0)
    assert.equal(el.style.opacity, '0')
    frame(.25)
    const midway = { ...el.style }
    frame(1)
    assert.equal(el.style.top, '-28%')
    motion.params.position = '下方'
    frame(1)
    assert.equal(el.style.top, '26%')
    motion.params.position = '上方'
    frame(1)
    assert.equal(el.textContent, title.text)
    assert.equal(el.style.color, title.color)
    assert.equal(el.style.opacity, '1')
    frame(2.5)
    assert.equal(el.style.opacity, '0')
    frame(.25)
    assert.deepEqual(el.style, midway)
  }
})
