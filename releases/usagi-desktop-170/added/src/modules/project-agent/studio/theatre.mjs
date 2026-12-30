import {videoLink} from './model.mjs'

export const clock=ms=>{
  const s=Math.max(0,Math.floor((Number(ms)||0)/1000))
  return [Math.floor(s/60),s%60].map(n=>String(n).padStart(2,'0')).join(':')
}
export function dateLabel(value){
  if(!value)return ''
  const raw=String(value)
  const m=raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:T| |$)/)
  if(!m)return raw.slice(0,28)
  if(raw.endsWith('Z')&&Number.isFinite(Date.parse(raw))){
    return new Date(Date.parse(raw)+28800000).toISOString().slice(0,10).replaceAll('-','.')
  }
  return m.slice(1).join('.')
}
export const compact=n=>n>=100000000?+(n/100000000).toFixed(1)+'亿':n>=10000?+(n/10000).toFixed(1)+'万':Number(n).toLocaleString('zh-CN')
export function counters(details){
  const stats=details?.stats||{}
  return [['likes','点赞'],['comments','评论'],['favorites','收藏'],['shares','分享'],['views','播放']]
    .filter(([k])=>(k!=='views'||details?.platform==='bilibili')&&Number.isFinite(stats[k])&&stats[k]>0)
    .map(([key,label])=>({key,label,count:stats[key],value:compact(stats[key])}))
}
export const link=row=>videoLink(row?.url||row?.sourceUrl||'',row?.platform||'douyin')
export function buildQueue(row,list=[]){
  const unique=new Map()
  for(const item of [...list,row]){
    const key=link(item)
    if(key&&(!unique.has(key)||item===row))unique.set(key,item)
  }
  const groups=new Map()
  for(const item of unique.values()){
    const author=item.author||item.account||''
    const key=(item.platform||'douyin')+'|'+(item.authorId||author||link(item))
    if(!groups.has(key))groups.set(key,{key,author,items:[],first:item})
    groups.get(key).items.push(item)
  }
  return [...groups.values()]
}
export function adjacent(groups,row,step,type='clip'){
  const index=groups.findIndex(g=>g.items.includes(row))
  if(index<0)return
  const all=type==='clip'?groups[index].items:groups.flatMap(g=>g.items)
  if(type==='author'&&groups.length>1)return groups[(index+groups.length+step)%groups.length].first
  if(type==='next')return all[all.indexOf(row)+1]
  if(all.length<2)return
  return all[(all.indexOf(row)+all.length+step)%all.length]
}
export function segmentAt(segments,t){
  const i=segments.findLastIndex(s=>s.startMs<=t)
  const seg=segments[i]
  if(!seg)return -1
  const end=seg.endMs>seg.startMs?seg.endMs:(segments[i+1]?.startMs??seg.startMs+8000)
  return t<end?i:-1
}
export function citation(details,row,fragment){
  return {platform:details.platform||'douyin',sourceUrl:link(row),localAssetId:row.localAssetId||'',
    title:details.title||row.title||'原片',stats:{...details.stats},author:details.author,coverUrl:details.coverUrl,
    publishedAt:details.publishedAt,followers:details.followers,avatarUrl:details.avatarUrl,durationSec:details.durationSec,...fragment}
}

export function sourceKeyFor(item){
  const {localAssetId,kind,startMs,endMs,mode}=item
  if(localAssetId){
    const old='local:'+localAssetId+':'+(startMs??'all')
    if(mode==='full'||(!mode&&startMs==null&&kind!=='提取框架'))return old
    return [old,mode||kind||'excerpt',endMs??''].join(':')
  }
  const url=link(item)
  return url?['clip',url,kind,startMs??'all',endMs??''].join('|'):''
}
