'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeTranscript } = require('../src/renderer/shared/studio-logic');
const { build } = require('../src/renderer/studio/transcript-layout');

function timed(lines, text = lines.join('\r\n')) {
  return normalizeTranscript({ text, timestampSource:'asr_utterance',
    segments: lines.map((text, i) => ({ text, startMs:i * 1000, endMs:(i + 1) * 1000 })) });
}

test('600 字保留原文，超过才分段，忽略空白并按 Unicode 码点计数', () => {
  const exact = ('风景🌙 \n').repeat(200);
  const { mode, length, groups } = build(normalizeTranscript(exact));
  assert.equal(mode, 'original');
  assert.equal(length, 600);
  assert.equal(groups.length, 200);
  const long = normalizeTranscript(exact + '好');
  assert.equal(build(long).mode, 'paragraph');
  assert.equal(build(long, 'original').groups.length, 201);
  assert.equal(build(normalizeTranscript(exact), 'paragraph').mode, 'paragraph');
});

test('段落引用沿用原始换行及真实首尾时间码，切换不写回源数据', () => {
  const model = timed(['起风了', '海水很蓝', '（切至海面）', '下一站是码头', '准备靠岸。']);
  const before = JSON.stringify(model);
  const { groups } = build(model, 'paragraph');
  assert.deepEqual(groups.map(g => model.fullText.slice(g.start,g.end)),
    ['起风了\r\n海水很蓝', '（切至海面）', '下一站是码头\r\n准备靠岸。']);
  assert.deepEqual(groups.map(g => [g.first.startMs, g.last.endMs]),
    [[0, 2000], [2000, 3000], [3000, 5000]]);
  assert.deepEqual(groups.map(g => g.cue), [false, true, false]);
  assert.deepEqual(build(model).groups.map(g => g.parts[0].index), [0,1,2,3,4]);
  assert.equal(JSON.stringify(model),before);
});

test('独立提示、空行和长停顿均断段，未对齐的提示不生成时间码', () => {
  const model = timed(['开场', '风景', '街道', '树影', '结尾'],
    '开场\n（镜头稍停）\n风景\n街道\n\n树影\n结尾');
  model.segments[4].startMs = 7000;
  model.segments[4].endMs = 8000;
  const { groups } = build(model, 'paragraph');
  assert.deepEqual(groups.map(g=>g.parts.map(p=>p.index)), [[0], [null], [1,2], [3], [4]]);
  assert.equal(groups[1].first, undefined);
  assert.equal(groups[1].last, undefined);
  assert.equal(groups[1].cue, true);
});

test('没有换行的超长稿可按句号或长度断开，不增删标点和文字', () => {
  for (const text of ['下雨了，山谷里起雾。'.repeat(120), '月🌙'.repeat(410)]) {
    const { groups } = build(normalizeTranscript(text));
    assert(groups.length > 4);
    assert.equal(groups.map(g => g.parts.map(p=>p.text).join('')).join(''),text);
    assert(groups.every(g => !g.first && Array.from(text.slice(g.start,g.end)).length <= 140));
    if (text.endsWith('。')) assert(groups.every(g=>text.slice(g.start,g.end).endsWith('。')));
  }
});

test('源稿和识别分句换行不一致时保留原始字符和映射位置', () => {
  const model = timed(['出发', '看风景', '一起出发！'], '出发，看风景。一起出发！');
  const { groups } = build(model);
  assert.deepEqual(groups.map(g=>g.parts[0].text), ['出发，','看风景。','一起出发！']);
  assert.equal(groups.map(g=>model.fullText.slice(g.start,g.end)).join(''),model.fullText);
  assert.equal(build(model,'paragraph').groups[0].last.endMs,3000);
  assert.deepEqual(build(normalizeTranscript(null)).groups,[]);
});
