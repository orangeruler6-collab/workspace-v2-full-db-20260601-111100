import test from 'node:test'
import assert from 'node:assert/strict'
import {buildQueue,adjacent,counters,clock,dateLabel,segmentAt,citation,sourceKeyFor} from './theatre.mjs'
import {normalizeVideoDetails} from './videoDetails.mjs'
const row=(id,author='甲')=>({author,platform:'douyin',url:'https://www.douyin.com/video/710000000'+id})
test('same-author clips and cross-author navigation preserve the original selected object',()=>{
 const a=row(1),b=row(2,'乙'),c=row(3),same={...c}
 const q=buildQueue(c,[a,b,same,{url:'javascript:void(0)'}])
 assert.equal(q.length,2)
 assert.equal(q[0].items[1],c)
 assert.equal(adjacent(q,a,1),c)
 assert.equal(adjacent(q,c,1,'author'),b)
 assert.equal(adjacent(q,b,-1,'author'),a)
 assert.equal(adjacent(q,c,1,'next'),b)
 assert.equal(adjacent(q,b,1,'next'),undefined)
})
test('source metadata never manufactures a view count on Douyin or a missing statistic',()=>{
 const stats={likes:120000,views:560001,comments:0,favorites:NaN}
 assert.deepEqual(counters({platform:'douyin',stats}).map(v=>v.key),['likes'])
 assert.deepEqual(counters({platform:'bilibili',stats}).map(v=>v.key),['likes','views'])
 assert.equal(dateLabel('2026-02-11T18:30:00.000Z'),'2026.02.12')
})
test('timestamp boundaries handle 00:00, gaps and the final line',()=>{
 const lines=[{startMs:0,endMs:1234},{startMs:1234,endMs:2000},{startMs:3000}]
 assert.equal(segmentAt(lines,0),0)
 assert.equal(segmentAt(lines,1234),1)
 assert.equal(segmentAt(lines,2400),-1)
 assert.equal(segmentAt(lines,3000),2)
 assert.equal(segmentAt([],0),-1)
 assert.equal(clock(60599),'01:00')
})
test('citations keep origin and boundaries, never store the temporary movie',()=>{
 const src=row(3)
 const meta=normalizeVideoDetails(src,{title:'短片',mediaUrl:'/uploads/sample.mp4',sourceStats:{likeCount:123}})
 const cite=citation(meta,src,{text:'夜景',startMs:0,endMs:1700,kind:'时间码选段'})
 assert.equal(cite.startMs,0)
 assert.equal(cite.sourceUrl,src.url)
 assert.equal(cite.stats.likes,123)
 assert(!('mediaUrl' in cite))
 assert.notEqual(sourceKeyFor(cite),sourceKeyFor({...cite,endMs:5000}))
 assert.notEqual(sourceKeyFor(cite),sourceKeyFor({...cite,kind:'提取框架'}))
 assert.notEqual(sourceKeyFor(cite),sourceKeyFor({...cite,sourceUrl:row(7).url}))
})
test('same starting frame may refer to a different local excerpt or framework',()=>{
 const data={localAssetId:'video-3',mode:'excerpt',startMs:0,endMs:1000}
 assert.notEqual(sourceKeyFor(data),sourceKeyFor({...data,endMs:1600}))
 assert.notEqual(sourceKeyFor(data),sourceKeyFor({...data,mode:'framework'}))
 assert.equal(sourceKeyFor({localAssetId:data.localAssetId,mode:'full'}),'local:video-3:all')
})
