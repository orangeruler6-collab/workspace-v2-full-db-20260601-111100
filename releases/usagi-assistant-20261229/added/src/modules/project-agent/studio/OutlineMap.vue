<template>
  <Teleport to="body" :disabled="!expanded">
  <div :class="{'uw-root uw-map-layer':expanded}">
  <div class="uw-map-wrap uw-ui" :class="{expanded}" @keydown.esc="expanded=false">
    <div class="uw-map-head uw-row uw-wrap">
      <strong>{{ p.kind==='copy'?'思维导图':'方案脑图' }}</strong>
      <span class="uw-small">{{ p.sections.length }} 节</span>
      <div class="uw-row uw-right" v-if="p.sections.length">
        <button class="uw-icon" title="缩小" aria-label="缩小脑图" :disabled="zoom<=.75" @click="zoom-=.25"><Minus/></button>
        <button class="uw-plain" title="适应宽度" @click="zoom=1">{{ Math.round(zoom*100) }}%</button>
        <button class="uw-icon" title="放大" aria-label="放大脑图" :disabled="zoom>=2.5" @click="zoom+=.25"><Plus/></button>
        <button class="uw-icon" :title="collapsed.length?'展开全部':'折叠全部'" :aria-label="collapsed.length?'展开全部':'折叠全部'" @click="toggleAll">
          <UnfoldVertical v-if="collapsed.length"/><FoldVertical v-else/>
        </button>
        <button class="uw-icon" :title="expanded?'退出全屏':'全屏查看'" :aria-label="expanded?'退出全屏':'全屏查看'" @click="toggleExpanded"><Minimize2 v-if="expanded"/><Maximize2 v-else/></button>
      </div>
    </div>
    <div class="uw-map-area">
      <div class="uw-map-canvas" v-if="p.sections.length">
        <svg ref="svg" xmlns="http://www.w3.org/2000/svg" :viewBox="`0 0 ${map.width} ${map.height}`"
          :style="{width:`${zoom*100}%`}" role="group" aria-label="点击章节编辑，点击加减号折叠或展开" font-family="Microsoft YaHei, PingFang SC, sans-serif">
          <rect v-if="exporting" width="100%" height="100%" fill="#fffcf7"/>
          <g v-for="node of map.branches" :key="node.id">
            <path :d="`M 145 ${map.height/2} C 182 ${map.height/2},157 ${node.middle},201 ${node.middle}`" :stroke="node.color[1]" fill="none" stroke-width="2"/>
            <g v-for="(point,i) of node.leaves" :key="i">
              <path :d="`M 354 ${node.middle} C 389 ${node.middle},366 ${point.mid},398 ${point.mid}`" :stroke="node.color[1]" fill="none" stroke-width="1.4"/>
              <g role="button" tabindex="0" :aria-label="p.sections[node.index].points[i]" @click="focus(node.id)" @keydown.enter="focus(node.id)">
                <rect x="395" :y="point.y" :height="point.h" width="208" rx="7" :fill="node.color[0]"/>
                <text v-for="(line,k) in point.lines" :key="k" x="404" :y="point.y+16+k*16" font-size="11.6" :fill="node.color[2]">{{ line }}</text>
              </g>
            </g>
            <g role="button" tabindex="0" :aria-label="`编辑第${node.index+1}节`" @click="focus(node.id)" @keydown.enter="focus(node.id)">
              <rect x="195" :y="node.middle-node.titleHeight/2" width="163" :height="node.titleHeight" rx="11" :fill="node.color[0]"
                :stroke="node.color[1]" :stroke-width="!exporting&&p.focus===node.id?2.7:1.1"/>
              <text v-for="(line,k) of node.title" :key="k" x="276" text-anchor="middle" :y="node.middle-node.titleHeight/2+26+k*19" font-size="13.6" font-weight="700" :fill="node.color[2]">{{ line }}</text>
            </g>
            <g v-if="node.count&&!exporting" role="button" tabindex="0" :aria-label="`${node.folded?'展开':'折叠'}第${node.index+1}节`" @click="toggle(node.id)" @keydown.enter="toggle(node.id)">
              <circle cx="358" :cy="node.middle" r="10" :fill="node.color[1]"/>
              <text x="358" :y="node.middle+4" fill="#fff" font-size="14" font-weight="700" text-anchor="middle">{{ node.folded?'+':'−' }}</text>
            </g>
          </g>
          <rect x="8" :y="map.height/2-map.rootH/2" width="139" :height="map.rootH" rx="16" fill="#394659"/>
          <text v-for="(line,k) of map.root" :key="k" x="77" text-anchor="middle" :y="map.height/2-map.rootH/2+29+k*20" fill="#fff" font-size="15" font-weight="700">{{ line }}</text>
        </svg>
      </div>
      <div v-else class="uw-empty"><Network/><strong>先搭出第一版结构</strong><p>可以让助手整理思路，也可以自己加节点。</p>
        <button class="uw-btn" :disabled="busy" @click="emit('run','outline')"><Sparkles/>帮我搭大纲</button>
      </div>
      <section class="uw-map-edit uw-stack">
        <div class="uw-row uw-wrap">
          <button class="uw-plain" :disabled="busy||p.sections.length>=16" @click="add"><Plus/>添加节点</button>
          <button v-if="p.sections.length" class="uw-plain uw-right" @click="emit('download','outline')"><Download/>大纲</button>
          <button v-if="p.sections.length" class="uw-plain" @click="saveSvg"><Download/>导图 SVG</button>
        </div>
        <template v-if="active">
          <div class="uw-row">
            <select v-model="p.focus" aria-label="编辑章节">
              <option v-for="(section,i) of p.sections" :key="section.id" :value="section.id">{{ i+1 }}. {{ section.title }}</option>
            </select>
            <button class="uw-icon" :disabled="busy||!index" aria-label="上移章节" @click="move(-1)"><ArrowUp/></button>
            <button class="uw-icon" :disabled="busy||index===p.sections.length-1" aria-label="下移章节" @click="move(1)"><ArrowDown/></button>
            <button class="uw-icon" :disabled="busy" aria-label="删除章节" @click="remove"><Trash2/></button>
          </div>
          <input ref="titleInput" v-model="active.title" :disabled="busy" maxlength="100" placeholder="章节标题" aria-label="章节标题" @input="onEdit"/>
          <textarea :key="active.id" :value="active.points.join('\n')" :disabled="busy" rows="4" maxlength="3360" placeholder="一行一个要点" aria-label="章节要点" @change="setPoints" @input="inputPoints"></textarea>
          <div class="uw-row uw-wrap">
            <button class="uw-plain" :disabled="busy" @click="emit('run','outline')"><RefreshCw/>调整结构</button>
            <button class="uw-btn is-primary uw-right" :disabled="busy" @click="expanded=false;emit('confirm')">{{ p.kind==='plan'?'确认大纲，逐章细化':'确认框架，写成稿' }} <ArrowRight/></button>
          </div>
        </template>
      </section>
    </div>
  </div>
  </div>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { ArrowDown, ArrowRight, ArrowUp, Download, FoldVertical, Maximize2, Minimize2, Minus, Network, Plus, RefreshCw, Sparkles, Trash2, UnfoldVertical } from 'lucide-vue-next'
