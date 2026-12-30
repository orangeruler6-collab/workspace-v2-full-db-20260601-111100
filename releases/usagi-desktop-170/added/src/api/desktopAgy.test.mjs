import test from 'node:test'
import assert from 'node:assert/strict'
import {nextScope,runLocal,localConversation,createLocalWriter} from './desktopAgy.mjs'
function mock(run){
 const subscribers=new Set(),aborts=[]
 return {
   onEvent(fn){subscribers.add(fn);return ()=>subscribers.delete(fn)},
   cancel(body){aborts.push(body.requestId)},
   emit(info){subscribers.forEach(cb=>cb(info))},
   run(data){return run(data,this)},
   subscribers,aborts
 }
}
test('only accepts the current request, unsubscribes, preserves response order',async()=>{
 const deltas=[]
 const bridge=mock(({requestId},b)=>{
    b.emit({requestId:'other',kind:'delta',text:'stale'})
    b.emit({requestId,kind:'delta',text:'开头'})
    b.emit({requestId,kind:'delta',text:'很好'})
    return {text:'开头很好'}
 })
 let last
 await localConversation({message:'怎么看'}, {agyScope:'chat:5',onDelta:({delta})=>deltas.push(delta),onDone:d=>last=d.reply},null,bridge)
 assert.equal(last,deltas.join(''));assert.equal(last,'开头很好')
 assert.equal(bridge.subscribers.size,0)
})
test('abort is propagated to the correct request, late responses ignored',async()=>{
 const ac=new AbortController()
 let resume,request
 const bridge=mock(data=>new Promise(resolve=>{request=data;resume=resolve}))
 const task=runLocal({scope:'chat:5',prompt:'test',delta:()=>assert.fail(),signal:ac.signal},bridge)
 ac.abort()
 await assert.rejects(task,{name:'AbortError'})
 bridge.emit({requestId:request.requestId,kind:'delta',text:'late'})
 resume({text:'ignored'})
 assert.deepEqual(bridge.aborts,[request.requestId])
 assert.equal(bridge.subscribers.size,0)
})
test('read-only tools require approval, output is never rendered as chat when requesting a tool',async()=>{
 const call='{"usagi_tool":"local_fs_list","path":"demo","cwd":"unexpected"}'
 const bridge=mock(({requestId},b)=>{b.emit({requestId,kind:'delta',text:call});return {text:call}})
 const cap={desktopCapabilities:{enabled:true,tools:['local_fs_list']}}
 let req
 await localConversation(cap,{agyScope:'chat:3',onClientToolCalls:b=>req=b,onDelta:()=>assert.fail()},null,bridge)
 assert.equal(req.calls[0].requireApproval,true)
 assert.deepEqual(req.calls[0].args,{path:'demo'})
 await assert.rejects(localConversation({},{agyScope:'chat:3'},null,bridge),/超出可用范围/)
 await assert.rejects(localConversation(cap,{agyScope:'chat:3',onClientToolCalls:()=>assert.fail()},null,mock(()=>({text:'{"usagi_tool":"local_shell_run"}'}))),/超出可用范围/)
})
test('does not downgrade or silently hide CLI errors',async()=>{
 await assert.rejects(runLocal({scope:'x',prompt:'y'},mock(()=>({ok:false,error:'需要登录'}))),/需要登录/)
 assert.throws(()=>nextScope('chat',''),/保存/)
 assert.throws(()=>nextScope('chat','..\\42'),/保存/)
})
test('project writer keeps context separated across project resets',async()=>{
 const seen=[]
 const prior=globalThis.window
 try{
 globalThis.window={usagiDesktop:{agy:mock(data=>{seen.push(data);return {text:'当前答复'}})}}
 let context='p1'
 const ask=createLocalWriter(()=>nextScope('copy',context))
 await ask({system:'讨论',prompt:'项目一',history:[]})
 context='p2'
 await ask({system:'讨论',prompt:'项目二',history:[]})
 assert.deepEqual(seen.map(v=>v.scope),['copy:p1','copy:p2'])
 assert(!seen[1].prompt.includes('项目一'))
 }finally{globalThis.window=prior}
})
