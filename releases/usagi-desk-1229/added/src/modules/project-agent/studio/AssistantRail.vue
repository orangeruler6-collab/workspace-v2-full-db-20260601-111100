<template>
  <aside class="assistant-rail" aria-label="助手侧栏" :class="{ slim: collapsed }" :style="{ '--rail-size': width + 'px' }">
    <header>
      <a href="/assistant" class="rail-brand" aria-label="乌萨奇助手" @click.prevent="$emit('chat')">
        <UsagiSticker pose="wave" :size="41" />
        <strong>乌萨奇助手</strong>
      </a>
      <button type="button" class="rail-icon" :title="collapsed ? '展开侧栏' : '收起侧栏'"
        :aria-label="collapsed ? '展开侧栏' : '收起侧栏'" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
        <PanelLeftOpen v-if="collapsed"/><PanelLeftClose v-else/>
      </button>
    </header>
    <div id="assistant-modes"></div>
    <nav v-if="mode === 'chat'" class="rail-tools" aria-label="对话工具">
      <button type="button" class="rail-primary" :disabled="running" aria-label="新对话" title="新对话" @click="$emit('newChat')">
        <SquarePen/><span>新对话</span>
      </button>
      <button type="button" :disabled="running" aria-label="查站内数据" title="查站内数据" @click="$emit('capability','data_query')">
        <ChartNoAxesCombined/><span>查站内数据</span>
      </button>
      <button type="button" :disabled="running" aria-label="写周报" title="写周报" @click="$emit('capability','weekly_report')">
        <CalendarDays/><span>写周报</span>
      </button>
    </nav>
    <nav v-else class="rail-tools" aria-label="工作项目">
      <button type="button" class="rail-primary" :disabled="busy" title="新建当前类型的项目" @click="$emit('create',state.mode)">
        <FolderPlus/><span>新建{{ currentMode?.short }}项目</span>
      </button>
    </nav>
    <div v-show="mode === 'chat' && !collapsed" id="assistant-history" class="rail-history"></div>
    <section v-if="mode === 'work' && !collapsed" class="rail-projects" aria-label="项目目录">
      <label class="rail-query">
        <Search :size="15"/><input type="search" v-model="search" placeholder="搜索项目" aria-label="搜索项目" />
      </label>
      <div class="rail-tree">
        <section v-for="group in groups" :key="group.id">
          <div class="rail-group">
            <button type="button" :aria-expanded="expanded(group.id)" @click="fold(group.id)">
              <ChevronDown :size="14"/><component :is="icons[group.id]" :size="16"/>
              <strong>{{ group.title }}</strong><small>{{ group.rows.length }}</small>
            </button>
            <button type="button" class="rail-icon" :disabled="busy" :title="'新建' + group.title"
              :aria-label="'新建' + group.title" @click="create(group.id)"><Plus/></button>
          </div>
          <div v-if="expanded(group.id)" class="rail-branches">
            <button v-for="project in group.rows" :key="project.id" type="button" :title="projectName(project)"
              :aria-current="group.id === state.mode && state.current[group.id] === project.id ? 'page' : undefined"
              :disabled="busy" @click="$emit('openProject', project)">
              <span>{{ projectName(project) }}</span>
            </button>
            <p v-if="!group.rows.length">没有匹配的项目</p>
          </div>
        </section>
      </div>
      <small class="rail-save"><HardDrive :size="14" />{{ saving ? '保存中…' : '项目保存在此浏览器' }}</small>
    </section>
    <footer>
      <button type="button" v-if="allowFinder" title="全部应用" class="rail-apps" @click="$emit('find')">
        <LayoutGrid/><span>全部应用</span><kbd>Ctrl K</kbd>
      </button>
      <a class="rail-home" href="/?module=home" target="_blank" rel="noopener" title="打开工作台">
        <House/><span>工作台首页</span><ArrowUpRight/>
      </a>
      <div class="rail-account">
        <span class="rail-avatar" :title="userName">{{ Array.from(userName)[0] }}</span>
        <span class="rail-name"><strong>{{ userName }}</strong><small>{{ user?.group_name || user?.title || '乌萨奇工作平台' }}</small></span>
        <button v-if="allowSignOut" type="button" class="rail-icon" title="退出登录" aria-label="退出登录" @click="$emit('signOut')">
          <LogOut/>
        </button>
      </div>
    </footer>
    <div v-if="!collapsed" class="rail-splitter" role="separator" aria-orientation="vertical"
      tabindex="0" aria-label="侧栏宽度" :aria-valuenow="width" :aria-valuemin="minWidth" :aria-valuemax="limit"
      title="拖动调整侧栏宽度，双击恢复默认"
      @pointerdown="start" @pointermove="move" @lostpointercapture="stop" @dblclick="resize(252)"
      @keydown.left.prevent="resize(width-12)" @keydown.right.prevent="resize(width+12)" @keydown.home.prevent="resize(252)"></div>
  </aside>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  ArrowUpRight, CalendarDays, ChartNoAxesCombined, ChevronDown, FilePenLine, FolderPlus, HardDrive,
  House, LayoutGrid, ListTree, LogOut, MessageCircleMore, PanelLeftClose, PanelLeftOpen, Plus, Search, SquarePen
} from 'lucide-vue-next'
import UsagiSticker from '../../../components/UsagiSticker.vue'
import { projectName, workModes } from './model.mjs'

