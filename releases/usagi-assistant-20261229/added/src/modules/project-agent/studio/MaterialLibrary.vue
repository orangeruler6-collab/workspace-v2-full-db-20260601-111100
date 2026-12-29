<template>
  <section class="uw-materials uw-stack">
    <div class="uw-blockhead">
      <h3>项目素材</h3>
      <span class="uw-small">已引用 {{ enabled.length }} 份 · {{ included }} 字</span>
    </div>
    <p v-if="included<available" class="uw-notice">当前按列表顺序引用前 {{ included }} 字，每份至多 1 万字。可取消不需要的材料。</p>
    <div class="uw-row uw-wrap">
      <button class="uw-btn" :disabled="busy||!!loading" @click="fileInput.click()"><Paperclip/>导入文件</button>
      <button class="uw-btn" :disabled="busy" @click="editor=!editor;showLibrary=false"><PencilLine/>粘贴文字</button>
      <button class="uw-btn" :disabled="busy||!!loading" @click="browse"><LibraryBig/>站内素材</button>
      <input ref="fileInput" type="file" hidden accept=".txt,.md,.csv,.docx,.doc,.xlsx,.xls,.pdf" @change="importFile"/>
    </div>
    <div v-if="loading" class="uw-row uw-small" role="status"><LoaderCircle class="uw-spin"/>{{ loading }}</div>
    <p v-if="error" class="uw-error" role="alert">{{ error }}</p>
    <form v-if="editor" class="uw-inset uw-stack" @submit.prevent="addText">
      <input v-model="title" maxlength="100" placeholder="素材名称（可选）" aria-label="素材名称"/>
      <textarea v-model="text" rows="6" placeholder="粘贴产品事实、Brief、采访记录或视频口播…" aria-label="素材内容"></textarea>
      <div class="uw-row">
        <button type="button" class="uw-plain" @click="editor=false">取消</button>
        <button class="uw-btn is-primary uw-right" :disabled="busy||!text.trim()">加入项目</button>
      </div>
    </form>
    <section v-if="showLibrary" class="uw-inset uw-stack">
      <div class="uw-row"><input v-model="query" type="search" placeholder="搜索素材名称或正文" aria-label="搜索站内素材"/>
        <button class="uw-icon" aria-label="关闭站内素材" @click="showLibrary=false"><X/></button>
      </div>
      <div class="uw-material-results">
        <div v-for="item in matching" :key="item.sourceId" class="uw-row">
          <div class="uw-grow"><strong>{{ item.title }}</strong><span class="uw-small">{{ item.kind }} · {{ item.text.length }} 字</span></div>
          <button class="uw-plain uw-right" :disabled="busy||has(item)" @click="add(item)">{{ has(item)?'已引用':'引用' }}</button>
        </div>
        <p v-if="!matching.length&&!loading" class="uw-small">{{ query?'没找到匹配内容。':'暂时没有可引用的文案素材。' }}</p>
      </div>
    </section>
    <article v-for="(source,index) in p.sources" :key="source.id" class="uw-inset uw-stack">
      <div class="uw-row">
        <input v-model="source.active" type="checkbox" :disabled="busy" :aria-label="`引用${source.title}`"/>
        <div class="uw-grow">
          <strong>{{ source.title }}</strong>
          <span class="uw-small">{{ source.kind }} · {{ source.text.length }} 字</span>
        </div>
        <button class="uw-icon" aria-label="移到最前" title="优先引用" :disabled="busy||index===0" @click="p.sources.unshift(...p.sources.splice(index,1))"><ArrowUpToLine/></button>
        <button class="uw-icon" aria-label="编辑这份素材" @click="opened=opened===source.id?'':source.id"><PencilLine/></button>
        <button class="uw-icon" aria-label="移除素材" :disabled="busy" @click="remove(source)"><Trash2/></button>
      </div>
      <template v-if="opened===source.id">
        <input v-model="source.title" :disabled="busy" aria-label="编辑素材标题"/>
        <textarea v-model="source.text" :disabled="busy" rows="8" aria-label="编辑素材内容"></textarea>
        <span class="uw-small">只修改此项目中的副本</span>
      </template>
      <p v-else class="uw-short">{{ source.text }}</p>
      <button v-if="p.kind==='comment'&&source.kind!=='仅标题'" class="uw-plain" :disabled="busy" @click="useAsScript(source)">用作视频文案 <ArrowUpRight/></button>
    </article>
    <div v-if="!p.sources.length&&!editor&&!showLibrary" class="uw-empty"><FolderOpen/><strong>把写作依据放在这里</strong>
      <p>支持 Word、PDF、表格和纯文本。只有勾选的材料会用于当前项目。</p>
    </div>
  </section>
