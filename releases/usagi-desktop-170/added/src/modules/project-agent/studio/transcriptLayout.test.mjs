import test from 'node:test'
import assert from 'node:assert/strict'
import {defaultReading,speechParagraphs,alignSpeech,speechSize} from './transcriptLayout.mjs'
const join=blocks=>blocks.flatMap(b=>b.parts).map(p=>p.text).join('')
test('600 visible characters remain in original mode, 601 use paragraphs',()=>{
  const text=('字 \r\n🐰').repeat(300)
  assert.equal(defaultReading(text),'original');assert.equal(defaultReading(text+'啊'),'paragraphs')
})
test('preserve cues, repeated lines and original punctuation without adding timecodes',()=>{
  const text='（地图）\r\n开头\n这个这个。\n\n(素材停顿)\n【收尾】\n'+'🐰'.repeat(701)
  const blocks=speechParagraphs(text)
  assert.equal(join(blocks),text);assert.equal(blocks.filter(b=>b.cue).length,3)
  for(const b of blocks){assert(speechSize(join([b]))<=140);assert(text.startsWith(join([b]),b.offset))}
})
test('use the actual script when ASR sentences use different line breaks, keep their timecodes',()=>{
  const text='第一句，\n原文重复重复。\n（素材）\n后半段。'
  const timed=['第一句','原文重复重复','素材','后半段'].map((text,i)=>({id:i,startMs:i*2000,endMs:i*2000+1800,text}))
  const aligned=alignSpeech(text,timed),blocks=speechParagraphs(text,aligned)
  assert.equal(join(blocks),text);assert.equal(blocks.length,3);assert.equal(blocks[1].parts[0].index,2)
  assert.equal(aligned[2].startMs,4000);assert.equal(timed[2].text,'素材')
  assert.deepEqual(alignSpeech('其他稿件',timed),timed)
})
test('break on silence or blank lines, preserve all punctuation and text offsets',()=>{
  const timed=[{text:'Hi\n',startMs:0,endMs:500},{text:'!!再见！\n\n收尾。',startMs:1900,endMs:2300}]
  const text=timed.map(s=>s.text).join(''),blocks=speechParagraphs(text,timed)
  assert.equal(join(blocks),text);assert.equal(blocks.length,3)
})
