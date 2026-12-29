'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createTikHubPlayRoutes, resolveVideoId, readMetric}=require('./tikHubPlayCount.cjs');

const id = '7651000000000000001', another = '7651000000000000002';
const url = 'https://www.douyin.com/video/'+id;
const base = '/api/douyin/play-count';
function setup(request, readKey = async () => 'local-test-placeholder') {
  let clock = 0;
  const routes = createTikHubPlayRoutes('.', {request, readKey, now:() => clock});
  const call = (input,extra={},suffix='') => new Promise(resolve => {
    routes[base+suffix]({input,_method:'POST',_auth:{id:8},...extra},resolve);
  });
  return {call, status:()=>call('',{},'-status'), tick:ms=>{clock+=ms;}};
}
function mock(total=748,natural=450,calls=[]) {
  return async (url,options) => {
    const u = new URL(url);
    assert.equal(u.origin,'https://api.tikhub.io');
    assert.equal(options.redirect,'error');
    assert.equal(options.headers.Authorization,'Bearer ' + 'local-test-placeholder');
    const star=u.pathname.endsWith('/xingtu_v2/get_item_play_count');
    if (star) {
      assert.equal(u.searchParams.get('platform_source'),'1');
      assert.equal(u.searchParams.get('need_cover_url'),'false');
    } else assert(u.pathname.endsWith('/app/v3/fetch_video_statistics'));
    const item = u.searchParams.get(star?'item_id':'aweme_ids');
    calls.push(item);
    const data = star ? {item_id:item,exist:true,watch_cnt:total} :
      {statistics_list:[{aweme_id:'0000000000000000000',play_count:99},{aweme_id:item,play_count:natural}]};
    return Response.json({code:200,data,ignored:'private-response'});
  };
}
test('IDs, canonical links, notes and share text preserve the work ID',async()=>{
  for(const input of [id,url,url+'?foo=1',another+' '+url+'。分享',
    'https://douyin.com/note/'+id,'https://www.douyin.com/user/test?modal_id='+id,
    'https://www.iesdouyin.com/share/video/'+id+'/', 'https://www.douyin.com/?aweme_id='+id]) {
    assert.equal(await resolveVideoId(input),id);
  }
});
test('only resolves public Douyin short links and rechecks redirects without the key',async()=>{
  const chain=[];
  const req=async(u,opt)=>{
    chain.push(u.href);
    assert.equal(opt.headers,undefined);
    assert.equal(opt.redirect,'manual');
    return new Response(null,{status:302,headers:{location:chain.length===1?'/go':url}});
  };
  assert.equal(await resolveVideoId('去看 http://v.douyin.com/aA1/ 复制',req),id);
  assert.deepEqual(chain,['https://v.douyin.com/aA1/','https://v.douyin.com/go']);
  let redirects=0;
  await assert.rejects(resolveVideoId('https://v.douyin.com/abc/',async()=>{
    redirects++;return new Response(null,{status:302,headers:{location:'https://unrelated.invalid/video/'+id}});
  }));
  assert.equal(redirects,1);
});
test('invalid inputs do not start a lookup',async()=>{
  let calls=0;
  const {call}=setup(()=>{calls++;},()=>{calls++;});
  for(const v of ['','1',url+' '+url+'2','http://www.douyin.com:234/video/'+id,
    'https://v.douyin.com' + '@invalid.test/video/'+id,'https://invaliddouyin.com/video/'+id,
    'https://douyin.com.invalid/video/'+id,'https://www.douyin.com/user/'+id,{},'x'.repeat(6100)]) {
    assert.equal((await call(v)).ok,false);
  }
  assert.equal(calls,0);
});
test('one explicit query makes two requests, overlapping queries and formats are deduplicated',async()=>{
  const calls=[];
  const {call,tick,status}=setup(mock(921,762,calls));
  const [a,b]=await Promise.all([call(id),call(url,{_auth:{id:2}})]);
  assert.deepEqual(a.result,b.result);
  assert.equal(a.result.comprehensivePlayCount,921);
  assert.equal(a.result.naturalPlayCount,762);
  assert(!JSON.stringify(a).includes('private-response'));
  assert.equal((await call(url)).result.videoId,id);
  assert.deepEqual(calls,[id,id]);
  assert.deepEqual(await status(),{ok:true,cooldownSeconds:3});
  assert.equal((await call(another)).reason,'cooldown');
  tick(180001);
  await call(id);
  assert.equal(calls.length,4);
});
test('status, missing identity and GET never call the vendor or reveal last result',async()=>{
  let count=0;
  const {call,status}=setup(()=>{count++;},()=>{count++;});
  assert.deepEqual(await status(),{ok:true,cooldownSeconds:0});
  assert.equal((await call(id,{_auth:null})).ok,false);
  assert.equal((await call(id,{_method:'GET'})).ok,false);
  assert.equal(count,0);
});
test('no fallback to a different work, precision loss, zero or a fake metric',async()=>{
  assert.equal(readMetric('total',{item_id:id,stats:{watch_cnt:'256'}},id),256);
  for(const item of [undefined,another,Number(id)]) {
    assert.equal(readMetric('total',{item_id:item,watch_cnt:31},id),null);
    assert.equal(readMetric('natural',{statistics_list:[{aweme_id:item,play_count:42}]},id),null);
  }
  for(const n of [null,0,-2,false,'','N/A','4.5',Number.MAX_SAFE_INTEGER+2]) {
    const {result}=await setup(mock(n,300)).call(id);
    assert.equal(result.comprehensivePlayCount,undefined);
    assert.equal(result.naturalPlayCount,300);
  }
  const {result}=await setup(mock(0,0)).call(id);
  assert.deepEqual(Object.keys(result).sort(),['verdict','videoId']);
});
test('a single working source is useful and exceptions stay server-side',async()=>{
  const {call}=setup(async(url,opt)=>{
    if(url.includes('xingtu'))throw new Error('private-response');
    return mock()(url,opt);
  });
  const r=await call(id);
  assert.equal(r.result.naturalPlayCount,450);
  assert.equal(r.result.comprehensivePlayCount,undefined);
  assert(!JSON.stringify(r).includes('private-response'));
});
test('unavailable key, API errors and invalid responses do not echo input or credentials',async()=>{
  const fail=async()=>{throw new Error('private-response');};
  for(const lookup of [setup(fail,fail),setup(fail),setup(async()=>new Response('private-response')),
    ...[401,402,403,404,422,429,500].flatMap(code=>[
      setup(async()=>new Response('private-response',{status:code})),
      setup(async()=>Response.json({code,message:'private-response'}))
    ])]){
    const result=await lookup.call(url);
    assert.equal(result.ok,false);
    assert.doesNotMatch(JSON.stringify(result),/private-response|local-test-placeholder|douyin\.com/);
  }
});