import { useConfirm } from '../../../composables/useConfirm'
import { addVersion, cleanName, parseSections, projectName, saveFile } from './model.mjs'
import { diagramLayout } from './diagram.mjs'
const props=defineProps({p:{type:Object,required:true},busy:Boolean})
const emit=defineEmits(['run','confirm','download'])
const confirm=useConfirm()
const collapsed=ref([]),zoom=ref(1),expanded=ref(false),svg=ref(null),exporting=ref(false),titleInput=ref(null)
const active=computed(()=>props.p.sections.find(s=>s.id===props.p.focus)||props.p.sections[0])
const index=computed(()=>props.p.sections.indexOf(active.value))
const map=computed(()=>diagramLayout(props.p.topic||projectName(props.p),props.p.sections,exporting.value?[]:collapsed.value,exporting.value))
function toggle(id){collapsed.value=collapsed.value.includes(id)?collapsed.value.filter(k=>k!==id):[...collapsed.value,id]}
function toggleAll(){collapsed.value=collapsed.value.length?[]:props.p.sections.map(s=>s.id)}
function closeExpanded(event){if(event.key==='Escape')expanded.value=false}
function toggleExpanded(){expanded.value=!expanded.value;zoom.value=1}
watch(expanded,v=>v?window.addEventListener('keydown',closeExpanded):window.removeEventListener('keydown',closeExpanded))
onBeforeUnmount(()=>window.removeEventListener('keydown',closeExpanded))
function onEdit(){props.p.locked=false;if(active.value)active.value.confirmed=false}
function inputPoints(event){
  onEdit()
  active.value.points=event.target.value.split('\n')
}
function setPoints(event){
  active.value.points=event.target.value.split('\n').map(v=>v.trim()).filter(Boolean)
}
function focus(id){props.p.focus=id;nextTick(()=>titleInput.value?.focus({preventScroll:expanded.value}))}
function add(){
  const p=props.p
  addVersion(p,'新增节点前')
  const row=parseSections([{title:'新节点'}])[0]
  p.sections.push(row);p.locked=false;focus(row.id)
  nextTick(()=>titleInput.value?.select())
}
function move(delta){
  const p=props.p
  addVersion(p,'调整顺序前')
  const from=index.value
  p.sections.splice(from+delta,0,...p.sections.splice(from,1));p.locked=false
}
async function remove(){
  const p=props.p,row=active.value
  const ok=await confirm({title:'删除这一节？',message:`将删除「${row.title}」及其要点和正文，可在版本中恢复。`,type:'danger',confirmText:'删除'})
  if(!ok||props.busy||row!==active.value)return
  addVersion(p,'删除节点前')
  const at=index.value
  p.sections.splice(at,1);p.focus=(p.sections[at]||p.sections.at(-1))?.id||'';p.locked=false
}
async function saveSvg(){
  exporting.value=true
  try{
    await nextTick()
    const image=svg.value.cloneNode(true)
    image.removeAttribute('style')
    image.setAttribute('width',map.value.width*2)
    image.setAttribute('height',map.value.height*2)
    image.querySelectorAll('[tabindex]').forEach(el=>{el.removeAttribute('tabindex');el.removeAttribute('role')})
    saveFile(`${cleanName(projectName(props.p))}-导图.svg`,new XMLSerializer().serializeToString(image),'image/svg+xml;charset=utf-8')
  }finally{exporting.value=false}
}
</script>
<style scoped>
.uw-map-wrap{display:flex;flex-direction:column;gap:12px}
.uw-map-wrap.expanded{position:fixed;inset:14px;background:var(--uw-bg);padding:20px;border:1px solid var(--uw-line);border-radius:18px;box-shadow:0 0 0 100vmax #16102570;z-index:11100;max-height:100dvh}
.uw-map-area{display:grid;grid-template-columns:minmax(0,1fr);gap:14px;min-height:0}
.expanded .uw-map-area{grid-template-columns:minmax(0,1fr) minmax(290px,26%);flex:1}
.expanded .uw-map-edit{align-self:start;padding:10px;max-height:100%;overflow:auto}
.uw-map-canvas{background-color:var(--uw-soft);background-image:radial-gradient(var(--uw-line) 1px,transparent 1.4px);background-size:16px 16px;border-radius:15px;overflow:auto;min-height:125px;max-height:38dvh;border:1px solid var(--uw-line);overscroll-behavior:contain}
.expanded .uw-map-canvas{max-height:none}
.expanded .uw-map-canvas:has(>svg){display:flex;flex-direction:column}
.expanded .uw-map-canvas svg{margin-block:auto}
.uw-map-canvas svg{display:block;min-width:400px;max-width:none}
.uw-map-canvas g[role="button"]{cursor:pointer}
.uw-map-canvas g[role="button"]:hover>rect{stroke:#7962d8;stroke-width:2}
.uw-map-edit{border-top:1px solid var(--uw-line);padding-top:10px}
</style>
