<template>
  <article class="chat-welcome studio-landing">
    <header class="day-painting" :style="{'--day-art':'url('+art+')'}">
      <div class="day-copy">
        <div class="day-meta"><CalendarDays :size="15"/>{{ day }}<span/>{{ weekday }}</div>
        <h1>{{ greeting }}<span v-if="name">，{{name}}</span></h1>
        <p>今天，想从哪个想法开始？</p>
        <button type="button" @click="emit('choose','schedule')" :disabled="running">我的排期 <ArrowUpRight :size="15"/></button>
      </div>
    </header>
    <section class="day-block" aria-label="开始创作">
      <div class="day-line"><h2>开始创作</h2>
        <button type="button" @click="emit('choose','attachment')" :disabled="running"><Paperclip :size="15"/>导入文件</button>
      </div>
      <div class="work-launch">
        <button v-for="(m,i) in modes" :key="m.id" type="button" :data-kind="m.id" :disabled="!ready||running" @click="emit('work',m.id)">
          <i><component :is="icons[m.id]" :size="20" :stroke-width="1.8"/></i>
          <span><strong>{{m.title}}</strong><small>{{captions[i]}}</small></span>
          <ChevronRight :size="15"/>
        </button>
      </div>
    </section>
    <section class="day-block" v-if="recent.length">
      <div class="day-line"><h2>继续上次的工作</h2><button v-if="recent.length>2" type="button" :aria-expanded="all" @click="all=!all">{{all?'收起':'查看全部'}} <ChevronDown :size="15"/></button></div>
      <div class="day-mobile-list">
        <button v-for="entry in recent.slice(0,all?8:2)" :key="entry.key" type="button" :disabled="running" @click="emit('resume',entry)">
          <component :is="icons[entry.kind]||MessagesSquare" :size="17"/>
          <span>{{entry.label}}</span><small>{{entry.subtitle}}</small><time>{{age(entry.at)}}</time><ArrowUpRight :size="15"/>
        </button>
      </div>
    </section>
    <section v-else class="day-block day-quick">
      <div class="day-line"><h2>常用工具</h2></div>
      <div>
        <button v-for="item in quick" :key="item.id" type="button" @click="emit('choose',item.id)" :disabled="running"><component :is="item.icon" :size="16"/>{{item.label}}</button>
      </div>
    </section>
  </article>
</template>
<script setup>
import {ref,computed,onBeforeUnmount,onMounted} from 'vue'
import {CalendarDays,FilePenLine,ListTree,MessagesSquare,Clapperboard,ArrowUpRight,ChevronRight,ChevronDown,Paperclip,ChartNoAxesCombined,NotebookPen,ImagePlus,FileSearch} from 'lucide-vue-next'
import {artForTheme} from '../../../components/workdayIllustrations'
import {workModes,projectName} from './model.mjs'
import {chatTitle} from './chatRecords.mjs'
const props=defineProps({user:Object,theme:String,ready:Boolean,running:Boolean,projects:Array,drafts:Array})
const emit=defineEmits(['choose','work','resume'])
const all=ref(false)
const now=ref(new Date())
let timer
onMounted(()=>{timer=setInterval(()=>now.value=new Date(),60000)})
onBeforeUnmount(()=>clearInterval(timer))
const name=computed(()=>String(props.user?.display_name||props.user?.username||'').trim())
const day=computed(()=>now.value.toLocaleDateString('zh-CN',{month:'long',day:'numeric'}))
const weekday=computed(()=>now.value.toLocaleDateString('zh-CN',{weekday:'long'}))
const hour=computed(()=>now.value.getHours())
const greeting=computed(()=>hour.value<5?'夜深了':hour.value<11?'早上好':hour.value<14?'中午好':hour.value<18?'下午好':'晚上好')
const art=computed(()=>artForTheme(props.theme)[hour.value<5?'midnight':hour.value<11?'day':hour.value<14?'lunch':hour.value<17?'teatime':hour.value<19?'golden':hour.value<23?'night':'midnight'])
const icons={copy:FilePenLine,plan:ListTree,comment:MessagesSquare,postprod:Clapperboard}
const modes=workModes
const captions=['从参考到成稿','梳理执行思路','按视频生成','从素材到成片']
const quick=[{id:'data_query',label:'查账号数据',icon:ChartNoAxesCombined},{id:'weekly_report',label:'写周报',icon:NotebookPen},{id:'image_generation',label:'生成图片',icon:ImagePlus},{id:'attachment',label:'解读文件',icon:FileSearch}]
const recent=computed(()=>{
  const work=(props.ready?props.projects||[]:[]).filter(p=>p.name||p.topic||p.draft||p.text||p.thread?.length||p.sources?.length).map(p=>({
    key:'work-'+p.id,kind:p.kind,item:p,label:projectName(p),subtitle:modes.find(m=>m.id===p.kind)?.title,at:Number(p.updated)||0
  }))
  const chats=(props.drafts||[]).filter(d=>d.title||d.input).map(item=>{
    const stamp=Number(item.updated_at||item.created_at)||0
    return {key:'chat-'+item.id,item,kind:'chat',label:chatTitle(item),subtitle:'对话',at:stamp<1e12?stamp*1000:stamp}
  })
  return [...work,...chats].sort((a,b)=>b.at-a.at).slice(0,8)
})
function age(t){
  if(!t)return ''
  const d=new Date(t),diff=Math.max(0,Math.floor((now.value-t)/60000))
  if(diff<1)return '刚刚'
  if(diff<60)return diff+' 分钟前'
  return now.value.toDateString()===d.toDateString()?Math.floor(diff/60)+' 小时前':d.getMonth()+1+' 月 '+d.getDate()+' 日'
}
</script>
