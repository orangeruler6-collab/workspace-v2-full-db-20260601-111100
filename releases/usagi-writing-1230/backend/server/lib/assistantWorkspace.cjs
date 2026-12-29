'use strict'
const path=require('node:path')
const fs=require('node:fs')
const sqlite=require('sqlite3')
const kindNames={copy:'文案',plan:'方案',comment:'评论'}
const text=(s,n=120)=>typeof s==='string'?s.trim().slice(0,n):''
function owner(auth){
  const id=Number(auth?.id)
  return Number.isSafeInteger(id)&&id>0?String(id):''
}
function open(file,flags){
  return new Promise((resolve,reject)=>{
    const db=new sqlite.Database(file,flags,error=>{
      if(error){reject(error);return}
      db.configure('busyTimeout',5000)
      resolve({
        run:(sql,args=[])=>new Promise((ok,no)=>db.run(sql,args,function(err){if(err)no(err);else ok(this.changes)})),
        all:(sql,args=[])=>new Promise((ok,no)=>db.all(sql,args,(err,list)=>err?no(err):ok(list))),
        close:()=>new Promise(done=>db.close(done))
      })
    })
  })
}
function supported(state){
  if(state?.version!==1||!Array.isArray(state.projects)||state.projects.length>2000||!state.current||!Object.hasOwn(kindNames,state.mode))return false
  if(!Array.isArray(state.stars)||!Array.isArray(state.skills)||new Set(state.projects.map(p=>p?.id)).size!==state.projects.length)return false
  return state.projects.every(p=>p&&typeof p.id==='string'&&/^[\w-]{3,95}$/.test(p.id)&&Object.hasOwn(kindNames,p.kind)&&
    ['thread','sources','versions','sections','comments','skillIds'].every(k=>Array.isArray(p[k]))&&typeof p.draft==='string'&&typeof p.text==='string')
}
function summary(p){
  return {id:p.id,kind:p.kind,title:text(p.name)||text(p.topic)||text(p.videoTitle)||text(p.thread.find(m=>m?.role==='user')?.text,46)||'未命名'+kindNames[p.kind],updated:Number(p.updated)||0}
}
function published(p){
  return Boolean(p.name||p.topic||p.thread.length||p.draft||p.sections.length||p.comments.length||p.sources.length)
}
function messages(rows){
  return (Array.isArray(rows)?rows:[]).filter(m=>m?.role==='user'||m?.role==='assistant')
    .map(m=>({role:m.role,text:text(m.text||m.content,50000)})).filter(m=>m.text)
}
function preview(p){
  return {...summary(p),thread:messages(p.thread),draft:text(p.draft,250000),
    sections:p.sections.map(s=>({title:text(s?.title),points:(Array.isArray(s?.points)?s.points:[]).map(s=>text(s,800)),content:text(s?.content,50000)})),
    comments:p.comments.map(c=>text(c?.text,2500)).filter(Boolean),sources:p.sources.map(s=>text(s?.title)).filter(Boolean)}
}
function createWorkspace(root){
  const dir=path.join(root,'data'),dbFile=path.join(dir,'assistant-workspaces.db'),chatFile=path.join(dir,'agent_drafts.db')
  let ready
  async function database(){
    if(ready)return ready
    fs.mkdirSync(dir,{recursive:true})
    ready=open(dbFile,sqlite.OPEN_READWRITE|sqlite.OPEN_CREATE).then(async db=>{
      await db.run(`CREATE TABLE IF NOT EXISTS studio_workspaces(
        owner TEXT PRIMARY KEY, name TEXT NOT NULL, revision INTEGER NOT NULL, state TEXT NOT NULL,
        projects TEXT NOT NULL, updated INTEGER NOT NULL)`)
      return db
    }).catch(error=>{ready=null;throw error})
    return ready
  }
  async function workspace(auth,body){
    const id=owner(auth)
    if(!id||String(body.owner||'')!==id)return {error:'账号已变化，请重新打开助手。'}
    if(!['load','save'].includes(body.action))return {error:'不支持的项目操作。'}
    const db=await database()
    if(body.action==='load'){
      const [row]=await db.all('SELECT revision,state FROM studio_workspaces WHERE owner=?',[id])
      return {owner:id,revision:row?.revision||0,state:row?JSON.parse(row.state):null}
    }
    const {state,revision}=body
    if(!Number.isSafeInteger(revision)||revision<0||!supported(state))return {error:'项目数据格式有误，已保留上一次保存。'}
    const serialized=JSON.stringify(state)
    if(Buffer.byteLength(serialized)>24*1024*1024)return {error:'项目空间已满，请导出并整理旧项目。'}
    const items=state.projects.filter(published).map(summary)
    const params=[text(auth.display_name)||text(auth.username)||'成员',serialized,JSON.stringify(items),Date.now(),id]
    const changes=revision===0?
      await db.run('INSERT OR IGNORE INTO studio_workspaces(name,state,projects,updated,owner,revision) VALUES(?,?,?,?,?,1)',params):
      await db.run('UPDATE studio_workspaces SET name=?,state=?,projects=?,updated=?,revision=revision+1 WHERE owner=? AND revision=?',[...params,revision])
    if(!changes)return {owner:id,conflict:true}
    return {owner:id,revision:revision+1}
  }
  async function chats(ownerId,chatId){
    if(!fs.existsSync(chatFile))return []
    const db=await open(chatFile,sqlite.OPEN_READONLY)
    try{
      if(!chatId){
        return await db.all(`SELECT CAST(id AS TEXT) AS id, CAST(user_id AS TEXT) AS owner, username AS name,
          title, updated_at*1000 AS updated, 'chat' AS kind FROM agent_drafts
          WHERE COALESCE(deleted_at,0)=0 AND user_id>0 ORDER BY updated_at DESC`)
      }
      const [row]=await db.all('SELECT title,input,output,messages,updated_at FROM agent_drafts WHERE user_id=? AND id=? AND COALESCE(deleted_at,0)=0',[ownerId,chatId])
      if(!row)return []
      let thread=[]
      try{thread=messages(JSON.parse(row.messages))}catch{}
      if(!thread.length)thread=messages([{role:'user',text:row.input},{role:'assistant',text:row.output}])
      return [{id:chatId,kind:'chat',title:text(row.title),thread,updated:row.updated_at*1000}]
    }finally{await db.close()}
  }
  async function team(auth,body){
    if(!owner(auth)||auth.role!=='admin')return {error:'只有管理员可以查看团队作品。'}
    const db=await database()
    if(body.action==='list'){
      const rows=await db.all('SELECT owner,name,projects FROM studio_workspaces')
      const projects=rows.flatMap(row=>JSON.parse(row.projects).map(p=>({...p,owner:row.owner,name:row.name})))
      const history=await chats()
      const users=new Map([...history,...rows].map(item=>[item.owner,item.name]))
      return {items:[...projects,...history].map(r=>({...r,name:users.get(r.owner)||r.name})).sort((a,b)=>b.updated-a.updated)}
    }
    if(body.action!=='read'||!owner({id:body.owner})||!body.id)return {error:'请指定要查看的作品。'}
    const id=String(body.owner)
    if(body.kind==='chat'){
      const [chat]=await chats(id,String(body.id))
      return chat?{item:chat}:{error:'对话已不存在。'}
    }
    const [row]=await db.all('SELECT state FROM studio_workspaces WHERE owner=?',[id])
    const project=row&&JSON.parse(row.state).projects.find(p=>p.id===body.id&&published(p))
    return project?{item:preview(project)}:{error:'项目已不存在。'}
  }
  return {workspace,team,close:async()=>{if(ready){const db=await ready;ready=null;await db.close()}}}
}
module.exports={createWorkspace,owner}
