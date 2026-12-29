<template>
  <div class="uw-stack ref-pane">
    <div class="ref-segment" role="group" aria-label="写作方式">
      <button v-for="m in modes" :key="m.id" :disabled="busy" :aria-pressed="p.referenceMode===m.id" @click="p.referenceMode=m.id"><component :is="m.icon" :size="16"/>{{ m.label }}</button>
    </div>
    <label class="uw-field">
      <span>{{ commercial?'客户 Brief':'参考链接' }}<small>{{ count?`已识别 ${count} 条`:'选填' }}</small></span>
      <textarea v-model="p.referenceText" :rows="commercial?4:6" :disabled="busy" maxlength="10000" :aria-label="commercial?'客户 Brief':'参考链接'" :placeholder="commercial?'贴飞书或企微文档链接，也可以粘贴客户需求…':'粘贴一条或多条抖音、B 站链接，分享口令也可以。开始后会逐条拆分。'"/>
    </label>
    <div v-if="commercial" class="ref-docs">
      <button type="button" class="ref-drop" :class="{over}" :disabled="busy" @click="emit('pick')" @dragover.prevent="over=true" @dragleave="over=false" @drop.prevent.stop="over=false;emit('files',$event.dataTransfer.files)">
        <FileUp :size="23"/><strong>拖入文件，或点击上传</strong><small>PDF、Word、Excel · 每份最多 20 MB</small>
      </button>
      <button type="button" class="uw-plain" @click="emit('authorize')"><ScanQrCode/>扫码授权飞书或企微文档 <ChevronRight/></button>
    </div>
    <div v-if="p.sources.length" class="ref-sources">
      <div class="uw-blockhead"><strong>项目参考 · {{ active.length }}</strong><button class="uw-plain" @click="p.libraryView='project';p.tab='library'">管理资料<ChevronRight/></button></div>
      <div v-for="item in active.slice(-6)" :key="item.id" class="uw-row">
        <button v-if="playable(item)" class="uw-icon" :aria-label="'播放 '+item.title" @click="emit('play',item)"><Play/></button><FileText v-else :size="15"/>
        <span :title="item.title">{{ item.title }}</span><small>{{ item.text.length }} 字</small>
        <button class="uw-icon" :disabled="busy" :title="item.pending?'撤下这份参考':'取消引用'" :aria-label="'取消引用 '+item.title" @click="item.active=false"><X/></button>
      </div>
    </div>
    <details class="ref-style" :open="!!p.styleId&&!styleCard&&!stylesLoading">
      <summary><SlidersHorizontal :size="15"/>写作偏好 <span>{{ styleCard?.name||'通用风格' }} · {{ p.words||500 }} 字</span><ChevronDown :size="14"/></summary>
      <div class="uw-stack"><slot/></div>
    </details>
    <button type="button" class="uw-btn is-primary ref-start" :disabled="busy||!(p.referenceText.trim()||p.text.trim()||active.length)" @click="emit('run','start',{message:p.text.trim()})">开始梳理 <ArrowRight/></button>
    <p class="uw-small ref-help">也可以直接在对话里发需求、链接或文件。</p>
  </div>
</template>
<script setup>
import { computed,ref } from 'vue'
import { ArrowRight,BriefcaseBusiness,ChevronDown,ChevronRight,FileText,FileUp,PenLine,Play,ScanQrCode,SlidersHorizontal,X } from 'lucide-vue-next'
import { splitReferences } from './references.mjs'
import { videoLink } from './model.mjs'
const props=defineProps({p:Object,styleCard:Object,stylesLoading:Boolean,busy:Boolean})
const emit=defineEmits(['pick','files','run','authorize','play'])
const modes=[{id:'daily',label:'日常写作',icon:PenLine},{id:'brief',label:'商单写作',icon:BriefcaseBusiness}]
const over=ref(false),commercial=computed(()=>props.p.referenceMode==='brief')
const count=computed(()=>splitReferences(props.p.referenceText).items.length)
const active=computed(()=>props.p.sources.filter(s=>s.active))
const playable=item=>item.url&&videoLink(item.url,item.platform)
</script>
<style scoped>
.ref-pane.uw-stack{gap:16px;min-width:0}
.ref-segment{display:flex;gap:3px;background:var(--uw-soft);padding:4px;border:1px solid var(--uw-line);border-radius:13px}
.ref-segment button,.ref-drop{display:flex;align-items:center;justify-content:center;gap:7px;font:inherit;color:var(--uw-dim);border:0;background:none;cursor:pointer}
.ref-segment button{flex:1;height:34px;border-radius:9px;font-weight:560}
.ref-segment button[aria-pressed=true]{background:var(--uw-bg);color:var(--uw-accent);box-shadow:0 1px 4px #30241513;font-weight:680}
.ref-docs{display:grid;gap:9px}
.ref-drop{background:color-mix(in srgb,var(--uw-tint) 35%,var(--uw-bg));border:1px dashed color-mix(in srgb,var(--uw-accent) 35%,var(--uw-line));border-radius:13px;width:100%;padding:20px 10px;flex-direction:column}
.ref-drop *{pointer-events:none}.ref-drop strong{color:var(--uw-ink);font-weight:590}
.ref-drop svg,.ref-style summary>svg,.ref-sources .uw-row>svg{color:var(--uw-accent)}
.ref-drop:hover,.ref-drop.over{background:var(--uw-tint);border-color:var(--uw-accent)}
.ref-style{border-block:1px solid var(--uw-line);padding:13px 0}
.ref-style summary{display:flex;align-items:center;gap:8px;font-weight:600;cursor:pointer}
.ref-style summary span{margin-left:auto;font-weight:400;font-size:12px;color:var(--uw-dim);max-width:55%;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
.ref-style[open] summary svg:last-child{transform:rotate(180deg)}
.ref-style>.uw-stack{margin-top:15px}
.ref-pane .ref-start{width:100%;height:40px;justify-content:center}
.ref-pane p.ref-help{margin:-7px 0 0;text-align:center;font-size:12px}
.ref-sources{display:grid;gap:5px;min-width:0;grid-template-columns:minmax(0,1fr)}
.ref-sources .uw-row span{flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.ref-sources small{color:var(--uw-dim)}
</style>
