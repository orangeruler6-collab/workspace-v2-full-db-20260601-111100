'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const {createHash} = require('node:crypto')
const {createSourceDetails,publicSampleDetails} = require('./assistantVideoDetails.cjs')
const {createCatalog} = require('./assistantCatalog.cjs')
const {runInNewContext} = require('node:vm')
require('tsx/cjs')
const {sampleCards,searchInTask} = require('../style-workbench/lib/assistant-research.ts')

const id='71234567890001',url='https://www.douyin.com/video/'+id
const cover='https://p3.douyinpic.com/demo.webp',avatar='https://p9.douyinpic.com/icon.webp'
const sample={title:'100 秒登顶',author:'演示',authorAvatar:avatar,sourceStats:{likeCount:74015,shareCount:100,playCount:180000}}
const temporary=async t=>{
  const folder=await fs.mkdtemp(path.join(os.tmpdir(),'sample-detail-test-'))
  t.after(()=>fs.rm(folder,{force:true,recursive:true,maxRetries:3}))
  return folder
}
test('sample card projection never forwards a guessed count, views, download URL or unrelated host',()=>{
  const rows=sampleCards([{id,title:sample.title,likes:100,stats:{views:88},coverUrl:'https://douyinpic.com.example.net/a',
    downloadUrl:'private',author:sample.author}],'山顶')
  assert.equal(rows.length,1)
  for(const key of ['likes','stats','coverUrl','downloadUrl'])assert.equal(key in rows[0],false)
  const details=publicSampleDetails({coverUrl:cover,duration:'01:42',publishedAt:1700000000,
    raw:{avatar_url:avatar,follower_count:150000,raw_statistics:{digg_count:100,comment_count:8,share_count:0,play_count:500}}})
  assert.deepEqual(details,{coverUrl:cover,avatarUrl:avatar,followers:150000,durationSec:102,publishedAt:'2023-11-14T22:13:20.000Z',stats:{likes:100,comments:8}})
})
test('actual search DOM reader takes metrics from labelled elements only and keeps dates, covers and authors', async()=>{
  const card={
    id:'waterfall_item_'+id,
    innerText:[sample.title,'@演示','点赞 6.8万','352 收藏','08:36','2026-11-22'].join('\n'),
    querySelector(selector){
      if(selector.includes('/user/'))return {innerText:'@演示',querySelector:()=>({src:avatar,getAttribute:()=>null})}
      if(selector==='video')return {poster:cover}
      if(selector.includes('comment-count'))return {innerText:'1,234',getAttribute:()=>''}
      return null
    },
    querySelectorAll(){return []}
  }
  const document={body:{innerText:''},readyState:'complete',getElementById:key=>key===card.id?card:null,
    querySelectorAll:sel=>sel.includes('waterfall_item')?[card]:[]}
  const run=async args=>{
    const [,session,cmd]=args
    if(cmd==='--window')return '{"page":"1"}'
    if(cmd==='wait')return 'done'
    if(cmd==='eval')return JSON.stringify(runInNewContext(args.at(-1),{document,location:{pathname:'/search/test',origin:'https://www.douyin.com'}},{timeout:2000}))
    if(cmd==='tab' && args[3]==='list')return '[{"page":"1"}]'
    if(cmd==='tab' && args[3]==='close')return '{"closed":"1"}'
    if(cmd==='close')return 'Browser session tab lease released'
    throw Error(session)
  }
  const [hit]=await searchInTask('山顶',{},run)
  assert.equal(hit.title,sample.title)
  assert.equal(hit.author,'演示')
  assert.deepEqual(hit.stats,{likes:68000,comments:1234,favorites:352})
  assert.equal(hit.durationSec,516)
  assert.equal(hit.publishedAt,'2026-11-22')
  assert.equal(hit.avatarUrl,avatar)
  assert.equal(hit.coverUrl,cover)
})
test('catalog includes real raw cover, author details, stats and transcript without expanding the shortlist',async t=>{
  const root=await temporary(t),account='花无缺',dir=path.join(root,'data/style-library/douyin',account)
  for(const name of ['videos','transcripts'])await fs.mkdir(path.join(dir,name),{recursive:true})
  const write=(name,data)=>fs.writeFile(path.join(dir,name),JSON.stringify(data))
  await write('account.json',{id:'A',platform:'douyin',name:account,avatarUrl:avatar})
  await write('style.meta.json',{sampleVideoIds:[id]})
  const video={id,platform:'douyin',accountId:'A',title:'样例标题',transcriptStatus:'completed',raw:{video_url:'private',cover_url:cover,
    follower_count:5000,raw_statistics:{digg_count:84000,share_count:100,play_count:0}},stats:{likes:60000,comments:500,views:88}}
  await write('videos/'+id+'.json',video)
  await fs.writeFile(path.join(dir,'transcripts/'+id+'.txt'),'真实口播')
  const list=createCatalog(root),{items:[row]}=await list()
  assert.equal(row.text,'真实口播')
  assert.equal(row.author,account)
  assert.equal(row.avatarUrl,avatar)
  assert.equal(row.coverUrl,cover)
  assert.equal(row.followers,5000)
  assert.deepEqual(row.stats,{likes:60000,comments:500,shares:100})
  assert.equal(row.raw,undefined)
  video.stats.likes=59999
  await write('videos/'+id+'.json',video)
  assert.deepEqual((await list()).items,[])
})
test('cached source lookup uses public Douyin metadata once, isolates clips and tolerates provider failure',async()=>{
  let runs=0,stamp=0
  const source=createSourceDetails(async (file,action,options)=>{
    runs++
    assert.equal(file,'douyin_downloader_bridge.py')
    assert.equal(action,'metadata')
    if(options.url!==url)throw Error('offline')
    return sample
  },()=>stamp)
  assert.equal(source.peek(url),undefined)
  const [a,b]=await Promise.all([source.read(url),source.read(url)])
  assert.deepEqual(a,b)
  assert.equal(a.metadata.authorAvatar,avatar)
  assert.deepEqual(a.sourceStats,{likeCount:74015,shareCount:100})
  await source.read(url)
  await source.read('https://douyin.com.example.org/video/1')
  assert.equal(runs,1)
  assert.deepEqual((await source.read(url+'1')).sourceStats,{})
  assert.equal(runs,2)
  stamp=610000
  assert.equal(source.peek(url),undefined)
})
test('cache-only lists stay offline, selected cached media gets author and interactions without re-downloading or transcribing',async t=>{
  const root=await temporary(t),base=path.join(root,'public/uploads/douyin-hotlist')
  const key=createHash('sha1').update('douyin|'+url).digest('hex').slice(0,24)
  for(const [folder,ext] of [['media','mp4'],['previews','jpg']]){
    await fs.mkdir(path.join(base,folder),{recursive:true})
    await fs.writeFile(path.join(base,folder,key+'.'+ext),'offline fixture')
  }
  const calls=[]
  const routes=require('../routes/tools.cjs')({root,runPython:async(file,action)=>{calls.push(action);return sample}})
  const get=body=>new Promise(resolve=>routes['/api/transcribe/media-preview']({storageScope:'douyin-hotlist',...body},resolve))
  const list=()=>get({cacheOnly:true,items:[{url,platform:'douyin'}]})
  const before=await list()
  assert.equal(before.items['douyin|'+url].mediaUrl,'/uploads/douyin-hotlist/media/'+key+'.mp4')
  assert.deepEqual(calls,[])
  const hit=await get({platform:'douyin',url,needTranscript:false,persistVideo:true,needSourceMetadata:true})
  assert.equal(hit.metadata.authorAvatar,avatar)
  assert.equal(hit.sourceStats.shareCount,100)
  assert.equal(hit.text,'')
  assert.deepEqual((await list()).items['douyin|'+url].sourceStats,hit.sourceStats)
  assert.deepEqual(calls,['metadata'])
})
test('desktop transcript response carries downstream sample details and the original timestamp data',async t=>{
  const root=await temporary(t)
  const result={author:sample.author,text:'口播',avatarUrl:avatar,sourceStats:{likeCount:80000},segments:[{text:'口播',startMs:100,endMs:900}]}
  const routes=require('../routes/desktopWorkbench.cjs')({root,toolsRoutes:{'/api/transcribe/douyin':(body,cb)=>cb(result)}})
  const out=await new Promise(resolve=>routes['/api/desktop/workbench/transcribe']({platform:'douyin',url},resolve))
  assert.deepEqual(out.sourceStats,result.sourceStats)
  assert.deepEqual(out.segments,result.segments)
  assert.equal(out.avatarUrl,avatar)
})

