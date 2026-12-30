<template>
  <div class="reels" :class="{library}">
    <article v-for="(row,i) in display" :key="row.id||row.sourceId" class="reel" :class="{marked:marked(row)}">
      <button type="button" class="tile" :aria-label="'播放第 '+(i+1)+' 条'" @click="play(row)">
        <img v-if="cover(row)" :src="cover(row)" loading="lazy" referrerpolicy="no-referrer" alt="" @error="failed.add(cover(row))"/>
        <strong v-else>{{ String(i+1).padStart(2,'0') }}</strong>
        <span><Play :size="12" fill="currentColor"/>{{ row.durationSec?clock(row.durationSec*1000):'原片' }}</span>
      </button>
      <div class="about">
        <div class="who"><span>{{ row.author||row.account||'抖音作品' }}</span>
          <b v-if="recommended===row.id&&row.id"><Sparkles :size="12"/>推荐</b>
          <small v-if="!library&&row.publishedAt">{{ dateLabel(row.publishedAt) }}</small>
          <small v-else-if="library&&row.text">{{ row.text.length }} 字</small>
        </div>
        <button type="button" class="title" :title="row.title" @click="play(row)">{{ row.title }}</button>
        <div class="facts">
          <span v-for="stat in counters(row).slice(0,library?1:3)" :key="stat.key" :title="stat.label+' '+stat.count.toLocaleString('zh-CN')"><component :is="icons[stat.key]" :size="13"/>{{ stat.value }}</span>
          <button v-if="library" type="button" :aria-expanded="detail===row.sourceId" @click="detail=detail===row.sourceId?'':row.sourceId">转写 <ChevronDown :size="13"/></button>
          <button type="button" class="use" :disabled="busy||marked(row)" @click="$emit('pick',row)"><Check v-if="marked(row)" :size="14"/><Plus v-else :size="14"/>{{ library?(marked(row)?'已引用':'引用'):(marked(row)?'已参考':'参考这条') }}</button>
        </div>
      </div>
      <p v-if="library&&detail===row.sourceId" class="full">{{ row.text }}</p>
      <p v-if="!library&&(row.why||row.idea)" class="rationale">{{ [row.why,row.idea].filter(Boolean).join(' ') }}</p>
    </article>
    <button v-if="!library&&rows.length>3" class="more" :aria-expanded="expanded" @click="expanded=!expanded">{{ expanded?'收起作品':'查看全部 '+rows.length+' 条作品' }}<ChevronDown :size="15"/></button>
  </div>
