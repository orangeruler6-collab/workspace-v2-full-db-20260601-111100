<template>
  <article class="uw-chat-start chat-welcome">
    <img v-if="!broken" class="welcome-landscape" :src="art" alt="" @error="broken=true" />
    <UsagiSticker v-else pose="hello" :size="108" />
    <div class="welcome-copy">
      <h1><span v-if="name" :title="name">{{ name }}</span>{{ name ? '，' : '' }}今天想聊点什么？</h1>
      <p>问我工作台里的事，也可以发来一份文件一起看。</p>
    </div>
    <section class="uw-chat-cards welcome-actions" aria-label="常用任务">
      <div class="welcome-prompts">
        <button type="button" v-for="item in shortcuts" :key="item.label" :data-kind="item.id"
          :disabled="running" @click="emit('choose',item.id)">
          <span class="welcome-symbol"><component :is="item.icon" :size="20"/></span>
          <span><strong>{{ item.label }}</strong><small>{{ item.detail }}</small></span>
          <ChevronRight :size="15"/>
        </button>
      </div>
      <div class="welcome-work" aria-label="创作工具">
        <button v-for="mode in workModes" :key="mode.id" type="button" :disabled="!ready" @click="emit('work',mode.id)">
          <component :is="workIcons[mode.id]" :size="16"/>{{ mode.title }}
        </button>
        <button type="button" :disabled="running" @click="emit('choose','image_generation')"><ImagePlus :size="16"/>AI 生图</button>
      </div>
    </section>
  </article>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { CalendarDays, ChartNoAxesCombined, ChevronRight, FilePenLine, FileSearch, ImagePlus, ListTree, MessagesSquare, NotebookPen } from 'lucide-vue-next'
import UsagiSticker from '../../../components/UsagiSticker.vue'
import spring from '../../../assets/workspace/spring-assistant.webp'
import orchard from '../../../assets/workspace/assistant-orchard.webp'
import meadow from '../../../assets/workspace/assistant-meadow.webp'
import stars from '../../../assets/workspace/assistant-violet.webp'
import { workModes } from './model.mjs'

const props = defineProps({ user: Object, theme: String, ready: Boolean, running: Boolean })
const emit = defineEmits(['choose','work'])
const name = computed(() => String(props.user?.display_name || props.user?.username || '').trim())
const art = computed(() => ({ apple: spring, usagi: orchard, violet: stars })[props.theme] || meadow)
const broken = ref(false)
watch(art, () => { broken.value = false })
const workIcons = { copy: FilePenLine, plan: ListTree, comment: MessagesSquare }
const shortcuts = [
  { id: 'data_query', label: '查账号数据', detail: '对比发文、涨粉和互动', icon: ChartNoAxesCombined },
  { id: 'schedule', label: '查我的排期', detail: '看本周任务和截止时间', icon: CalendarDays },
  { id: 'weekly_report', label: '写周报', detail: '按小组和时间整理进展', icon: NotebookPen },
  { id: 'attachment', label: '解读文件', detail: '从表格和文档里提取重点', icon: FileSearch }
]
</script>
