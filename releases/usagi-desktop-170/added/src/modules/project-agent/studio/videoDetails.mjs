import { publicVideoLink } from '../../tools/references.mjs'

const string = (value, limit=500) => typeof value==='string' ? value.trim().slice(0,limit) : ''
const realNumber = value => typeof value==='number' || typeof value==='string' && /^\d+(\.\d+)?$/.test(value.trim())
  ? Number(value) : NaN
function count(value) {
  const n=realNumber(value)
  // The collection pipeline also uses 0 for unknown fields.
  return Number.isSafeInteger(n) && n>0 ? n : undefined
}
function publicUrl(value) {
  const link=publicVideoLink(value)
  return link && !new URL(link).port ? link : ''
}
function videoIdentity(link) {
  const url=new URL(link)
  if(/(?:^|\.)bilibili\.com$/i.test(url.hostname)) {
    const key=url.pathname.match(/^\/video\/(BV[0-9a-z]+|av\d+)(?:\/|$)/i)?.[1]
    // A Bilibili multipart URL may refer to a completely different segment.
    return key ? 'bili/'+key+'/'+(url.searchParams.get('p')||'1') : ''
  }
  if(!/(?:^|\.)(?:douyin|iesdouyin)\.com$/i.test(url.hostname))return ''
  const key=url.pathname.match(/^\/(?:share\/)?(?:video|note)\/(\d+)(?:\/|$)/)?.[1] || url.searchParams.get('modal_id')
  return /^\d+$/.test(key||'') ? 'dy/'+key : ''
}
export function sameVideoLink(leftUrl,rightUrl) {
  const left=publicUrl(leftUrl),right=publicUrl(rightUrl)
  if(!left||!right)return false
  if(left===right)return true
  const id=videoIdentity(left)
  return Boolean(id && id===videoIdentity(right))
}

