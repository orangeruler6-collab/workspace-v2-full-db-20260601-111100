import { clip, readTranscript, textOnly, uid, videoLink } from './model.mjs'
import { serviceError } from './authoring.mjs'

export const acceptDocuments='.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.md'
const names={douyin:'抖音',bilibili:'哔哩哔哩',feishu:'飞书',wecom:'企微',unsupported:'其他链接'}
const urlPattern=/https?:\/\/(?:(?!https?:\/\/)[^\s<>"'`，。！？【】（）《》「」；、\u4e00-\u9fff])+/ig
export function classifyReference(input){
  const raw=input.replace(/[,.!:;?)\]}：]+$/g,'')
  let url
  try{url=new URL(raw)}catch{return null}
  if(!/^https?:$/.test(url.protocol)||url.username||url.password||url.port)return null
  let platform='unsupported'
  for(const name of ['douyin','bilibili'])if(videoLink(raw,name))platform=name
  if(/(^|\.)(feishu\.cn|larksuite\.com)$/.test(url.hostname)&&/^\/(docx?|wiki|sheets)\/[\w-]+/.test(url.pathname))platform='feishu'
  if(/^(doc\.weixin\.qq\.com|docs\.qq\.com)$/.test(url.hostname)&&url.pathname.length>2)platform='wecom'
  const isVideo=platform==='douyin'||platform==='bilibili'
  const isDoc=platform==='feishu'||platform==='wecom'
  const videoId=platform==='douyin'?url.pathname.match(/\/(?:video|note)\/(\d+)/)?.[1]||url.searchParams.get('modal_id'):url.pathname.match(/\/video\/(BV[\w]+|av\d+)/)?.[1]
  const sheet=platform==='feishu'&&url.pathname.startsWith('/sheets/')?url.searchParams.get('sheet'):''
  const key=platform+':'+(isVideo&&videoId?videoId:url.hostname+url.pathname.replace(/\/$/,'')+(sheet?'?sheet='+sheet:''))
  return {platform,isVideo,isDoc,key,name:names[platform],url:url.href}
}
export function splitReferences(value=''){
  const refs=new Map()
  const request=String(value).replace(urlPattern,raw=>{
    const item=classifyReference(raw)
    if(item&&!refs.has(item.key))refs.set(item.key,item)
    return ' '
  }).replace(/^[\s，,、；。;]+|[\s，,、；。;]+$/g,'').trim()
  return {items:[...refs.values()],request}
}
export async function fileSource(file,{readFile,parseDocument,signal,guard}){
  const name=clip(file.name,180),suffix=name.split('.').at(-1).toLowerCase()
  if(!name.includes('.')||!acceptDocuments.split(',').includes('.'+suffix))throw new Error('请使用 PDF、Word、Excel 或纯文本文件。')
  if(file.size>20*1024*1024)throw new Error('文件超过 20 MB，请拆分后导入。')
  if(!file.size)throw new Error('这个文件是空的。')
  let text=''
  if(['txt','md','csv'].includes(suffix))text=await file.text()
  else{
    const file_data=await readFile(file)
    guard()
    const response=await parseDocument({filename:name,size:file.size,mime:file.type,file_data},signal)
    text=response?.text
  }
  guard()
  if(!text?.trim())throw new Error('未能提取到正文，可以粘贴文字。')
  if(text.length>250000)throw new Error('这份文档过长，请分段导入需要的内容。')
  return {id:uid(),title:name,text:text.trim(),kind:'文档',active:true}
}
export async function attachFiles(p,files,env){
  const added=[],failed=[]
  const {guard,signal,progress,api}=env
  for(const [index,file] of files.entries()){
    guard()
    progress(`正在读取文档 ${index+1} / ${files.length}`)
    try{
      const item=await fileSource(file,{...api,guard,signal})
      guard()
      const existing=p.sources.find(s=>s.title===item.title&&s.text===item.text)
      if(existing){existing.active=true;existing.pending=true}
      else p.sources.push({...item,pending:true})
      added.push(item.title)
    }catch(error){guard();failed.push(`${clip(file.name,60)} · ${serviceError(error,'文件读取失败')}`)}
  }
  if(added.length&&p.kind==='copy')p.referenceMode='brief'
  return {added,failed}
}
export async function collectReferences(p,items,{api,guard,signal,progress}){
  const collected=[],failed=[]
  if(items.length>24)throw new Error('一次可以处理 24 条不同的链接，请分批添加。')
  for(const [index,item] of items.entries()){
    guard()
    const {platform,key,isVideo,isDoc,url,name}=item
    const current=p.sources.find(s=>s.referenceKey===key&&s.text?.trim())
    if(current){current.active=true;collected.push(current);continue}
    if(!isVideo&&!isDoc){failed.push({...item,reason:'请使用抖音、B 站作品或飞书、企微文档链接。'});continue}
    progress(`${isVideo?'转写视频':'读取文档'} ${index+1} / ${items.length} · ${name}`)
    try{
      const result=isVideo?await api.transcribeVideo(platform,url,signal,'tool'):await api.readDocument({platform,url},signal)
      guard()
      const text=isVideo?readTranscript(result):textOnly(result?.text,250000)
      if(!text)throw new Error(isVideo?'没有有效口播，已跳过标题和简介。':'没有读到文档正文，请检查授权或导入文件。')
      const kind=isVideo?`${name}转写`:`${name}文档`
      const source={id:uid(),referenceKey:key,title:textOnly(result?.title,150)||`${kind} ${index+1}`,text,url,platform,kind,active:true}
      p.sources.push(source);collected.push(source)
    }catch(error){guard();failed.push({...item,reason:serviceError(error,isVideo?'视频转写失败，可重试或粘贴口播。':'文档读取失败，请检查授权或导入文件。')})}
  }
  const keys=new Set(items.map(i=>i.key))
  p.failedRefs=[...p.failedRefs.filter(i=>!keys.has(i.key)),...failed]
  return {collected,failed}
}
