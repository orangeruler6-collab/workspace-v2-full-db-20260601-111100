<template>
  <div v-if="m.kind==='references'" class="guide-receipts">
    <button v-for="source in sources" :key="source.id" class="uw-plain" :title="source.title" @click="source.platform==='douyin'||source.platform==='bilibili'?emit('play',source):emit('panel','project')">
      <Play v-if="source.platform==='douyin'||source.platform==='bilibili'"/><FileText v-else/>{{ source.title }}</button>
    <div class="uw-row uw-wrap" v-if="m.failed&&p.failedRefs.length&&m.id===lastFailure">
      <button class="uw-btn" :disabled="busy" @click="emit('run','retryLinks')"><RefreshCw/>只重试失败的 {{ p.failedRefs.length }} 条</button>
      <button v-if="p.failedRefs.some(r=>r.isDoc)" class="uw-plain" @click="emit('authorize')"><ScanQrCode/>扫码中心</button>
    </div>
  </div>
  <section v-if="m.kind==='search'&&sample" class="guide-results" aria-label="抖音搜索结果">
    <div class="guide-strip-nav" v-if="sample.rows.length>1">
      <small>点封面播放原片</small>
      <button class="uw-icon" aria-label="上一组视频" :disabled="atStart" @click="scrollByPage(-1)"><ChevronLeft/></button>
      <button class="uw-icon" aria-label="下一组视频" :disabled="atEnd" @click="scrollByPage(1)"><ChevronRight/></button>
    </div>
    <div class="guide-strip" ref="strip" tabindex="0" @scroll="trackStrip">
      <article v-for="(row,i) in sample.rows" :key="row.id" class="guide-film" :class="{chosen:p.picked===row.id,recommended:sample.recommended===row.id}">
        <button type="button" class="guide-view" :class="{covered:covers[row.id]}" :aria-label="'播放第 '+(i+1)+' 条'" @click="emit('play',row)">
          <img v-if="covers[row.id]" :src="covers[row.id]" alt="" loading="lazy" @error="delete covers[row.id]"/>
          <span><Play :size="15" fill="currentColor"/> {{ String(i+1).padStart(2,'0') }}</span>
          <small>{{ sample.recommended===row.id?'推荐参考':row.author||'查看原片' }}</small>
        </button>
        <strong :title="row.title">{{ row.title }}</strong>
        <div class="guide-stats"><span v-for="stat in referenceStats(row).slice(0,2)" :key="stat.key">{{ stat.name }} {{ stat.value }}</span></div>
        <button type="button" class="uw-plain" :disabled="busy" @click="emit('choose',row)">{{ p.picked===row.id?'已参考':'参考这条' }} <ArrowUpRight/></button>
      </article>
    </div>
    <details class="guide-more">
      <summary>展开 {{ sample.rows.length }} 条作品与推荐理由</summary>
      <div v-for="(row,i) in sample.rows" :key="row.id" class="guide-option">
        <button class="uw-plain" @click="emit('play',row)"><Play/>{{ i+1 }}. {{ row.title }}</button>
        <p v-if="row.why||row.idea">{{ [row.why,row.idea].filter(Boolean).join(' ') }}</p>
        <button class="uw-plain" :disabled="busy" @click="emit('choose',row)">用第 {{ i+1 }} 条做参考 <ArrowRight/></button>
      </div>
    </details>
  </section>
  <details v-if="m.kind==='no-transcript'&&isLast&&sample" class="guide-more guide-fill">
    <summary>手动补充这条视频的口播</summary>
    <textarea v-model="speech" rows="4" maxlength="28000" :disabled="busy" placeholder="粘贴校对后的口播文案" aria-label="补充口播"/>
    <button class="uw-btn" :disabled="busy||!speech.trim()" @click="supply">使用这段口播</button>
  </details>
  <div v-if="p.kind==='copy'&&['analysis','outline'].includes(m.kind)&&outline.length" class="guide-outline">
    <div class="uw-blockhead"><strong>文案大纲</strong><button v-if="isLatestOutline" class="uw-plain" @click="emit('panel','map')"><Network/>编辑脑图</button></div>
    <ol><li v-for="(section,i) in outline" :key="section.id"><b>{{ String(i+1).padStart(2,'0') }}</b><div><strong>{{ section.title }}</strong><p v-for="(point,j) in section.points" :key="j">{{ point }}</p></div></li></ol>
  </div>
  <details v-if="m.kind==='draft'&&m.draft" :open="isLast" class="guide-script">
    <summary>{{ isLast?'本版稿件':'查看当时的稿件' }}</summary><p>{{ isLast?p.draft:m.draft }}</p>
    <div class="uw-row"><button class="uw-plain" @click="emit('copy',isLast?p.draft:m.draft)"><Copy/>复制稿件</button><button class="uw-plain uw-right" @click="emit('panel','draft')"><PencilLine/>编辑当前稿件</button></div>
  </details>
  <div v-if="isLast&&!busy&&m.role==='assistant'" class="guide-next">
    <div v-if="p.guide==='direction'&&!m.error&&m.kind!=='revise'" class="uw-row uw-wrap">
      <button class="uw-btn is-primary" @click="emit('run','confirmDirection')"><Check/>方向可以</button>
      <button class="uw-btn" @click="revise('refineDirection')">想换个方向</button>
    </div>
    <form v-if="p.guide==='offer'||(p.guide==='results'&&m.kind!=='no-transcript')" class="guide-search" @submit.prevent="emit('run','search',{keyword:p.keyword})">
      <div class="uw-row">
        <input v-model="p.keyword" type="text" maxlength="42" aria-label="公开搜索词" placeholder="输入可公开的搜索词"/>
        <button class="uw-btn" :class="{'is-primary':p.guide==='offer'}" :disabled="!p.keyword.trim()"><Search/>{{ p.guide==='offer'?'搜抖音':'重新搜' }}</button>
      </div>
      <button class="uw-plain" type="button" @click="emit('run','skip')">不搜了，直接看大纲 <ArrowRight/></button>
    </form>
    <div v-if="p.guide==='outline'&&!m.error&&p.sections.length&&m.kind!=='revise'" class="uw-row uw-wrap">
      <button class="uw-btn is-primary" @click="emit('confirm')">确认大纲，写成稿 <ArrowRight/></button>
      <button class="uw-btn" @click="revise('refineOutline')">再改改大纲</button>
    </div>
  </div>
