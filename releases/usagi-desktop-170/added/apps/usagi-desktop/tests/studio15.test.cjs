'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { setTimeout: wait } = require('node:timers/promises');
const { createAppContext } = require('../src/main/app-context');
const { createWindowManager } = require('../src/main/window-manager');
const { initMediaModule } = require('../src/media/index');
const { sourceMeta } = require('../src/media/source-meta');
const { IPC, EVT } = require('../src/shared/ipc-channels');

test('保存明确返回的原片字段，抖音不显示播放量，空值和临时媒体链接不落库',()=>{
  assert.deepEqual(sourceMeta({author:{nickname:'演示作者',follower_count:123},create_time:'1700000000',
    statistics:{digg_count:'1234',play_count:8000,collect_count:0,comment_count:null,share_count:1},
    mediaUrl:'https://example.invalid/source',ignored:'not metadata'},'douyin'),
    {author:'演示作者',followers:123,likes:1234,shares:1,publishedAt:1700000000000});
  assert.deepEqual(sourceMeta({sourceStats:{playCount:900,likeCount:-1}},'bilibili'),{views:900});
});

function setup(t, apiFetch) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(),'usagi-local-'));
  const ctx = createAppContext({userDataDir,allowInsecureTestFallback:true});
  ctx.auth={getState:()=>({accountHash:'aaaaaaaaaaaaaaaa',user:{id:9100304},loggedIn:true})};
  const all=[];
  class FakeContents extends EventEmitter {
    constructor(){
      super();
      this.id=all.push(this);
      this.sent=[];
      this.mainFrame={url:''};
      this.ipcRenderer=new EventEmitter();
      this.ipcRenderer.invoke=(channel,payload)=>ctx.ipc.invokeForTest(channel,this.event(),payload);
    }
    event(){return {sender:this,senderFrame:this.mainFrame};}
    getURL(){return this.mainFrame.url;}
    async loadURL(url){
      this.mainFrame.url=url;
      if(!url.includes('?work='))this.emit('did-finish-load');
    }
    isLoading(){return false;}
    isDestroyed(){return false;}
    setWindowOpenHandler(){}
    send(channel,payload){
      this.sent.push({channel,payload});
      this.ipcRenderer.emit(channel,{},payload);
    }
  }
  class FakeView{
    constructor(){ this.webContents=new FakeContents(); }
    setBackgroundColor(){}
    setVisible(){}
    setBounds(){}
  }
  class FakeWindow extends EventEmitter{
    constructor(){super();this.webContents=new FakeContents();this.contentView={addChildView(){},removeChildView(){}};}
    getContentSize(){return [1280,765];}
    isDestroyed(){return false;}
    loadURL(url){return this.webContents.loadURL(url);}
  }
  ctx.windows=createWindowManager(ctx,{BrowserWindow:FakeWindow,WebContentsView:FakeView});
  const shell=ctx.windows.createMainWindow().webContents;
  const media=initMediaModule(ctx,{electron:null,apiFetch});
  t.after(()=>{
    ctx.resetMediaScope();
    media.dispose();
    fs.rmSync(userDataDir,{recursive:true,force:true});
  });
  const localPath=path.join(userDataDir,'demo.mp4');
  fs.writeFileSync(localPath,'test fixture');
  const asset=media.localLibrary.registerDownloadedAsset({
    localPath,platform:'douyin',sourceUrl:'https://example.invalid/source',
    sourceMeta:{stats:{likes:68117,views:34191},author:'演示作者'}
  });
  const call=(ch,params)=>ctx.ipc.invokeForTest(ch,shell.event(),{assetId:asset.id,...params});
  return {ctx,media,all,shell,asset,call};
}

function loadPreload(wc){
  let bridge;
  const electron={ipcRenderer:wc.ipcRenderer,contextBridge:{exposeInMainWorld(_k,value){bridge=value;}}};
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../src/preload/web-bridge.js'),'utf8'),{
    require:()=>electron,window:{location:new URL(wc.getURL())},process:{argv:[],isMainFrame:true},
    setTimeout,clearTimeout
  });
  return bridge;
}

