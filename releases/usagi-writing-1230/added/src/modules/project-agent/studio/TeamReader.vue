<template>
  <dialog ref="dialog" class="uw-dialog uw-ui studio-team" aria-label="团队作品" @cancel.prevent="close" @click.self="close">
    <div class="team-shell">
      <header class="uw-row">
        <span class="uw-spark"><UsersRound/></span><h2>团队作品</h2><span class="uw-label">管理员只读</span>
        <button class="uw-icon uw-right" :disabled="loading" title="刷新团队作品" aria-label="刷新团队作品" @click="load"><RefreshCw :class="{'uw-spin':loading}"/></button>
        <button class="uw-icon" aria-label="关闭团队作品" @click="close"><X/></button>
      </header>
      <div class="team-columns">
        <aside>
          <input type="search" v-model="query" placeholder="搜索成员或作品名" aria-label="搜索成员或作品"/>
          <select v-model="kind" aria-label="筛选作品类型"><option value="">全部类型</option><option v-for="(label,k) in kinds" :value="k" :key="k">{{ label }}</option></select>
          <div class="team-list">
            <button v-for="row in matching" :key="row.owner+'-'+row.kind+'-'+row.id" :aria-pressed="current===row" @click="read(row)">
              <strong>{{ row.title||'无标题' }}</strong>
              <small>{{ row.name }} · {{ kinds[row.kind] }} · {{ date(row.updated) }}</small>
            </button>
            <p v-if="!matching.length&&!loading">暂无匹配作品</p>
          </div>
        </aside>
        <main ref="preview">
          <p v-if="error" class="uw-error" role="alert">{{ error }}</p>
          <div v-else-if="loading" class="uw-empty" role="status"><LoaderCircle class="uw-spin"/>正在读取</div>
          <article v-else-if="item">
            <h2>{{ item.title }}</h2><p class="uw-small">{{ current.name }} · {{ kinds[item.kind] }} · {{ date(item.updated) }}</p>
            <p v-if="!item.draft&&!item.sections?.length&&!item.comments?.length&&!item.sources?.length&&!item.thread?.length" class="uw-empty">这份项目刚刚命名，还没有稿件或对话。</p>
            <section v-if="item.draft"><h3>稿件</h3><p>{{ item.draft }}</p></section>
            <section v-if="item.sections?.length"><h3>大纲与正文</h3>
              <div v-for="(row,i) of item.sections" :key="i"><strong>{{ i+1 }}. {{ row.title }}</strong><p>{{ row.content||row.points?.join('\n') }}</p></div>
            </section>
            <section v-if="item.comments?.length"><h3>评论</h3><p v-for="(c,i) in item.comments" :key="i">{{ i+1 }}. {{ c }}</p></section>
            <section v-if="item.sources?.length"><h3>引用资料</h3><p>{{ item.sources.join('、') }}</p></section>
            <section v-if="item.thread?.length"><h3>对话记录</h3><p v-for="(m,i) in item.thread" :key="i"><b>{{ m.role==='user'?current.name:'乌萨奇' }}</b>{{ m.text }}</p></section>
          </article>
          <div v-else class="uw-empty"><BookOpenText/><strong>选择一份作品预览</strong><span>这里可以阅读已同步的项目和已保存的对话。</span></div>
        </main>
      </div>
    </div>
  </dialog>
</template>
<script setup>
import { computed,onBeforeUnmount,onDeactivated,ref } from 'vue'
import { BookOpenText,LoaderCircle,RefreshCw,UsersRound,X } from 'lucide-vue-next'
import { assistantRequest } from './service'
import { serviceError } from './authoring.mjs'
const props=defineProps({valid:Function})
const dialog=ref(null),preview=ref(null),rows=ref([]),current=ref(null),item=ref(null),loading=ref(false),query=ref(''),kind=ref(''),error=ref('')
const kinds={copy:'文案',plan:'方案',comment:'评论',chat:'对话'}
const matching=computed(()=>rows.value.filter(row=>(!kind.value||row.kind===kind.value)&&[row.name,row.title].join(' ').toLowerCase().includes(query.value.trim().toLowerCase())))
const date=at=>new Date(at).toLocaleDateString('zh-CN')
let controller
async function fetchTeam(body,apply){
  controller?.abort()
  controller=new AbortController()
  const signal=controller.signal
  error.value='';loading.value=true
  try{
    const data=await assistantRequest('team',body,signal)
    if(!signal.aborted&&props.valid())apply(data)
  }catch(err){if(!signal.aborted)error.value=serviceError(err)}
  finally{if(!signal.aborted)loading.value=false}
}
function read(row){
  current.value=row;item.value=null;preview.value.scrollTop=0
  fetchTeam({action:'read',id:row.id,owner:row.owner,kind:row.kind},data=>{item.value=data.item})
}
function load(){current.value=null;item.value=null;rows.value=[];fetchTeam({action:'list'},data=>{rows.value=data.items||[]})}
function open(){if(props.valid()){dialog.value.showModal();load()}}
function close(){controller?.abort();dialog.value?.close();rows.value=[];item.value=null;current.value=null;query.value='';kind.value=''}
onBeforeUnmount(close);onDeactivated(close)
defineExpose({open,close})
</script>
<style scoped>
.studio-team{width:min(970px,92vw);height:min(730px,87dvh)}
.team-shell{display:grid;grid-template-rows:auto minmax(0,1fr);height:100%}
.team-shell header{padding:15px 22px;border-bottom:1px solid var(--uw-line)}.team-shell h2{font-size:18px;margin:0}
.team-columns{display:grid;grid-template-columns:295px minmax(0,1fr);min-height:0}
.team-columns aside{min-height:0;display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto auto minmax(0,1fr);gap:11px;padding:16px;border-right:1px solid var(--uw-line);background:var(--uw-soft)}
.team-list,.team-columns main{min-width:0;min-height:0;overflow:auto;scrollbar-width:thin}
.team-list button{display:grid;grid-template-columns:minmax(0,1fr);gap:6px;text-align:left;font:inherit;font-size:13px;background:none;border:0;padding:12px;width:100%;color:var(--uw-ink);border-radius:11px;cursor:pointer}
.team-list button:is(:hover,[aria-pressed=true]){color:var(--uw-accent);background:var(--uw-bg)}
.team-list button>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.team-list small{color:var(--uw-dim)}
.team-columns main{padding:24px}.team-columns p{line-height:1.85;white-space:pre-wrap;overflow-wrap:anywhere}
.team-columns section{margin-top:22px;padding-top:15px;border-top:1px solid var(--uw-line);font-size:14px}
.team-columns h3{font-size:15px;margin:0 0 14px}.team-columns b{display:block;color:var(--uw-accent);font-size:12px}
</style>