function localAsset(value) {
  if(typeof value!=='string' || value.length>2048 || /[\\\s#\x00-\x1f]/.test(value))return ''
  try {
    const origin=globalThis.location?.origin || 'https://local.invalid'
    const url=new URL(value,origin)
    if(url.origin!==origin || url.username || url.password || (!value.startsWith('/') && !globalThis.location?.origin))return ''
    if(!/^\/(?:uploads|assets)\/[A-Za-z0-9._/-]+$/.test(url.pathname))return ''
    return url.pathname+url.search
  } catch {return ''}
}
export function safeCoverUrl(value) {
  if(typeof value!=='string' || value.length>4096 || /[\\\s\x00-\x1f]/.test(value))return ''
  const local=localAsset(value)
  if(local)return local
  try {
    const url=new URL(value.startsWith('//')?'https:'+value:value)
    if(!['https:','http:'].includes(url.protocol)||url.port||url.username||url.password)return ''
    if(!/(^|\.)(?:(?:douyinpic|douyin|douyincdn|douyinstatic|byteimg|pstatp|snssdk|ibytedtos|toutiaoimg|hdslb|bilibili|bilivideo)\.com|bilivideo\.cn)$/i.test(url.hostname))return ''
    url.protocol='https:'
    return url.href
  } catch {return ''}
}

function msOf(row,prefix) {
  const ms=row[prefix+'Ms'] ?? row[prefix+'_ms'] ?? row[prefix+'_time']
  const n=ms==null ? realNumber(row[prefix+'Sec'] ?? row[prefix])*1000 : realNumber(ms)
  return Number.isSafeInteger(Math.round(n)) && n>=0 ? Math.round(n) : null
}
export function normalizeSegments(rows) {
  if(!Array.isArray(rows))return []
  const result=[],ids=new Set()
  for(const row of rows) {
    const text=string(row?.text,28000)
    if(!text)continue
    const startMs=msOf(row,'start'),endMs=msOf(row,'end')
    if(startMs==null || endMs!=null && endMs<startMs)continue
    let id=string(row.id,100) || (Number.isSafeInteger(row.id)?String(row.id):'s'+result.length)
    while(ids.has(id))id+='-'
    ids.add(id)
    result.push({id,startMs,endMs,text})
  }
  return result.sort((a,b)=>a.startMs-b.startMs)
}

function rejectedTranscript(data) {
  const sources=[data?.source,data?.transcriptionSource,data?.transcriptSource,data?.transcriptOrigin]
  return data?.fallback || sources.some(value=>/(?:^|[:_ -])(metadata|title|description|caption|仅标题)(?:$|[:_ -])/i.test(String(value||'')))
}
export function readTranscript(data) {
  if(rejectedTranscript(data))return ''
  const text=string(data?.text || data?.transcript_text || data?.transcript || data?.transcription,28000)
  if(!text || text===string(data?.title,28000) || text===string(data?.caption,28000) || /^(?:转写失败|暂无字幕|无法提取|没有识别到|error[:：])/i.test(text))return ''
  return text
}

function published(value) {
  const raw=typeof value==='number'?String(value):string(value,60)
  if(/^\d{10}(?:\d{3})?$/.test(raw))return new Date(Number(raw)*(raw.length===10?1000:1)).toISOString()
  return /^\d+$/.test(raw)?'':raw
}
function duration(value) {
  const n=realNumber(value)
  if(Number.isFinite(n) && n>0)return n
  if(/^(?:\d+:)?\d{1,2}:[0-5]\d$/.test(string(value)))return value.split(':').reduce((s,t)=>s*60+Number(t),0)
}
const fields={
  likes:['likes','likeCount','digg_count','like_count'],
  comments:['comments','commentCount','comment_count','reply_count'],
  favorites:['favorites','favoriteCount','collectCount','collect_count','favorite_count'],
  shares:['shares','shareCount','share_count','repost_count'],
  views:['views','playCount','play_count','view_count']
}

// First source wins. Use later previews only to fill holes on this same work.
// The projection deliberately excludes raw platform objects and expiring media links.
export function normalizeVideoDetails(row,...supplements) {
  const rows=[row,...supplements].filter(item=>item && typeof item==='object')
  const url=rows.map(item=>publicUrl(item.url)).find(Boolean)||''
  const platform=url ? (/(^|\.)(?:bilibili\.com|b23\.tv)$/i.test(new URL(url).hostname)?'bilibili':'douyin')
    : rows.find(item=>item.platform)?.platform==='bilibili'?'bilibili':'douyin'
  const out={url,platform,stats:{},segments:[],transcript:'',transcriptOrigin:''}
  const caption=string(row?.caption,28000)
  for(const item of rows) {
    if(item.platform && item.platform!==platform || item.url && !sameVideoLink(item.url,url))continue
    for(const data of [item,item.metadata].filter(Boolean)) {
      out.title ||= string(data.title,500)
      out.author ||= string(data.author,80) || string(data.author?.nickname,80) || string(data.authorName,80) || string(data.account,80)
      out.avatarUrl ||= safeCoverUrl(data.avatarUrl) || safeCoverUrl(data.authorAvatar) || safeCoverUrl(data.avatar_url)
      out.coverUrl ||= safeCoverUrl(data.coverUrl) || safeCoverUrl(data.cover) || safeCoverUrl(data.thumbnail)
      out.mediaUrl ||= localAsset(data.mediaUrl)
      out.publishedAt ||= published(data.publishedAt ?? data.create_time ?? data.pubdate)
      out.durationSec ||= duration(data.durationSec) || duration(realNumber(data.durationMs)/1000) || duration(data.duration)
      out.followers ||= count(data.followers) || count(data.followerCount) || count(data.follower_count) || count(data.author?.follower_count)
      for(const stats of [data.stats,data.sourceStats,data.statistics,data].filter(Boolean)) {
        for(const [key,aliases] of Object.entries(fields)) {
          if(key==='views' && platform!=='bilibili' || out.stats[key])continue
          const value=aliases.map(alias=>count(stats[alias])).find(Boolean)
          if(value)out.stats[key]=value
        }
      }
    }
    if(rejectedTranscript(item))continue
    const segments=/^(?:none|estimated|synthetic|approximate)$/i.test(item.timestampSource||'') ? [] : normalizeSegments(item.segments)
    const supplied=item.transcript||item.text||item.transcript_text||item.transcription
    const transcript=readTranscript({...item,title:item.title||out.title,caption:item.caption||caption,
      text:supplied||segments.map(seg=>seg.text).join('\n')})
    if(!transcript || transcript===out.title || transcript===caption || out.transcript && transcript!==out.transcript)continue
    out.transcript=transcript
    out.transcriptOrigin ||= string(item.transcriptOrigin,64) || string(item.transcriptSource,64) || string(item.source,64)
    // Editing a project copy must not make an older set of captions override its text.
    // Exact punctuation and spacing can differ between ASR sentence and paragraph forms.
    if(!out.segments.length&&segments.length){
      const speech=value=>value.replace(/[\s\p{P}]/gu,'')
      if(speech(segments.map(s=>s.text).join(''))===speech(transcript))out.segments=segments
    }
  }
  return out
}