test('首次引用先等待工作页和 Vue，再只交付一次，不经过聊天窗口或主壳', {timeout:4500}, async t=>{
  const {ctx,media,all,asset,call}=setup(t);
  const quote={mode:'excerpt',startMs:0,endMs:1600,excerptText:'测试口播片段'};
  const pending=call(IPC.LIBRARY.ATTACH_WRITING,quote);
  const work=all.find(w=>w.getURL().includes('?work='));
  assert(work);
  const preload=loadPreload(work);
  work.emit('did-finish-load');
  await wait(120);
  const invitation=work.sent.find(s=>s.channel===EVT.LIBRARY.REFERENCE_READY)?.payload;
  assert.deepEqual(Object.keys(invitation),['id']);
  assert.equal(media.localLibrary.getAssetById(asset.id).references.length,0);
  for(const wc of all.filter(w=>w!==work)) {
    assert(!wc.sent.some(s=>s.channel===EVT.LIBRARY.ATTACH_PROJECT||s.channel===EVT.LIBRARY.REFERENCE_READY));
    const miss=await wc.ipcRenderer.invoke(IPC.LIBRARY.RECEIVE_REFERENCE,{...invitation,userId:'9100304',step:'receive'});
    assert.equal(miss.ok,false);
  }
  const received=[];
  const off=preload.library.onWritingReference('9100304', async payload=>{
    received.push(payload);
    return true;
  });
  const ack=await pending;
  assert.equal(ack.ok,true);
  assert.equal(received.length,1);
  assert.equal(received[0].text,quote.excerptText);
  assert.equal(received[0].startMs,0);
  assert.equal(received[0].endMs,1600);
  assert.equal(media.localLibrary.getAssetById(asset.id).references.length,1);
  work.send(EVT.LIBRARY.REFERENCE_READY,invitation);
  await wait(20);
  assert.equal(received.length,1);
  off();
  const denied=call(IPC.LIBRARY.ATTACH_WRITING,quote);
  preload.library.onWritingReference('other',()=>{throw Error('不应接收');});
  assert.equal((await denied).ok,false);
  assert.equal(media.localLibrary.getAssetById(asset.id).references.length,1);
  assert.equal(ctx.windows.getActiveTab(),'chat');
});

test('待交付的本机引用在账号切换后清空，历史条目仅保留本账号原片数据', async t=>{
  const {ctx,media,call,asset}=setup(t);
  const pending=call(IPC.LIBRARY.ATTACH_WRITING,{mode:'excerpt',excerptText:'示例文案'});
  media.onAccountChanged(null);
  assert.equal((await pending).ok,false);
  assert.equal(media.localLibrary.listBrief().items.length,0);
  media.onAccountChanged(ctx.auth.getState());
  const restored=media.localLibrary.listBrief().items.find(x=>x.id===asset.id);
  assert.deepEqual(restored.sourceMeta,{likes:68117,author:'演示作者'});
  assert.equal(media.localLibrary.getAssetById(asset.id).references.length,0);
});

test('转写读取的标题与估算时间码不能代替口播，真实元数据回填库中', async t=>{
  let titleOnly=false;
  const {media,call,asset}=setup(t,async()=>new Response(JSON.stringify(titleOnly?
    {ok:true,text:'仅标题',source:'title'}:
    {ok:true,text:'有一段口播',source:'asr',sourceStats:{likeCount:69000,playCount:7000},
      timestampSource:'estimated',segments:[{startMs:0,endMs:2000,text:'有一段口播'}]})));
  const first=await call(IPC.MEDIA.TRANSCRIBE);
  assert.equal(first.ok,true);
  assert.deepEqual(first.transcript.segments,[]);
  assert.deepEqual(media.localLibrary.getAssetById(asset.id).sourceMeta,{author:'演示作者',likes:69000});
  titleOnly=true;
  const retry=await call(IPC.MEDIA.TRANSCRIBE,{force:true});
  assert.equal(retry.ok,false);
  assert.equal(retry.keptPrevious,true);
  assert.equal(media.localLibrary.getAssetById(asset.id).transcript.text,'有一段口播');
});
