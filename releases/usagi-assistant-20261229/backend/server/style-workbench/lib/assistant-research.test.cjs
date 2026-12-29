const test = require('node:test')
const assert = require('node:assert/strict')
require('tsx/cjs')
const { sampleCards, publicSearchTopic, searchInTask } = require('./assistant-research.ts')
const { generatePublishCopy } = require('./publish-copy.ts')
const row = { id:'1234567891234567890', title:'双人海岛求生开局攻略', author:'小岛' }

test('a public short topic is required and the general copy tool cannot run as a fallback', async () => {
  assert.equal(publicSearchTopic('   海岛生存   '),'海岛生存')
  for(const topic of ['','保密资料','a@b.com','13800138000','https://example.test','产品\n内部文件','文'.repeat(59)]){
    assert.throws(()=>publicSearchTopic(topic))
    await assert.rejects(generatePublishCopy({researchOnly:true,platform:'douyin',sourceText:'素材',topicHint:topic}),/关键词|公开搜索/)
  }
})
test('only actual unique numeric video rows are eligible, metrics are not inferred',()=>{
  const refs=sampleCards([null,{...row,id:'user12'},{...row,id:'9888888888899',title:'生成回答'},row,{...row,likes:900000,views:50}],'海岛')
  assert.equal(refs.length,1)
  assert.equal(refs[0].url,`https://www.douyin.com/video/${row.id}`)
  assert.equal(refs[0].author,row.author)
  assert.equal(refs[0].stats,undefined)
})
function fakeBrowser(controller,action) {
  const events=[],sessions=new Set()
  async function execute(args,options){
    const [,session,...cmd]=args
    assert.match(session,/^assistant-samples-/)
    sessions.add(session)
    if(cmd[0]==='--window'){
      assert.deepEqual(cmd.slice(0,4),['--window','background','tab','new'])
      assert.match(cmd[4],/^https:\/\/www\.douyin\.com\/search\//)
      events.push('create')
      if(action==='openFail')throw new Error('open error')
      return JSON.stringify({page:'mine'})
    }
    if(['eval','wait'].includes(cmd[0])){
      assert.equal(options.signal,controller.signal)
      assert.deepEqual(cmd.slice(1,3),['--tab','mine'])
      events.push(cmd[0])
      if(cmd[0]==='wait')return 'done'
      if(action==='abort'){controller.abort();throw controller.signal.reason}
      if(action==='error')throw new Error('reader failed')
      if(action==='captcha')return JSON.stringify({challenge:true,rows:[]})
      if(action==='none')return JSON.stringify({ready:true,empty:true,rows:[]})
      if(action==='slow')return JSON.stringify({rows:[]})
      if(action==='second'&&events.length<5)return JSON.stringify({rows:[]})
      return JSON.stringify({rows:[row]})
    }
    assert.equal(options.signal,undefined)
    events.push(cmd.join(' '))
    if(cmd[1]==='list')return '[{"page":"mine"}]'
    if(cmd[1]==='close')return '{"closed":"mine"}'
    if(cmd[0]==='close')return 'Browser session tab lease released'
    throw new Error('unknown command')
  }
  return {execute,events,sessions}
}
for(const action of ['normal','second','abort','openFail','error','captcha','none','slow']){
  test(`task scope cleanup before browser release (${action})`,async()=>{
    const controller=new AbortController()
    const {execute,events,sessions}=fakeBrowser(controller,action)
    const operation=searchInTask('海岛',{signal:controller.signal},execute)
    if(action==='none')assert.deepEqual(await operation,[])
    else if(['normal','second'].includes(action))assert.equal((await operation)[0].title,row.title)
    else await assert.rejects(operation,({abort:{name:'AbortError'},openFail:/open error/,error:/reader failed/,captcha:/验证/,slow:/加载较慢/})[action])
    if(action==='second')assert.equal(events.filter(s=>s==='eval').length,2)
    assert.equal(sessions.size,1)
    assert.deepEqual(events.slice(-3),['tab list','tab close mine','close'])
  })
}
