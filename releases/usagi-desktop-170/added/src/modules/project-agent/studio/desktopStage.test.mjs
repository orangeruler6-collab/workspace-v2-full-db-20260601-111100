import test from 'node:test'
import assert from 'node:assert/strict'
import {newProject} from './model.mjs'
import {runWork} from './workflow.mjs'
import {newPostprodScope,postprodSessionKey,readPostprodSession,writePostprodSession,summarizePostprodDraft,needsPostprodApproval} from './postprodSession.mjs'
test('desktop asks the local writer on direction / outline feedback, no automatic searches',async()=>{
 const p=newProject()
 Object.assign(p,{guide:'direction',topic:'春季赏花',direction:'春游攻略',keyword:'春日路线'})
 const prompts=[]
 const env={api:{local:true,chatMinimax:async({system})=>{prompts.push(system);return '我想先比较两种游览路线，你觉得呢？'},generatePublishCopy:()=>assert.fail('unexpected search')},signal:new AbortController().signal,guard(){},progress(){}}
 await runWork(p,{action:'confirmDirection'},env)
 assert.equal(p.guide,'offer')
 assert.equal(prompts.length,1)
 assert.match(p.thread.at(-1).text,/两种游览路线/)
 await runWork(p,{action:'refineDirection'},env)
 assert.equal(p.guide,'direction')
 await runWork(p,{action:'refineOutline'},env)
 assert.equal(p.guide,'outline')
 assert.equal(prompts.length,3)
 assert.equal(p.locked,false)
 assert.equal(p.outlineRejected,true)
})
test('free discussion does not create a draft or force approval',async()=>{
 const p=newProject()
 const env={api:{local:true,chatMinimax:async()=>JSON.stringify({action:'chat',reply:'先说说你想给谁看。'})},signal:new AbortController().signal,guard(){},progress(){}}
 await runWork(p,{action:'message',message:'这个季度什么内容有机会？'},env)
 assert.equal(p.thread.at(-1).text,'先说说你想给谁看。')
 assert.equal(p.draft,'')
 assert.equal(p.guide,'start')
})
test('draft storage separates account, workspace, selected episode and new chats',()=>{
 const before=globalThis.localStorage
 const map=new Map()
 try{
  globalThis.localStorage={setItem:(k,v)=>map.set(k,v),getItem:k=>map.get(k)}
  const key=postprodSessionKey('demo','p1','ep1')
  const scope=newPostprodScope('ep1')
  assert.notEqual(scope,newPostprodScope('ep1'))
  assert(writePostprodSession(key,{draftInput:'第一集',scope,chips:[{id:'1',label:'片子'}]}))
  assert.equal(readPostprodSession(key).draftInput,'第一集')
  for(const other of [['demo','p1','ep2'],['demo','p2','ep1'],['demo2','p1','ep1']]){
   assert.equal(readPostprodSession(postprodSessionKey(...other)),null)
  }
 }finally{globalThis.localStorage=before}
})
test('exported timeline context excludes paths, raw URLs, comments and source code',()=>{
 const ctx=summarizePostprodDraft({epIndex:4,tracks:[{id:1,startSec:2,durationSec:7,localPath:'private',url:'private',motionConfig:{code:'private'},comments:'private'}]})
 assert(!JSON.stringify(ctx).includes('private'))
 assert.equal(ctx.durationSec,9)
 assert.equal(needsPostprodApproval({requireApproval:true},'auto'),true)
})