</template>
<script setup>
import {ref,computed,watch} from 'vue'
import {ChevronDown,Play,Plus,Check,Heart,MessageCircle,Star,Forward,Eye,Sparkles} from 'lucide-vue-next'
import {checkVideoMediaPreviewCache} from '../../../api/tools'
import {clock,link,dateLabel,counters} from './theatre.mjs'
import {safeCoverUrl} from './videoDetails.mjs'
const props=defineProps({rows:Array,library:Boolean,marked:Function,busy:Boolean,recommended:String})
const emit=defineEmits(['play','pick'])
const icons={likes:Heart,comments:MessageCircle,favorites:Star,shares:Forward,views:Eye}
const expanded=ref(false),detail=ref(''),covers=ref({}),failed=ref(new Set())
const display=computed(()=>props.library||expanded.value?props.rows:props.rows.filter((r,i)=>i<3||r.id===props.recommended))
function cover(row){
  return [covers.value[row.url],safeCoverUrl(row.coverUrl)].find(src=>src&&!failed.value.has(src))
}
function play(row){emit('play',row,props.rows)}
watch(()=>props.rows,async(rows,_,cancel)=>{
  const gate=new AbortController()
  cancel(()=>gate.abort())
  const missing=rows.filter(row=>link(row)&&!covers.value[row.url])
  for(let i=0;i<missing.length&&!gate.signal.aborted;i+=30){
    try{
      const list=missing.slice(i,i+30).map(item=>({platform:item.platform||'douyin',url:item.url}))
      const res=await checkVideoMediaPreviewCache(list,'douyin-hotlist',{signal:gate.signal})
      if(gate.signal.aborted)return
      for(const item of list){
        const found=safeCoverUrl(res?.items?.[item.platform+'|'+item.url]?.coverUrl)
        if(found)covers.value[item.url]=found
      }
    }catch{break}
  }
},{immediate:true})
</script>
<style scoped>
.reels{overflow:hidden;container-type:inline-size;font-size:13px;color:var(--uw-ink);line-height:1.5;background:var(--uw-bg)}
.reels:not(.library){border:1px solid var(--uw-line);border-radius:15px}
.reel{padding:14px;display:grid;grid-template-columns:83px minmax(0,1fr);gap:8px 14px;background:transparent}
.reel+.reel{border-top:1px solid var(--uw-line)}
.reel.marked{background:color-mix(in srgb,var(--uw-tint) 50%,transparent)}
.reels button{font:inherit;cursor:pointer;color:inherit;display:flex;align-items:center;gap:4px;background:none;border:none;text-align:left;margin:0;padding:0}
.reels .tile{height:105px;position:relative;isolation:isolate;overflow:hidden;border-radius:9px;justify-content:center;background:radial-gradient(circle at 75% -20%,#a78372,transparent 66%),linear-gradient(130deg,#273a42,#38313d);color:#fff}
.tile img{position:absolute;width:100%;height:100%;object-fit:cover;inset:0;z-index:-2}
.tile:after{content:"";position:absolute;inset:40% 0 0;background:linear-gradient(transparent,#13121acc);z-index:-1}
.tile span{display:flex;align-items:center;gap:4px;position:absolute;bottom:6px;left:7px;font-size:11px}
.tile strong{font-size:23px;opacity:.7}
.tile:hover img{filter:brightness(.9)}
.about{min-width:0;display:flex;flex-direction:column;justify-content:center;gap:6px}
.who,.facts,.who b,.facts span{display:flex;align-items:center;gap:5px}
.who,.facts{font-size:12px;gap:12px;color:var(--uw-dim)}
.who span{max-width:58%;font-weight:550;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.who b,.use{background:var(--uw-tint);color:var(--uw-accent);font-weight:600;font-size:11px;line-height:19px;padding:0 6px;border-radius:5px}
.who small{font-size:11px;margin-left:auto}
.reels .title{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;font-size:14px;font-weight:600;line-height:1.55;overflow:hidden;overflow-wrap:anywhere;white-space:normal}
.facts span{font-variant-numeric:tabular-nums}
.facts .use{margin-left:auto;font-size:12px;color:var(--uw-accent);padding:4px 8px;border-radius:7px;background:var(--uw-tint)}
.facts .use:enabled:hover{color:var(--uw-bg);background:var(--uw-accent)}
.reels .title:hover,.reels .more:hover,.facts button:hover{color:var(--uw-accent)}
.reel p{grid-column:1/-1;padding:8px 12px;margin:0;border-radius:9px;color:var(--uw-dim);background:var(--uw-soft);font-size:12px;line-height:1.75;white-space:pre-wrap;overflow-wrap:anywhere}
.reel p.full{max-height:240px;overflow:auto;font-size:13px;color:var(--uw-ink);user-select:text}
.reels .more{width:100%;justify-content:center;border-top:1px solid var(--uw-line);font-size:12px;color:var(--uw-dim);height:39px}
[aria-expanded=true] svg{transform:rotate(180deg)}
@container(max-width:425px){.reel{padding:11px;gap:8px 11px;grid-template-columns:67px minmax(0,1fr)}.reels .tile{height:92px}.reels .title{font-size:13px}.facts,.who{gap:8px;font-size:11px}.facts span:nth-child(3){display:none}.about{gap:4px}.facts .use{padding:3px 6px}}
@container(max-width:330px){.facts span:nth-child(2),.who small{display:none}.facts .use{padding:2px}.reel{grid-template-columns:57px minmax(0,1fr)}}
</style>
