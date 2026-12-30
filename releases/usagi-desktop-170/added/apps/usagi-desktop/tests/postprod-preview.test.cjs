'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { FfmpegHelper } = require('../src/media/ffmpeg-helper');
const { PostProdEngine } = require('../src/media/postprod-engine');

function fixture(t, ffmpegHelper) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-'));
  t.after(() => fs.rmSync(folder, { recursive:true, force:true }));
  const engine = new PostProdEngine({ ffmpegHelper, getSaveDir:()=>folder });
  const render = (clips, opts={}) => engine.renderPreviewMp4({
    outputDir:folder, projectName:'preview', jobId:'offline', width:320, height:180, fps:24, clips, ...opts
  });
  return { engine, folder, render };
}

test('空时间线、缺失文件、不可用出点及未支持的轨道明确报错，不能生成空壳 MP4', async t => {
  const { engine, folder, render } = fixture(t,{isAvailable:()=>true});
  const clip = { trackKind:'video', localPath:path.join(folder,'absent.mp4'), durationSec:1 };
  const cases = [
    [[], /没有可导出/], [[clip], /重新关联/], [[{ ...clip, visible:false }], /没有可导出/],
    [[{ ...clip, playbackRate:0 }], /速度/],
    [[{ ...clip, playbackRate:2, trimStartSec:1, trimEndSec:2 }], /出点/],
    [[{ trackKind:'transition' }], /暂不支持/],
    [[{ ...clip, rect:{rotation:15} }], /旋转/],
    [[{ trackKind:'subtitle',text:' ' }], /字幕内容/]
  ];
  for (const [clips, message] of cases) {
    const r = await render(clips);
    assert.equal(r.ok,false);
    assert.match(r.error,message);
  }
  assert.deepEqual(fs.readdirSync(folder),[]);
  assert.equal(engine.getActiveJobsCount(),0);
});

const helper = new FfmpegHelper({workspaceRoot:path.resolve(__dirname,'../../..')});
const canRender = helper.isAvailable() && helper.hasProbe();
function media(...args) {
  return execFileSync(helper.getPaths().ffmpegPath, ['-y','-hide_banner','-loglevel','error', ...args],
    {windowsHide:true,maxBuffer:8*1024*1024,timeout:60000});
}
function makeAV(folder) {
  const file = path.join(folder,'bars.mp4');
  media('-f','lavfi','-i','color=red:s=320x180:r=24:d=1[r];color=blue:s=320x180:r=24:d=1[b];'+
    'color=lime:s=320x180:r=24:d=1[g];[r][b][g]concat=n=3:v=1:a=0',
    '-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=3',
    '-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',file);
  return {trackKind:'video', localPath:file, durationSec:1, trimStartSec:1, trimEndSec:3, playbackRate:2};
}
function rgb(file,t) {
  return media('-ss',String(t),'-i',file,'-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','pipe:1');
}
function level(file) {
  const samples = media('-i',file,'-vn','-ac','1','-ar','48000','-f','s16le','pipe:1');
  return (from,to) => {
    let sum = 0;
    for (let i=from*48000;i<to*48000;i++) sum+=Math.abs(samples.readInt16LE(Math.round(i)*2));
    return sum/((to-from)*48000);
  };
}
async function verified(render,clips,opts) {
  const result = await render(clips,opts);
  assert.equal(result.ok,true,result.error);
  assert.equal(fs.existsSync(result.outputPath),true);
  return { file:result.outputPath, ...await helper.probeMedia(result.outputPath) };
}

test('实编码保留原片声音，画面和声音同步按入点裁剪、倍速、静音和音量', {skip:!canRender}, async t=>{
  const { folder,render } = fixture(t,helper);
  const clip = makeAV(folder);
  const base = await verified(render,[clip]);
  assert.equal(base.durationMs,1000);
  assert.equal(base.audioCodec,'aac');
  const blue=rgb(base.file,.2), green=rgb(base.file,.7);
  assert(blue[2]>210 && blue[1]<20 && blue[0]<20, '入点必须在蓝色片段');
  assert(green[1]>210 && green[2]<20 && green[0]<20, '二倍速后半程应进入绿色片段');
  const reduced=await verified(render,[{...clip,volume:.25}]);
  const ratio=level(reduced.file)(.2,.8)/level(base.file)(.2,.8);
  assert(ratio>.20 && ratio<.30,`音量比例 ${ratio}`);
  const muted=await verified(render,[{...clip,trackId:'main'}],{trackMeta:{main:{muted:true}}});
  assert.equal(muted.audioCodec,'');
  const mixed=await verified(render,[{...clip,muted:true},
    {...clip,trackKind:'audio',startSec:.2,durationSec:.6,playbackRate:.25,fadeInSec:.2,fadeOutSec:.2}]);
  const rms=level(mixed.file);
  assert(rms(0,.14)<10 && rms(.87,.95)<10);
  assert(rms(.21,.25)<rms(.47,.54)*.5 && rms(.74,.78)<rms(.47,.54)*.5);
});

test('无声画面、隐藏轨、中文字幕、变更输出宽高比可合成，特殊字符只作为文字', {
  skip:!canRender || process.platform!=='win32'
},async t=>{
  const { folder,render } = fixture(t,helper);
  const file=path.join(folder,'silent.mp4');
  media('-f','lavfi','-i','color=0x151A2A:s=320x180:r=24:d=1','-c:v','libx264','-pix_fmt','yuv420p',file);
  const silent={trackKind:'video',localPath:file,durationSec:1};
  const text={trackKind:'text',text:"小镇 100% ' ; [x] \\\\ %{n}",posY:72,fontSizePx:18,
    color:'#fff',backgroundColor:'rgba(0,0,0,0.55)',startSec:.25,durationSec:.5};
  const out=await verified(render,[silent,{trackKind:'video',trackId:'hidden'},text],
    {trackMeta:{hidden:{visible:false}},canvasWidth:320,canvasHeight:180,width:180,height:320});
  assert.equal(out.audioCodec,'');
  assert.equal(out.width,180);
  assert.equal(out.height,320);
  const bright=t=>rgb(out.file,t).filter(n=>n>150).length;
  assert(bright(.05)<10 && bright(.5)>100 && bright(.9)<10);
});
