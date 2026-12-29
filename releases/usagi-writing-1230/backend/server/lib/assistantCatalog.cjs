'use strict'
const fs=require('node:fs/promises')
const path=require('node:path')

// Keep the team's original curated sample IDs as the first gate. Never fall back
// to all account videos, general vector search, hot lists or other people's files.
const accounts=Object.freeze(['花无缺','木游话说','麦小雯','报告砖家','最游话说','天机妹','策划克星阿强','麦冬冬'])
const minimumLikes=60000
const read=async file=>(await fs.readFile(file,'utf8')).replace(/^\ufeff/,'').trim()
const json=async file=>JSON.parse(await read(file))
async function readAccount(root,account){
  const slug=account==='最游话说'?'最翁说游':account
  const base=path.join(root,'data','style-library','douyin',slug)
  let profile,meta
  try{[profile,meta]=await Promise.all(['account.json','style.meta.json'].map(f=>json(path.join(base,f))))}catch{return []}
  if(!profile?.id||profile.platform!=='douyin'||profile.name!==account||!Array.isArray(meta?.sampleVideoIds))return []
  const list=[]
  for(const id of new Set(meta.sampleVideoIds)){
    if(typeof id!=='string'||!/^\d{10,24}$/.test(id))continue
    try{
      const video=await json(path.join(base,'videos',id+'.json'))
      const likes=video?.stats?.likes
      if(!Number.isSafeInteger(likes)||likes<minimumLikes||video.transcriptStatus!=='completed'||
        video.id!==id||video.accountId!==profile.id||video.platform!=='douyin')continue
      const text=await read(path.join(base,'transcripts',id+'.txt'))
      const title=String(video.title||'').trim()
      if(!text||text===title||/^(?:转写失败|暂无字幕|无法提取|没有识别到|error[:：])/i.test(text))continue
      list.push({sourceId:'hit-'+id,account,title:title.slice(0,170)||`${account} · 口播`,text,
        kind:'爆款转写',platform:'douyin',url:`https://www.douyin.com/video/${id}`,stats:{likes}})
    }catch{/* Missing or incomplete collection artifacts never qualify. */}
  }
  return list
}
async function listHits(root){
  const rows=(await Promise.all(accounts.map(a=>readAccount(root,a)))).flat().sort((a,b)=>b.stats.likes-a.stats.likes)
  const ids=new Set(),texts=new Set()
  return rows.filter(row=>{
    const text=row.text.replace(/\s/g,'')
    if(ids.has(row.sourceId)||texts.has(text))return false
    ids.add(row.sourceId);texts.add(text);return true
  })
}
function createCatalog(root){
  let pending
  return async function catalog(){
    if(!pending)pending=listHits(root).finally(()=>{pending=null})
    return {accounts,minimumLikes,items:await pending}
  }
}
module.exports={createCatalog,accounts,minimumLikes,listHits}
