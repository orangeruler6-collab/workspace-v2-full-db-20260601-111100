'use strict'
const path=require('node:path')
const fs=require('node:fs/promises')
const os=require('node:os')
const {execFile}=require('node:child_process')
const {randomUUID}=require('node:crypto')
const {owner}=require('./assistantWorkspace.cjs')
const platforms=['feishu','wecom']
const readScopes='docx:document:readonly docs:document.content:read wiki:node:read sheets:spreadsheet:readonly'
const unauth='请先在扫码中心完成当前账号的授权。'
const parse=s=>JSON.parse(String(s).trim().replace(/^\uFEFF/,''))
const official=(url,pattern)=>{
  try{const u=new URL(url);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&pattern.test(u.hostname)}catch{return false}
}
function documentUrl(platform,value){
  if(typeof value!=='string'||value.length>2048||/[\r\n\0]/.test(value))return ''
  if(platform==='feishu'){
    if(!official(value,/(^|\.)(feishu\.cn|larksuite\.com)$/))return ''
    if(!/^\/(docx?|wiki|sheets)\/[\w-]+\/?$/.test(new URL(value).pathname))return ''
  }else if(platform==='wecom'){
    if(!official(value,/^(doc\.weixin\.qq\.com|docs\.qq\.com)$/)||!/^\/(?:[\w-]+\/)+[\w-]+\/?$/.test(new URL(value).pathname))return ''
  }else return ''
  return value
}
function environment(dir){
  // Only pass OS and network settings. In particular, do not inherit globally
  // configured access tokens, authorization headers, bot IDs or tenant selectors.
  const env={}
  for(const [k,v] of Object.entries(process.env))if(/^(?:Path|SystemRoot|WINDIR|TEMP|TMP|HTTPS?_PROXY|NO_PROXY|ALL_PROXY|LANG|TZ|SystemDrive|ComSpec|PATHEXT)$/i.test(k))env[k]=v
  return {...env,HOME:dir,USERPROFILE:dir,APPDATA:dir,LOCALAPPDATA:dir,XDG_CONFIG_HOME:dir,
    WECOM_CLI_CONFIG_DIR:path.join(dir,'wecom'),LARK_CLI_CONFIG_DIR:path.join(dir,'.lark-cli')}
}
function binary(platform){
  const npm=path.join(os.homedir(),'AppData','Roaming','npm','node_modules')
  if(platform==='feishu')return process.env.USAGI_LARK_CLI_EXE||path.join(npm,'@larksuite','cli','bin','lark-cli.exe')
  return process.env.USAGI_WECOM_CLI_EXE||path.join(npm,'@wecom','cli','node_modules','@wecom','cli-win32-x64','bin','wecom-cli.exe')
}
async function prepare(platform,dir){
  await fs.mkdir(dir,{recursive:true,mode:0o700})
  if(platform==='wecom')return fs.mkdir(path.join(dir,'wecom'),{recursive:true,mode:0o700})
  const config=parse(await fs.readFile(path.join(os.homedir(),'.lark-cli','config.json'),'utf8'))
  const app=config.apps?.[0]
  if(!app?.appId||!app.appSecret?.source||!app.appSecret?.id)throw new Error('missing keychain reference')
  const dest=path.join(dir,'.lark-cli')
  await fs.mkdir(dest,{recursive:true,mode:0o700})
  await fs.writeFile(path.join(dest,'config.json'),JSON.stringify({apps:[{appId:app.appId,appSecret:{source:app.appSecret.source,id:app.appSecret.id},brand:app.brand,lang:app.lang}]}),{mode:0o600,flag:'wx'})
}
function command(platform,args,dir,signal,timeout=40000){
  return new Promise((resolve,reject)=>{
    const child=execFile(binary(platform),args,{cwd:dir,env:environment(dir),timeout,windowsHide:true,signal,shell:false,maxBuffer:6*1024*1024,encoding:'utf8'},(error,output)=>{
      // The CLI can include verification codes in diagnostics. Keep them out of responses and logs.
      if(error)reject(new Error('command failed'))
      else resolve(output)
    })
    child.stdin?.end()
  })
}
function contentOf(obj){
  if(!obj||typeof obj!=='object'||obj.ok===false||obj.errcode||obj.error)return ''
  for(const k of ['text','markdown','content','annotated_csv'])if(typeof obj[k]==='string'&&obj[k].trim())return obj[k].trim()
  for(const k of ['values','rows'])if(Array.isArray(obj[k]))return obj[k].map(row=>Array.isArray(row)?row.map(v=>typeof v==='object'?v?.text||'':String(v??'')).join('\t'):'').join('\n').trim()
  for(const k of ['document','data','result','valueRange','value_range','output']){
    const found=contentOf(obj[k]);if(found)return found
  }
  return ''
}
async function discardDirectory(parent,dir){
  // Only disposable folders created by this process can be removed.
  try{
    const expected=path.resolve(parent),name=path.basename(dir)
    if(!/^(?:[0-9a-f-]{36}|document-[A-Za-z0-9]{6})$/.test(name)||path.resolve(dir)!==path.join(expected,name))return
    const real=await fs.realpath(dir)
    if(real!==path.join(await fs.realpath(expected),name)||(await fs.lstat(dir)).isSymbolicLink())return
    await fs.rm(real,{recursive:true,force:true,maxRetries:3})
  }catch{/* The Windows CLI may still be closing its output stream. */}
}
async function readWecom(call,url,dir){
  const folder=await fs.mkdtemp(path.join(dir,'document-'))
  try{
    const data=await call(['doc','get','--docid',url,'--content-type','text','--output-dir',path.basename(folder)])
    const result=data?.data||data
    if(!result||result.errcode||data.ok===false||data.error)throw new Error('read failed')
    let text=contentOf(data)
    const file=result.file_path||((text.length<512&&/\.(?:md|txt)$/i.test(text)&&!/[\r\n]/.test(text))?text:'')
    if(file){
      const expected=await fs.realpath(folder)
      const resolved=await fs.realpath(path.resolve(dir,file)).catch(()=>fs.realpath(path.join(folder,path.basename(file))))
      if(path.dirname(resolved)!==expected||(await fs.stat(resolved)).size>1024*1024)throw new Error('invalid document')
      text=(await fs.readFile(resolved,'utf8')).trim()
    }
    return {title:result.name||result.title||result.document?.title||'企微文档',text}
  }finally{await discardDirectory(dir,folder)}
}
function columnCode(n){
  let value=''
  while(n>0){n--;value=String.fromCharCode(65+n%26)+value;n=Math.floor(n/26)}
  return value
}
async function readSheet(call,url){
  const args=['--url',url,'--as','user','--format','json']
  const info=await call(['sheets','+workbook-info',...args])
  const requested=new URL(url).searchParams.get('sheet')
  const sheets=info.data?.sheets||info.data?.spreadsheet?.sheets||info.sheets||[]
  const code=tab=>tab.sheet_id||tab.sheetId||tab.id
  const target=sheets.find(t=>!t.is_hidden&&!t.hidden&&(!requested||code(t)===requested))
  if(!target||!/^[a-zA-Z0-9_-]{1,64}$/.test(code(target)||''))return {error:'请打开目标工作表后复制含 sheet 的飞书链接，或直接拖入 Excel。'}
  const rows=Number(target.row_count),cols=Number(target.column_count)
  const tooLarge={error:'这张工作表无法完整读取，请直接拖入 Excel 或粘贴需要的部分。'}
  if(!Number.isSafeInteger(rows)||!Number.isSafeInteger(cols)||cols<1||rows<1||rows>12000||cols>1024||cols*rows>600000)return tooLarge
  const text=[],size=Math.min(1500,Math.max(10,Math.floor(48000/cols)))
  for(let start=1;start<=rows;start+=size){
    const range=`A${start}:${columnCode(cols)}${Math.min(rows,start+size-1)}`
    const response=await call(['sheets','+csv-get',...args,'--sheet-id',code(target),'--range',range,'--skip-hidden'])
    const data=response?.data||response
    if(response.ok===false||response.error||data.has_more||data.truncated||typeof data.annotated_csv!=='string')return tooLarge
    const part=data.annotated_csv.replace(/^\[row=\d+\] ?/gm,'').replace(/^[, \t]*$/gm,'').trim()
    if(part)text.push(part)
    if(text.join('\n').length>250000)return tooLarge
  }
  return {text:text.join('\n'),title:target.title||target.sheet_name||'飞书表格'}
}
function mkdirFor(root,id,platform){return path.join(root,'data','assistant-access',id,platform)}
function createAccess(root,options={}){
  const sessions=new Map(),running=new Set(),execute=options.command||command,initialize=options.prepare||prepare
  async function current(id,platform){
    const base=mkdirFor(root,id,platform)
    try{
      const ref=(await fs.readFile(path.join(base,'active'),'utf8')).trim()
      if(!/^[a-f0-9-]{36}$/.test(ref))return ''
      const dir=path.join(base,ref)
      await fs.access(dir);return dir
    }catch{return ''}
  }
  async function authorized(platform,dir){
    if(!dir)return false
    try{
      const status=await execute(platform,platform==='feishu'?['auth','status','--json']:['auth','show'],dir,undefined,8000)
      if(platform==='feishu')return parse(status)?.identities?.user?.available===true
      return /(?:status\s*:\s*authorized\b|已授权|已配置|\bbot\s*id\s*[:=])/i.test(status)&&!/unauthorized|未授权|未配置/i.test(status)
    }catch{return false}
  }
  function stop(s){
    if(!s)return
    clearTimeout(s.timer);s.controller.abort();if(sessions.get(s.key)===s)sessions.delete(s.key)
    void fs.unlink(path.join(s.dir,'authorize.png')).catch(()=>{})
  }
  async function finish(s){
    if(s.controller.signal.aborted)return
    if(!await authorized(s.platform,s.dir))throw new Error('auth not confirmed')
    if(s.controller.signal.aborted||sessions.get(s.key)!==s)return
    const base=path.dirname(s.dir),tmp=path.join(base,s.sessionId+'.tmp')
    await fs.writeFile(tmp,path.basename(s.dir),{mode:0o600})
    if(s.controller.signal.aborted||sessions.get(s.key)!==s){await fs.unlink(tmp).catch(()=>{});return}
    require('node:fs').renameSync(tmp,path.join(base,'active'))
    s.status='authorized';s.url='';s.qr=''
    await fs.unlink(path.join(s.dir,'authorize.png')).catch(()=>{})
  }
  async function launch(s){
    const {platform,dir,controller:{signal}}=s
    try{
      await initialize(platform,dir);signal.throwIfAborted()
      if(platform==='feishu'){
        const start=parse(await execute(platform,['auth','login','--scope',readScopes,'--no-wait','--json'],dir,signal,22000))
        const url=start.verification_url||start.verification_uri_complete
        if(!official(url,/(^|\.)(?:feishu\.cn|larksuite\.com)$/)||!start.device_code)throw new Error('invalid device grant')
        await execute(platform,['auth','qrcode',url,'--output','authorize.png','--size','320'],dir,signal,7000)
        s.url=url;s.status='pending'
        await execute(platform,['auth','login','--device-code',start.device_code,'--json'],dir,signal,240000)
      }else{
        await execute(platform,['auth','init','--noninteractive','--no-browser','--output-qrcode','authorize.png'],dir,signal,240000)
      }
      await finish(s)
    }catch{
      if(!signal.aborted){s.status='failed';s.url='';s.qr='';await fs.unlink(path.join(dir,'authorize.png')).catch(()=>{})}
    }
  }
  async function access(auth,body){
    const id=owner(auth),{platform,action}=body,key=id+'|'+platform
    if(!id||!platforms.includes(platform))return {error:'请选择授权平台。'}
    let s=sessions.get(key)
    if(action==='status')return {status:await authorized(platform,await current(id,platform))?'authorized':'idle'}
    if(action==='start'){
      if(running.size>=8)return {error:'有多个账号正在扫码，请稍后重试。'}
      if(s)stop(s)
      const sessionId=randomUUID(),dir=path.join(mkdirFor(root,id,platform),sessionId)
      s={sessionId,platform,key,dir,controller:new AbortController(),status:'starting',url:'',qr:'',expiresAt:Date.now()+245000}
      sessions.set(key,s);s.timer=setTimeout(()=>stop(s),245000);s.timer.unref?.()
      running.add(s)
      void launch(s).finally(()=>{
        running.delete(s)
        if(s.status!=='authorized')return discardDirectory(mkdirFor(root,id,platform),dir)
      })
      return {sessionId,status:s.status,expiresAt:s.expiresAt}
    }
    if(!s||!body.sessionId||s.sessionId!==body.sessionId)return {status:'expired'}
    if(action==='cancel'){stop(s);return {status:'idle'}}
    if(action!=='poll')return {error:'不支持的授权操作。'}
    if(!s.qr&&['starting','pending'].includes(s.status)){
      const image=await fs.readFile(path.join(s.dir,'authorize.png')).catch(()=>null)
      if(image&&image.length<650000&&image.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&image.subarray(-8,-4).toString()==='IEND'&&!s.controller.signal.aborted&&['starting','pending'].includes(s.status)){
        s.qr='data:image/png;base64,'+image.toString('base64');s.status='pending'
      }
    }
    return {status:s.status,sessionId:s.sessionId,expiresAt:s.expiresAt,qr:s.qr,verificationUrl:s.url}
  }
  async function document(auth,body){
    const id=owner(auth),platform=body.platform,url=documentUrl(platform,body.url)
    if(!id||!url)return {error:'请粘贴完整的飞书或企微文档链接。'}
    const dir=await current(id,platform)
    if(!await authorized(platform,dir))return {error:unauth}
    try{
      const call=async args=>parse(await execute(platform,args,dir,undefined,65000))
      let data
      if(platform==='wecom')data=await readWecom(call,url,dir)
      else if(new URL(url).pathname.startsWith('/sheets/'))data=await readSheet(call,url)
      else data=await call(['docs','+fetch','--api-version','v2','--doc',url,'--doc-format','markdown','--detail','simple','--as','user','--format','json'])
      if(platform==='feishu'&&new URL(url).pathname.startsWith('/sheets/')&&data.error)return data
      const text=data.data?.has_more||data.has_more||data.data?.truncated?'':contentOf(data)
      if(!text||text.length>250000)return {error:'无法读取完整正文，请导入文件或粘贴需要的片段。'}
      const title=data.data?.document?.title||data.data?.title||data.title||(platform==='wecom'?'企微文档':'飞书文档')
      return {text,title:String(title).slice(0,150)}
    }catch{return {error:'当前授权无法读取这份文档，请检查分享权限、重新授权或上传文件。'}}
  }
  return {access,document,close:()=>{for(const s of sessions.values())stop(s)}}
}
module.exports={createAccess,documentUrl,environment,contentOf,prepare,command,readSheet,readWecom}
