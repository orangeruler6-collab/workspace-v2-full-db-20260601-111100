'use strict'

// Only expose public card fields. Never pass raw objects, signed video URLs,
// collection paths or the platform's implicit zero for missing statistics.
function image(...sources) {
  for(const value of sources) {
    const raw=typeof value==='string' ? value : value?.url_list?.[0]
    if(typeof raw!=='string'||raw.length>4096||/[\\\s\x00-\x1f]/.test(raw))continue
    if(/^\/(?:uploads|assets)\/[a-zA-Z0-9_./-]+$/.test(raw)&&!raw.includes('..'))return raw
    try {
      const url=new URL(raw.startsWith('//')?'https:'+raw:raw)
      if(!/^https?:$/.test(url.protocol)||url.username||url.password||url.port)continue
      if(!/(^|\.)(?:douyinpic|douyin|douyincdn|douyinstatic|byteimg|pstatp|snssdk|ibytedtos|toutiaoimg)\.com$/i.test(url.hostname))continue
      url.protocol='https:'
      return url.href
    }catch{}
  }
}
function metric(...candidates) {
  for(const candidate of candidates) {
    if(typeof candidate==='number' && Number.isSafeInteger(candidate) && candidate>0)return candidate
    if(typeof candidate!=='string')continue
    const match=candidate.trim().match(/^(\d+(?:,\d{3})*(?:\.\d+)?)\s*([万亿])?$/u)
    if(!match)continue
    const value=Number(match[1].replaceAll(',',''))*(match[2]==='亿'?1e8:match[2]==='万'?1e4:1)
    if(Number.isSafeInteger(Math.round(value)) && value>=1 && (match[2]||Number.isInteger(value)))return Math.round(value)
  }
}
function publishDate(value) {
  if(!['number','string'].includes(typeof value))return
  const text=String(value).trim()
  if(/^\d{10}(?:\d{3})?$/.test(text))return new Date(Number(text)*(text.length===10?1000:1)).toISOString()
  if(/^(?:(?:\d{4}[-./年])?\d{1,2}[-./月]\d{1,2}日?(?:[ T][\d:.+ -]+Z?)?|刚刚|[昨今]天(?: \d{1,2}:\d{2})?|\d+\s*(?:分钟|小时|天|周|个月|月|年)前)$/.test(text))return text.slice(0,48)
}
function duration(value) {
  if(!['number','string'].includes(typeof value))return
  const text=String(value).trim()
  if(/^(?:\d+:)?\d{1,2}:[0-5]\d$/.test(text))return text.split(':').reduce((sum,part)=>sum*60+Number(part),0)
  if(/^\d+(?:\.\d+)?$/.test(text)&&Number.isFinite(Number(text)))return Number(text)
}
function publicSampleDetails(video,profile={}) {
  const raw=video.raw||{}
  const author=raw.author||{}
  const result={}
  const avatarUrl=image(video.avatarUrl,profile.avatarUrl,raw.avatar_url,author.avatar_thumb,author.avatar_medium)
  const coverUrl=image(video.coverUrl,raw.coverUrl,raw.cover_url,raw.cover,raw.video?.cover,raw.video?.origin_cover)
  const publishedAt=publishDate(video.publishedAt)||publishDate(raw.create_time)
  const followers=metric(video.followers,profile.followers,profile.follower_count,raw.follower_count,author.follower_count)
  const durationSec=duration(video.durationSec)||duration(video.duration)||duration(raw.duration)
  if(avatarUrl)result.avatarUrl=avatarUrl
  if(coverUrl)result.coverUrl=coverUrl
  if(publishedAt)result.publishedAt=publishedAt
  if(followers)result.followers=followers
  if(durationSec)result.durationSec=durationSec

  const stats={}
  const aliases={likes:'digg_count',comments:'comment_count',favorites:'collect_count',shares:'share_count'}
  for(const [name,key] of Object.entries(aliases)){
    const n=metric(video.stats?.[name],raw.raw_statistics?.[key],raw.statistics?.[key],raw[key])
    if(n)stats[name]=n
  }
  if(Object.keys(stats).length)result.stats=stats
  return result
}
// Cached media has no embedded author/statistics. Read only the existing public
// metadata action for the selected work. Lists call peek(), never the downloader.
function createSourceDetails(runPython, now=Date.now) {
  const records=new Map()
  const pending=new Map()
  function peek(url) {
    const entry=records.get(url)
    if(entry && entry.until>now())return entry.value
    records.delete(url)
  }
  function remember(url,raw) {
    const sourceStats={}
    for(const name of ['likeCount','commentCount','favoriteCount','shareCount']) {
      const n=metric(raw?.sourceStats?.[name])
      if(n)sourceStats[name]=n
    }
    const metadata={
      title:typeof raw?.title==='string'?raw.title.slice(0,500):'',
      author:typeof raw?.author==='string'?raw.author.slice(0,80):'',
      authorAvatar:image(raw?.authorAvatar)||''
    }
    const value={sourceStats,metadata}
    const ttl=Object.keys(sourceStats).length?600000:20000
    if(records.size>=128)records.delete(records.keys().next().value)
    records.set(url,{value,until:now()+ttl})
    return value
  }
  async function read(url) {
    let parsed
    try { parsed=new URL(url) }catch{return {}}
    if(!/^https?:$/.test(parsed.protocol)||parsed.username||parsed.password||parsed.port||
      !/(^|\.)(?:douyin|iesdouyin)\.com$/i.test(parsed.hostname))return {}
    const hit=peek(url)
    if(hit)return hit
    if(pending.has(url))return pending.get(url)
    if(pending.size>=3)return {}
    const work=Promise.resolve()
      .then(()=>runPython('douyin_downloader_bridge.py','metadata',{url,timeout:40},45))
      .then(res=>remember(url,res))
      .catch(()=>remember(url,null))
      .finally(()=>pending.delete(url))
    pending.set(url,work)
    return work
  }
  return {read,remember,peek}
}
module.exports={publicSampleDetails,createSourceDetails}
