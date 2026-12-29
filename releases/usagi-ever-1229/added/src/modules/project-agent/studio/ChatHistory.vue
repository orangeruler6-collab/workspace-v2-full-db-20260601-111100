<template>
  <section class="draft-panel chat-history" aria-label="历史对话">
    <header class="history-label">
      <strong>历史对话</strong><small v-if="drafts.length">{{ drafts.length }}</small>
      <button type="button" class="rail-icon" :disabled="loading" title="刷新对话" aria-label="刷新对话" @click="emit('refresh')"><RefreshCw :size="14"/></button>
    </header>
    <label class="rail-query">
      <Search :size="15"/><input v-model="search" class="history-search" type="search" aria-label="搜索历史对话" placeholder="搜索历史对话" />
    </label>
    <button v-if="pending.has('')" class="resume-question" type="button" :disabled="busy" @click="emit('resume')">
      <PencilLine :size="14"/>继续未发送的提问
    </button>
    <div v-if="error" class="history-failed" role="status">{{ error }} <button type="button" @click="emit('refresh')">重试</button></div>
    <div v-if="groups.length" class="draft-list" :aria-busy="loading">
      <section v-for="group in groups" :key="group.label" class="history-group">
        <h3>{{ group.label }}</h3>
        <div v-for="item in group.items" :key="item.draft.id" class="draft-row" :class="{active:current?.id===item.draft.id}">
          <form v-if="editing===item.draft.id" class="history-edit" @submit.prevent="rename(item.draft)">
            <input ref="editor" type="text" aria-label="会话名称" placeholder="会话名称" v-model="title" maxlength="100" @keydown.esc.prevent="editing=null" />
            <button type="submit" class="rail-icon" :disabled="!title.trim() || busy" aria-label="保存名称"><Check/></button>
            <button type="button" class="rail-icon" aria-label="取消重命名" @click="editing=null"><X/></button>
          </form>
          <template v-else>
            <button type="button" class="draft-open" :disabled="busy" :title="item.title" :aria-current="current?.id===item.draft.id?'page':undefined" @click="emit('open',item.draft)">
              <Pin v-if="item.marked" :size="14"/><MessageSquare v-else :size="14"/>
              <span>{{ item.title }}</span>
            </button>
            <small class="history-stamp" :class="{unsent:pending.has(item.draft.id)}">{{ pending.has(item.draft.id) ? '草稿' : item.time }}</small>
            <DeskMenu label="对话选项" panel-class="history-actions" class="history-more" :aria-label="'管理对话 '+item.title" :chevron="false" :disabled="busy">
              <template #trigger><Ellipsis :size="16"/></template>
              <template #default="{close}">
                <button type="button" @click="close();togglePin(item.draft.id)"><PinOff v-if="item.marked"/><Pin v-else/>{{ item.marked ? '取消置顶' : '置顶对话' }}</button>
                <button type="button" @click="close();startEdit(item)"><PencilLine/>重命名</button>
                <button type="button" class="remove-conversation" @click="close();emit('remove',item.draft)"><Trash2/>删除会话</button>
              </template>
            </DeskMenu>
          </template>
        </div>
      </section>
    </div>
    <div v-else-if="!error" class="history-empty">
      <MessageSquareText :size="21"/>
      <span>{{ loading ? '正在读取对话…' : search.trim() ? '没有匹配的对话' : '还没有历史对话' }}</span>
      <button v-if="search.trim()" type="button" @click="search=''">清空搜索</button>
    </div>
  </section>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { Check, Ellipsis, MessageSquare, MessageSquareText, PencilLine, Pin, PinOff, RefreshCw, Search, Trash2, X } from 'lucide-vue-next'
import DeskMenu from '../../../components/DeskMenu.vue'
import { groupHistory } from './chatRecords.mjs'
const props = defineProps({ drafts: Array, pending: Map, current: Object, busy: Boolean, owner: String, loading: Boolean, error: String })
const emit = defineEmits(['open','rename','remove','refresh','resume'])
const search = defineModel('search', { type: String, default: '' })
const pinned = ref(new Set())
const pinKey = computed(() => `usagi:assistant:pinned:v1:${props.owner}`)
const editing = ref(null), title = ref(''), editor = ref([])
const groups = computed(() => groupHistory(props.drafts, pinned.value, search.value))
watch(pinKey, key => {
  editing.value = null
  try { pinned.value = new Set(JSON.parse(localStorage.getItem(key) || '[]').map(String)) }
  catch { pinned.value = new Set() }
}, { immediate:true })
function togglePin(id) {
  const key = String(id)
  if (pinned.value.has(key)) pinned.value.delete(key)
  else pinned.value.add(key)
  try { localStorage.setItem(pinKey.value, JSON.stringify([...pinned.value])) } catch { /* available for this session */ }
}
function startEdit(item) {
  editing.value = item.draft.id
  title.value = item.title
  nextTick(() => { editor.value[0]?.focus(); editor.value[0]?.select() })
}
function rename(draft) {
  if (props.busy || !title.value.trim()) return
  emit('rename',draft,title.value.trim())
  editing.value = null
}
</script>
