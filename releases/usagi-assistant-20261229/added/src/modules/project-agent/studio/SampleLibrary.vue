<template>
  <section ref="root" class="uw-samples">
    <div class="uw-blockhead">
      <h3>抖音样片</h3>
      <span v-if="research" class="uw-small">{{ research.rows.length }} 条 · {{ research.origin }}</span>
      <button v-if="research" class="uw-plain uw-right" :aria-expanded="showManual" @click="toggleManual"><Link2/>{{ showManual?'收起链接':'添加链接' }}</button>
    </div>
    <form class="uw-row" @submit.prevent="emit('run','search',{keyword:p.keyword||p.topic})">
      <input v-model="p.keyword" :disabled="busy" :placeholder="p.topic||'输入可公开搜索的关键词'" maxlength="58" aria-label="搜索样片关键词"/>
      <button class="uw-btn is-primary" :disabled="busy"><Search/>{{ research?'重新搜索':'搜抖音' }}</button>
    </form>
    <form v-show="!research||showManual" class="uw-row" @submit.prevent="emit('run','manual',{url:p.manualUrl})">
      <input ref="manual" v-model="p.manualUrl" :disabled="busy" placeholder="也可以粘贴抖音链接或分享口令" aria-label="手动添加抖音链接"/>
      <button class="uw-btn" :disabled="busy||!p.manualUrl.trim()"><Link2/>拆解链接</button>
    </form>
    <div v-if="research" class="uw-result-summary">
      <div v-if="research.queries.length>1" class="uw-row uw-wrap">
        <span class="uw-small">搜索过</span>
        <button v-for="s of research.queries" :key="s" :disabled="busy" class="uw-tag" @click="p.keyword=s">{{ s }}</button>
      </div>
      <span v-if="research.failed.length" class="uw-small">部分关键词未返回结果 · {{ research.failed.join('、') }}</span>
      <div class="uw-row uw-wrap">
        <button v-if="research.recommended" class="uw-plain uw-locate" @click="locate(research.recommended)"><LocateFixed/>定位推荐 · 第 {{ recommendedIndex+1 }} 条</button>
        <span v-else class="uw-small">点紫色标题播放原片</span>
        <button class="uw-plain uw-right" :disabled="busy" @click="emit('run','recommend')"><Sparkles/>比较样片</button>
      </div>
    </div>
    <div v-if="research" class="uw-sample-list">
      <article v-for="{row,i} of ordered" :key="research.id+row.id" class="uw-sample" :data-sample="row.id" :class="{featured:research.recommended===row.id,adopted:p.picked===row.id}">
        <div class="uw-row">
          <span class="uw-index">{{ String(i+1).padStart(2,'0') }}</span>
          <strong v-if="row.author" class="uw-author">@{{ row.author }}</strong>
          <span v-if="p.picked===row.id" class="uw-label">已选用</span>
          <span v-else-if="research.recommended===row.id" class="uw-label recommended"><Sparkles/> 建议参考</span>
          <button v-if="row.title.length>26" class="uw-plain uw-right" :aria-expanded="openTitle===row.id" @click="openTitle=openTitle===row.id?'':row.id">{{ openTitle===row.id?'收起':'完整标题' }}</button>
          <a class="uw-icon" :class="{'uw-right':row.title.length<=26}" :href="row.url" target="_blank" rel="noreferrer" aria-label="在抖音打开原片" title="在抖音打开原片"><ExternalLink/></a>
        </div>
        <button class="uw-play-pill" :title="row.title" :aria-label="`播放第${i+1}条 ${row.title}`" @click="emit('play',row)"><Play fill="currentColor"/><span>{{ row.title }}</span></button>
        <div v-if="openTitle===row.id" class="uw-full-title">{{ row.title }}</div>
        <div v-if="referenceStats(row).length" class="uw-stats">
          <span v-for="stat of referenceStats(row)" :key="stat.key">{{ stat.name }} {{ stat.value }}</span>
        </div>
        <div v-if="row.why||row.idea" class="uw-advice">
          <p v-if="row.why"><b>标题线索</b>{{ row.why }}</p>
          <p v-if="row.idea"><b>可以试试</b>{{ row.idea }}</p>
        </div>
        <p v-if="row.transcriptError" class="uw-error">{{ row.transcriptError }}</p>
        <div class="uw-row uw-wrap">
          <button v-if="row.transcript" class="uw-plain" @click="toggle(row)"><ScrollText/>{{ row.transcriptOrigin||'口播文案' }} · {{ row.transcript.length }} 字</button>
          <button v-else class="uw-plain" @click="toggle(row)"><PencilLine/>补充口播</button>
          <button v-if="!row.transcript&&!row.manual" class="uw-plain" :disabled="busy" @click="run('headline',row)">只看标题</button>
          <button class="uw-btn uw-right" :class="{'is-primary':research.recommended===row.id}" :disabled="busy" @click="run('choose',row)">
            {{ row.analysis?'重新拆解':row.transcriptError?'重试转写':'参考这条' }} <ArrowUpRight/>
          </button>
        </div>
        <div v-if="editId===row.id" class="uw-stack">
          <textarea v-model="speech" rows="6" maxlength="28000" placeholder="粘贴口播原文，助手会按你提供的内容拆解" aria-label="样片口播"></textarea>
          <div class="uw-row"><button class="uw-plain" @click="editId=''">收起</button>
            <button class="uw-btn uw-right" :disabled="busy||!speech.trim()" @click="saveTranscript(row)">保存并拆解</button>
          </div>
        </div>
      </article>
    </div>
    <div v-else class="uw-empty">
      <Clapperboard/><strong>先看看同题作品的切入点</strong>
      <p>搜到作品后，可以对比标题和发布文案。选中一条，再提取口播，把适合你的结构放进思维导图。</p>
    </div>
    <button class="uw-plain" :disabled="busy" @click="emit('run','skip')">跳过样片，先搭框架 <ArrowRight/></button>
  </section>
