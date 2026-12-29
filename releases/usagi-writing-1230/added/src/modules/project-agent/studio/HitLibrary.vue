<template>
  <section class="hit-library uw-stack" aria-label="爆款素材库">
    <header class="uw-blockhead">
      <span class="hit-scope">8 个抖音大号 · 点赞 ≥ 60,000</span>
      <small v-if="loaded" class="uw-small uw-right" role="status">{{ account||query?`${matching.length} / `:'' }}{{ rows.length }} 篇</small>
      <button class="uw-icon" :disabled="loading" aria-label="刷新爆款素材" title="刷新爆款素材" @click="load"><RefreshCw :class="{'uw-spin':loading}"/></button>
    </header>
    <div class="hit-search">
      <select v-model="account" aria-label="按账号筛选爆款"><option value="">全部账号</option><option v-for="name in accounts" :key="name" :value="name">{{ name }} · {{ rows.filter(r=>r.account===name).length }}</option></select>
      <input v-model.trim="query" type="search" placeholder="搜标题或口播" aria-label="搜索爆款素材"/>
    </div>
    <p v-if="loading" class="uw-small" role="status">正在核对转写与点赞数…</p>
    <p v-else-if="error" class="uw-error" role="alert">{{ error }} <button class="uw-plain" @click="load">重试</button></p>
    <p v-else-if="!matching.length" class="uw-small">没有符合条件的作品。</p>
    <div v-else class="hit-list" :key="account+query">
      <article v-for="item in matching" :key="item.sourceId" :class="{selected:has(item)}">
        <div class="uw-row uw-wrap">
          <button class="hit-play" :title="'播放 '+item.title" :aria-label="'播放 '+item.title" @click="emit('play',item)"><Play fill="currentColor" :size="13"/></button>
          <span class="hit-author">{{ item.account }}</span>
          <span class="hit-count"><Heart :size="13"/> {{ item.stats.likes.toLocaleString('zh-CN') }}</span>
          <button type="button" class="uw-plain uw-right" :disabled="busy||has(item)" @click="emit('add',item)"><Check v-if="has(item)"/><Plus v-else/>{{ has(item)?'已加入':'引用' }}</button>
        </div>
        <details>
          <summary><span>{{ item.title }}</span><ChevronDown :size="14"/></summary>
          <div class="hit-body"><small>口播转写 · {{ item.text.length }} 字</small><p>{{ item.text }}</p></div>
        </details>
      </article>
    </div>
  </section>
</template>
<script setup>
import { computed,onBeforeUnmount,ref,watch } from 'vue'
import { Check,ChevronDown,Heart,Play,Plus,RefreshCw } from 'lucide-vue-next'
import { assistantRequest } from './service'
import { serviceError } from './authoring.mjs'
const props=defineProps({active:Boolean,busy:Boolean,valid:Function,has:Function})
const emit=defineEmits(['play','add'])
const loading=ref(false),error=ref(''),loaded=ref(false),accounts=ref([]),rows=ref([]),account=ref(''),query=ref('')
const matching=computed(()=>rows.value.filter(r=>(!account.value||account.value===r.account)&&`${r.title} ${r.account} ${r.text}`.toLowerCase().includes(query.value.toLowerCase())))
let controller
async function load(){
  if(!props.valid()||loading.value)return
  loading.value=true;error.value='';controller=new AbortController()
  try{
    const response=await assistantRequest('catalog',{},controller.signal)
    if(!props.valid()||controller.signal.aborted)return
    if(response?.minimumLikes!==60000||!Array.isArray(response?.accounts)||new Set(response.accounts).size!==8||response.accounts.length!==8||!Array.isArray(response?.items))throw new Error('暂时无法核对爆款标准，请稍后刷新。')
    accounts.value=response.accounts
    rows.value=response.items.filter(r=>accounts.value.includes(r.account)&&r.platform==='douyin'&&r.kind==='爆款转写'&&Number.isSafeInteger(r.stats?.likes)&&r.stats.likes>=60000&&r.text?.trim()&&r.text.trim()!==r.title?.trim()).sort((a,b)=>b.stats.likes-a.stats.likes)
    loaded.value=true
  }catch(e){if(!controller.signal.aborted)error.value=serviceError(e,'爆款素材暂时无法读取。')}
  finally{loading.value=false}
}
watch(()=>props.active,on=>{if(on&&!loaded.value)load()},{immediate:true})
onBeforeUnmount(()=>controller?.abort())
</script>
<style scoped>
.hit-library.uw-stack{gap:10px}
.hit-library .uw-blockhead{flex-wrap:wrap;gap:7px}
.hit-library .uw-blockhead .uw-small{font-variant-numeric:tabular-nums}
.hit-scope,.hit-count,.hit-play{display:inline-flex;align-items:center;gap:5px}
.hit-scope{color:var(--uw-accent);font-size:12px;font-weight:560}
.hit-search{display:grid;grid-template-columns:minmax(112px,.85fr) minmax(120px,1.2fr);gap:7px}
.hit-library :is(input,select){min-width:0}
.hit-list{max-height:clamp(245px,calc(100dvh - 345px),950px);overflow:auto;border:1px solid var(--uw-line);border-radius:13px;background:var(--uw-bg);scrollbar-width:thin;overscroll-behavior:contain}
.hit-list article{padding:10px 12px}
.hit-list article+article{border-top:1px solid var(--uw-line)}
.hit-list article:has(details[open]){background:var(--uw-soft)}
.hit-list details{font-size:13px;color:var(--uw-ink);line-height:1.65;margin-top:6px}
.hit-list summary{cursor:pointer;overflow-wrap:anywhere;list-style:none;display:flex;gap:8px;align-items:flex-start}
.hit-list summary:hover{color:var(--uw-accent)}
.hit-list summary span{min-width:0;flex:1}
.hit-list summary svg{margin-top:4px;flex:none;color:var(--uw-dim)}
.hit-list details[open] summary svg{transform:rotate(180deg)}
.hit-list article.selected{box-shadow:inset 3px 0 var(--uw-green);background:color-mix(in srgb,var(--uw-bg),var(--uw-green) 5%)}
.hit-body{padding:11px 12px 12px;background:var(--uw-bg);border:1px solid var(--uw-line);border-radius:10px;margin-top:9px}
.hit-body small{font-size:12px;color:var(--uw-dim)}
.hit-list details:not([open]) summary span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.hit-list p{font-size:13px;line-height:1.8;overflow-wrap:anywhere;white-space:pre-wrap;color:var(--text-dim);margin:9px 0 0}
.hit-author{font-weight:620;font-size:12px}
.hit-count{font-size:12px;color:var(--uw-accent);font-variant-numeric:tabular-nums}
.hit-play{border:0;background:var(--uw-tint);color:var(--uw-accent);border-radius:9px;width:28px;height:28px;justify-content:center;cursor:pointer}
.hit-play:hover{background:var(--uw-accent);color:var(--uw-bg)}
</style>
