<template>
  <section class="agent-panel agent-trace-panel chat-inspector" aria-label="任务与数据来源" @keydown.esc="emit('close')">
    <header>
      <nav class="inspector-tabs" role="tablist" aria-label="本次对话详情">
        <button v-for="(item,index) in tabs" :key="item.id" type="button" role="tab" :aria-selected="tab===item.id" :tabindex="tab===item.id ? 0 : -1"
          @click="tab=item.id" @keydown.left.prevent="move(index-1,$event)" @keydown.right.prevent="move(index+1,$event)">
          <component :is="item.icon" :size="15"/>{{ item.label }}<small v-if="item.count">{{ item.count }}</small>
        </button>
      </nav>
      <button type="button" class="close-inspector" title="收起侧栏" aria-label="关闭任务与来源" @click="emit('close')"><PanelRightClose :size="17"/></button>
    </header>
    <div class="inspector-list" role="tabpanel" :aria-label="activeLabel" :key="tab">
      <template v-if="tab==='tasks'">
        <div v-if="running || steps.length || replies.length" class="activity-summary">
          <div><strong>{{ task }}</strong><span :data-status="state.tone">{{ state.label }}</span></div>
          <p v-if="running">{{ runningLabel }}</p>
          <p v-else-if="question">{{ question }}</p>
          <div v-if="steps.length" class="activity-summary-total"><span>工具调用</span><b>已完成 {{ done }} / {{ steps.length }}</b></div>
          <progress v-if="steps.length" :value="done" :max="steps.length" aria-label="工具完成数"></progress>
        </div>
        <article v-for="(tool,i) in steps" :key="i" class="task-record" :data-status="tool.tone">
          <span class="activity-mark"><component :is="indicators[tool.tone]" :size="16"/></span>
          <div><strong>{{ tool.label || '步骤 ' + (i+1) }}</strong>
            <p v-if="tool.detail || tool.summary">{{ tool.detail || tool.summary }}</p>
          </div>
          <small>{{ tool.state }}</small>
        </article>
        <button type="button" v-if="sources.length" class="activity-link" @click="tab='sources'"><Database :size="15"/>查看 {{ sources.length }} 条来源<ChevronRight :size="14"/></button>
      </template>
      <template v-else-if="tab==='sources'">
        <header v-if="sources.length" class="activity-section">{{ earlier ? '所选回复的来源' : '最近一轮的来源' }}</header>
        <article v-for="(source,i) in sources" :key="i" class="source-record">
          <div><small>{{ String(i+1).padStart(2,'0') }}</small><strong>{{ source.label }}</strong></div>
          <p v-if="source.summary">{{ source.summary }}</p>
          <button type="button" :disabled="running" @click="emit('cite',source)">引用到输入框 <CornerDownLeft :size="14"/></button>
        </article>
      </template>
      <template v-else>
        <header v-if="replies.length" class="activity-section">本次对话 · 最新回复在前</header>
        <article v-for="row in replies" :key="row.id" class="result-record">
          <button class="result-open" type="button" title="回到这条回复" @click="emit('jump',row.id)">
            <img v-if="row.images?.[0]?.url" :src="row.images[0].url" alt="" loading="lazy" />
            <span class="result-summary"><strong v-if="row.preview.title">{{ row.preview.title }}</strong>{{ row.preview.details }}</span>
          </button>
          <div class="result-tools">
            <button type="button" @click="emit('copy',row)"><Copy/>复制</button>
            <button type="button" @click="emit('word',row)"><Download/>Word</button>
            <button type="button" v-if="ready" @click="emit('work',row.content)"><ArrowUpRight/>带到工作</button>
          </div>
        </article>
      </template>
      <div v-if="empty" class="activity-empty">
        <UsagiSticker :pose="tab==='tasks'?'calm':tab==='sources'?'peek':'shine'" :size="78"/>
        <strong>{{ empty[0] }}</strong><p>{{ empty[1] }}</p>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, nextTick } from 'vue'
import { ArrowUpRight, Check, ChevronRight, CircleAlert, Clock3, Copy, CornerDownLeft, Database, Download, Files, ListChecks, Minus, PanelRightClose } from 'lucide-vue-next'
import UsagiSticker from '../../../components/UsagiSticker.vue'
import { resultSummary, toolState } from './chatRecords.mjs'
const props = defineProps({ tools:Array, sources:Array, messages:Array, task:String, running:Boolean, runningLabel:String, ready:Boolean, earlier:Boolean })
const tab = defineModel('tab', { type:String, default:'tasks' })
const emit = defineEmits(['close','cite','jump','copy','word','work'])
const indicators = {done:Check, failed:CircleAlert, quiet:Minus, busy:Clock3}
const latest = computed(() => props.messages.at(-1))
const replies = computed(() => props.messages.filter(row => row.role==='assistant' && row.content && !row.pending && !row.streaming && !row.failed && !row.stopped && !row.isSummary).reverse().map(row=>({...row,preview:resultSummary(row)})))
const question = computed(() => props.messages.findLast(row => row.role==='user')?.content)
const steps = computed(() => props.tools.map(tool => {
  const status = toolState(tool.status)
  return { ...tool, tone: status.tone, state:status.label }
}))
const done = computed(() => steps.value.filter(step => step.tone==='done').length)
const state = computed(() => {
  if (props.running) return toolState('running')
  if (latest.value?.stopped) return toolState('stopped')
  if (latest.value?.failed) return toolState('failed')
  if (steps.value.some(step => step.tone==='failed')) return {tone:'failed',label:'有步骤未完成'}
  if (steps.value.some(step => step.tone==='busy')) return {tone:'quiet',label:'未确认完成'}
  return toolState('done')
})
const tabs = computed(() => [
  {id:'tasks',label:'任务',icon:ListChecks,count:props.tools.length},
  {id:'sources',label:'来源',icon:Database,count:props.sources.length},
  {id:'results',label:'成果',icon:Files,count:replies.value.length}
])
const activeLabel = computed(() => tabs.value.find(item=>item.id===tab.value)?.label)
const empty = computed(() => {
  if (tab.value==='sources' && !props.sources.length) return ['暂时没有引用','用到站内数据或附件时，可以在这里查看出处。']
  if (tab.value==='results' && !replies.value.length) return ['还没有成果','回复完成后，可以在这里找到文字、图片和文件。']
  if (tab.value==='tasks' && !props.tools.length && !props.running && !replies.value.length) return ['还没有任务','查询数据、分析文件或生成图片时，可以在这里跟进进度。']
  return null
})
function move(index,event) {
  const nav = event.currentTarget.parentElement
  tab.value = tabs.value.at(index % tabs.value.length).id
  nextTick(()=>nav.querySelector('[aria-selected=true]')?.focus())
}
</script>