</template>
<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { ArrowRight, ArrowUpRight, Clapperboard, ExternalLink, Link2, LocateFixed, PencilLine, Play, ScrollText, Search, Sparkles } from 'lucide-vue-next'
import { referenceStats } from '../../tools/references.mjs'
const props=defineProps({p:{type:Object,required:true},busy:Boolean})
const emit=defineEmits(['run','play'])
const research=computed(()=>props.p.research),editId=ref(''),speech=ref('')
const showManual=ref(Boolean(props.p.manualUrl)),manual=ref(null),root=ref(null),openTitle=ref('')
const recommendedIndex=computed(()=>research.value?.rows.findIndex(r=>r.id===research.value.recommended)??-1)
const ordered=computed(()=>{
  const rows=(research.value?.rows||[]).map((row,i)=>({row,i}))
  if(recommendedIndex.value>0)rows.unshift(...rows.splice(recommendedIndex.value,1))
  return rows
})
watch(()=>research.value?.id,()=>{editId.value='';speech.value='';openTitle.value='';showManual.value=Boolean(props.p.manualUrl)})
async function toggleManual(){showManual.value=!showManual.value;await nextTick();if(showManual.value)manual.value?.focus()}
async function locate(id){
  await nextTick()
  const scroll=root.value?.closest('.uw-side-body')
  const match=Array.from(root.value?.querySelectorAll('[data-sample]')||[]).find(el=>el.dataset.sample===id)
  if(scroll&&match){
    scroll.scrollTop+=match.getBoundingClientRect().top-scroll.getBoundingClientRect().top-14
    match.querySelector('.uw-play-pill')?.focus({preventScroll:true})
  }
}
defineExpose({locate})
function toggle(row){editId.value=editId.value===row.id?'':row.id;speech.value=row.transcript||''}
function run(action,row){
  const i=research.value.rows.indexOf(row)
  emit('run',action,{rowId:row.id,researchId:research.value.id,label:action==='headline'?`先看第 ${i+1} 条的标题`:`参考第 ${i+1} 条，帮我拆解口播`})
}
function saveTranscript(row){
  row.transcript=speech.value.trim();row.transcriptOrigin='手动校对';row.transcriptError='';row.analysis=null;editId.value=''
  run('choose',row)
}
</script>
<style scoped>
.uw-samples,.uw-result-summary,.uw-sample-list,.uw-sample{display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
.uw-result-summary{gap:6px}
.uw-full-title{font-size:13px;line-height:1.65;overflow-wrap:anywhere;user-select:text}
.uw-sample .uw-author{flex-shrink:1}
.uw-sample .uw-label,.uw-sample button.uw-plain,.uw-sample .uw-icon{flex-shrink:0}
.uw-result-summary .uw-locate{color:color-mix(in srgb,#8969eb 55%,var(--uw-ink))}
.uw-sample{padding:13px 14px;border:1px solid var(--uw-line);border-radius:15px;background:var(--uw-bg);gap:8px}
.uw-sample.featured{background:color-mix(in srgb,#9672d9 6%,var(--uw-bg));border-color:color-mix(in srgb,#9672d9 35%,var(--uw-line))}
.uw-sample.adopted{border-color:var(--uw-green)}
.uw-index{font:700 12px ui-monospace,monospace;color:var(--uw-dim)}
.uw-author{font-size:13px;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.uw-stats{display:flex;flex-wrap:wrap;gap:12px;font-size:11px;color:var(--uw-dim)}
.uw-advice{font-size:12px;line-height:1.7;display:grid;gap:3px;overflow-wrap:anywhere}
.uw-advice b{margin-right:8px;color:var(--uw-ink)}
.uw-advice p{margin:0}
</style>