const props = defineProps({
  mode: String, state: { type: Object, required: true }, user: Object,
  busy: Boolean, saving: Boolean, running: Boolean, allowFinder: Boolean, allowSignOut: Boolean
})
const emit = defineEmits(['chat','newChat','capability','find','signOut','openProject','create'])
const icons = { copy: FilePenLine, plan: ListTree, comment: MessageCircleMore }
const userName = computed(() => props.user?.display_name || props.user?.username || '我的账号')
const currentMode = computed(() => workModes.find(m => m.id === props.state.mode))
const search = ref('')
const folded = ref(new Set())
const groups = computed(() => {
  const term = search.value.trim().toLowerCase()
  return workModes.map(mode => ({
    ...mode,
    rows: props.state.projects.filter(p => p.kind === mode.id && (!term ||
      [projectName(p), p.topic, p.videoTitle].join(' ').toLowerCase().includes(term)))
      .sort((a,b) => b.updated - a.updated)
  }))
})
function create(kind) {
  search.value = ''
  folded.value.delete(kind)
  emit('create',kind)
}
function expanded(kind) { return Boolean(search.value.trim()) || !folded.value.has(kind) }
function fold(kind) {
  if (search.value.trim()) search.value = ''
  if (folded.value.has(kind)) folded.value.delete(kind)
  else folded.value.add(kind)
}
watch(() => props.state.mode, kind => { folded.value.delete(kind) })

const key = 'usagi:assistant:sidebar:v1:' + (props.user?.id || props.user?.username || '')
const collapsed = ref(false)
const minWidth = 205
const preferred = ref(252)
const limit = ref(360)
const width = computed(() => Math.min(preferred.value, limit.value))
let drag = null
try {
  const saved = JSON.parse(localStorage.getItem(key))
  if (Number.isFinite(saved?.width)) preferred.value = Math.max(minWidth,Math.min(saved.width,360))
  collapsed.value = saved?.collapsed === true
} catch { /* Keep the standard layout with restricted storage. */ }
function save() {
  try { localStorage.setItem(key, JSON.stringify({ collapsed: collapsed.value, width: preferred.value })) } catch {}
}
watch(collapsed, save)
function measure() { limit.value = Math.max(minWidth, Math.min(360, window.innerWidth - 860)) }
function resize(value) {
  preferred.value = Math.max(minWidth, Math.min(limit.value, Math.round(value)))
  if (!drag) save()
}
function start(event) {
  if (event.button !== 0 || !event.isPrimary) return
  drag = { x: event.clientX, width: width.value, id: event.pointerId }
  event.currentTarget.setPointerCapture(event.pointerId)
}
function move(event) {
  if (drag && drag.id === event.pointerId) resize(drag.width + event.clientX - drag.x)
}
function stop() { drag = null; save() }
measure()
onMounted(() => window.addEventListener('resize', measure))
onBeforeUnmount(() => window.removeEventListener('resize', measure))
</script>