</template>
<script setup>
import { computed,ref,watch } from 'vue'
import { checkVideoMediaPreviewCache } from '../../../api/tools'
import { ArrowRight,ArrowUpRight,ChevronLeft,ChevronRight,Check,Copy,FileText,Network,PencilLine,Play,RefreshCw,ScanQrCode,Search } from 'lucide-vue-next'
import { referenceStats } from '../../tools/references.mjs'
const props=defineProps({m:Object,p:Object,busy:Boolean})
const emit=defineEmits(['authorize','panel','play','choose','run','confirm','focus','copy'])
const isLast=computed(()=>props.m.id===props.p.thread.at(-1)?.id)
const lastFailure=computed(()=>props.p.thread.findLast(m=>m.kind==='references'&&m.failed)?.id)
const sample=computed(()=>props.m.researchId===props.p.research?.id?props.p.research:null)
const sources=computed(()=>props.p.sources.filter(s=>props.m.refs?.includes(s.id)))
const isLatestOutline=computed(()=>props.m.id===props.p.thread.findLast(m=>['outline','analysis'].includes(m.kind)&&m.contextId===props.p.contextId)?.id)
const outline=computed(()=>isLatestOutline.value?props.p.sections:props.m.outline||[])
const covers=ref({}),speech=ref('')
const strip=ref(null),atStart=ref(true),atEnd=ref(false)
function trackStrip(){
  const el=strip.value
  if(!el)return
  atStart.value=el.scrollLeft<2
  atEnd.value=el.scrollLeft+el.clientWidth>=el.scrollWidth-2
}
function scrollByPage(delta){
  const el=strip.value
  if(!el)return
  const step=(el.firstElementChild?.getBoundingClientRect().width||185)+10
  el.scrollBy({left:delta*step*Math.max(1,Math.floor(el.clientWidth/step)),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
}
watch(strip,(el,_,cleanup)=>{
  if(!el)return
  const ob=new ResizeObserver(trackStrip);ob.observe(el)
  cleanup(()=>ob.disconnect())
})
function supply(){
  const item=sample.value?.rows.find(r=>r.id===props.m.rowId)
  if(!item||!speech.value.trim()||props.busy)return
  item.transcript=speech.value.trim();item.transcriptOrigin='手动校对';item.transcriptError=''
  emit('choose',item)
}
watch(()=>props.m.kind==='search'?sample.value?.id:'',async(id,_,cleanup)=>{
  covers.value={}
  if(!id)return
  const controller=new AbortController()
  cleanup(()=>controller.abort())
  try{
    const rows=sample.value.rows
    const res=await checkVideoMediaPreviewCache(rows.map(({platform,url})=>({platform,url})),'douyin-hotlist',{signal:controller.signal})
    if(controller.signal.aborted)return
    for(const row of rows){
      const url=res?.items?.[row.platform+'|'+row.url]?.coverUrl
      if(url&&new URL(url,location.href).origin===location.origin)covers.value[row.id]=url
    }
  }catch{/* A missing cover should never trigger a download or hide the result. */}
},{immediate:true})
function revise(action){emit('run',action);emit('focus')}
</script>
<style scoped>
.guide-next:not(:empty),.guide-receipts:not(:empty),.guide-results,.guide-outline,.guide-script{margin-top:12px}
.guide-receipts{display:flex;flex-wrap:wrap;gap:10px;max-width:100%}
.guide-receipts button.uw-plain{max-width:100%;text-align:left;overflow-wrap:anywhere;white-space:normal}
.guide-search{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;align-items:center;max-width:510px;padding-top:3px}
.guide-search button{flex:none;justify-self:start}
.guide-search input{min-width:0;flex:1}
.guide-outline,.guide-script,.guide-more{border-radius:14px;border:1px solid var(--uw-line);padding:14px 16px;font-size:13px;background:var(--uw-bg);line-height:1.75;overflow-wrap:anywhere}
.guide-outline ol{margin:12px 0 0;padding:0;list-style:none}
.guide-outline li{display:flex;align-items:baseline;gap:13px}
.guide-outline li+li{margin-top:12px}
.guide-outline li b{font-size:12px;color:var(--uw-accent);font-variant-numeric:tabular-nums}
.guide-outline p,.guide-more p{margin:3px 0 0;color:var(--text-dim)}
.guide-script p{white-space:pre-wrap;line-height:1.85;font-size:14px;user-select:text}
.guide-script summary,.guide-more summary{cursor:pointer;font-weight:600}
.guide-strip-nav{display:flex;gap:5px;align-items:center;margin-bottom:6px}
.guide-strip-nav small{font-size:12px;color:var(--uw-dim);margin-right:auto}
.guide-strip-nav .uw-icon{width:27px;height:26px;border:1px solid var(--uw-line);border-radius:8px;background:var(--uw-bg)}
.guide-strip-nav .uw-icon:disabled{opacity:.38}
.guide-strip{display:flex;align-items:stretch;gap:10px;overflow-x:auto;max-width:100%;scroll-snap-type:x proximity;scrollbar-width:thin;padding-bottom:8px}
.guide-film{flex:0 0 clamp(165px,43%,255px);scroll-snap-align:start;min-width:0;border:1px solid var(--uw-line);border-radius:14px;background:var(--uw-bg);padding:10px;display:flex;flex-direction:column;gap:8px}
.guide-film:is(.recommended,.chosen){border-color:color-mix(in srgb,var(--uw-accent) 50%,var(--uw-line))}
.guide-film strong{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:13px;line-height:1.55;font-weight:600;overflow-wrap:anywhere}
.guide-view{display:flex;aspect-ratio:2/1;width:100%;justify-content:space-between;gap:9px;align-items:center;padding:9px;border-radius:9px;border:0;cursor:pointer;font:inherit;background:linear-gradient(115deg,var(--uw-tint),var(--uw-soft));color:var(--uw-accent)}
.guide-fill{margin-top:12px}.guide-fill textarea{margin:8px 0}
.guide-view.covered{position:relative;isolation:isolate;overflow:hidden;align-items:flex-end;color:#fff;background:#262530}
.guide-view img,.guide-view.covered:after{position:absolute;inset:0;z-index:-1;width:100%;height:100%;object-fit:cover}
.guide-view.covered:after{content:"";background:linear-gradient(transparent 10%,#12121fbf)}
.guide-view:hover{filter:brightness(.96)}.guide-view span{display:flex;gap:6px;align-items:center;font-weight:650;flex:none}
.guide-view small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-left:auto;font-size:11px}
.guide-stats{display:flex;flex-wrap:wrap;gap:10px;font-size:11px;color:var(--uw-dim);margin-top:auto}
.guide-film .uw-plain{align-self:flex-start}
.guide-more{padding:8px 12px;background:var(--uw-soft);border:0}
.guide-option{border-top:1px solid var(--uw-line);padding:11px 0;margin-top:7px}
.guide-option button.uw-plain{white-space:normal;line-height:1.65;text-align:left;font-weight:600}
</style>