</template>
<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { ArrowUpRight, ArrowUpToLine, FolderOpen, LibraryBig, LoaderCircle, Paperclip, PencilLine, Trash2, X } from 'lucide-vue-next'
import { parseWorkflowDocument } from '../../../api/tools'
import { loadCopySources } from '../../../api/styleWorkbench'
import { useConfirm } from '../../../composables/useConfirm'
import { clip, readTranscript, textOnly, uid } from './model.mjs'
import { relevantMaterials } from './skills.mjs'
import { serviceError } from './authoring.mjs'
const props=defineProps({p:{type:Object,required:true},busy:Boolean,readFile:Function,valid:Function})
const fileInput=ref(null),editor=ref(false),title=ref(''),text=ref(''),opened=ref('')
const loading=ref(''),error=ref(''),showLibrary=ref(false),library=ref([]),query=ref('')
const enabled=computed(()=>props.p.sources.filter(s=>s.active))
const included=computed(()=>relevantMaterials(props.p).reduce((n,s)=>n+s.text.length,0))
const available=computed(()=>enabled.value.reduce((n,s)=>n+s.text.trim().length,0))
const matching=computed(()=>library.value.filter(row=>[row.title,row.text].join(' ').toLowerCase().includes(query.value.trim().toLowerCase())).slice(0,40))
const confirm=useConfirm()
const has=item=>props.p.sources.some(s=>s.sourceId===item.sourceId)
let controller,disposed=false
function add(item){
  if(disposed||!props.valid()||!item.text.trim()||props.busy)return false
  error.value=''
  props.p.sources.unshift({...item,id:uid(),active:true})
  return true
}
function addText(){
  if(add({title:title.value.trim()||clip(text.value,25),text:text.value.trim(),kind:'文字'})){
    title.value='';text.value='';editor.value=false
  }
}
async function useAsScript(source){
  const p=props.p
  if(p.videoText&&!await confirm({title:'使用这份素材？',message:'将替换当前视频文案，并清空链接。',confirmText:'替换'}))return
  if(disposed||props.busy||!props.valid())return
  p.videoUrl='';p.videoFrom='';p.videoText=source.text;p.videoTitle=source.title;p.tab='brief'
}
async function remove(item){
  const ok=await confirm({title:'从项目移除这份素材？',message:`「${item.title}」在此项目中的修改也会移除。站内原文件将保留。`,confirmText:'移除'})
  if(ok&&!disposed&&!props.busy)props.p.sources=props.p.sources.filter(s=>s.id!==item.id)
}
async function importFile(event){
  const file=event.target.files?.[0];event.target.value=''
  if(!file)return
  loading.value='正在提取文档内容';error.value=''
  controller=new AbortController()
  try{
    if(file.size>20*1024*1024)throw new Error('文件超过 20 MB，请拆分后导入。')
    let value
    if(/\.(md|txt|csv)$/i.test(file.name))value=await file.text()
    else{
      const base64=await props.readFile(file)
      if(disposed||!props.valid())return
      const res=await parseWorkflowDocument({filename:file.name,size:file.size,mime:file.type,file_data:base64},controller.signal)
      value=res?.text
    }
    if(!value?.trim())throw new Error('这份文件没能提取到文字，可以直接粘贴。')
    if(value.length>250000)throw new Error('这份文档过长，请分段导入需要的内容。')
    if(!add({title:clip(file.name,150),text:value.trim(),kind:'文档'}))error.value='请等当前生成结束后重新导入。'
  }catch(e){error.value=serviceError(e,'文件读取失败，可以改用粘贴文字。')}
  finally{loading.value=''}
}
async function browse(){
  showLibrary.value=!showLibrary.value;editor.value=false
  if(!showLibrary.value||library.value.length)return
  loading.value='正在读取可用素材';error.value=''
  try{
    const response=await loadCopySources()
    if(disposed||!props.valid())return
    library.value=(response?.sources||[]).map(row=>{
      const transcript=readTranscript(row),name=textOnly(row.title,160)
      return {sourceId:row.id||uid(),title:name||'文案素材',text:transcript||name,kind:transcript?'站内文案':'仅标题'}
    }).filter(item=>item.text)
  }catch(e){error.value=serviceError(e,'站内素材暂时不可用。')}
  finally{loading.value=''}
}
onBeforeUnmount(()=>{disposed=true;controller?.abort()})
</script>
<style scoped>
.uw-materials .uw-grow{min-width:0;flex:1;display:grid;gap:3px;font-size:13px}
.uw-grow>strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.uw-material-results{overflow:auto;max-height:255px}
.uw-material-results>.uw-row{padding:9px 1px;border-bottom:1px solid var(--uw-line)}
.uw-short{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere;margin:0;line-height:1.65;font-size:12px;color:var(--uw-dim)}
</style>
