<template>
  <WorkdayBanner :key="owner" :owner="owner" :now="now" :name="name" :important="lists.priority.length" :pending="lists.pending.length"
    :due="due" @focus="focusSection" />
  <slot />
  <div class="agenda-grid">
    <section ref="priority" tabindex="-1" class="day-card priority" aria-label="重要事项">
      <header>
        <h2><Flag :size="18" />重要事项<span>{{ lists.priority.length }}</span></h2>
        <button class="compact-add" type="button" aria-label="新增重要事项" @click="create(true)"><Plus :size="16" />新增</button>
      </header>
      <div class="day-list">
        <div v-for="row in lists.priority" :key="row.key" class="day-line important-row">
          <button class="row-copy" type="button" :title="row.title" @click="inspect(row)">
            <strong>{{ row.title }}</strong>
            <small>
              <span>{{ row.local ? '个人' : row.group_name }}</span>
              <span v-if="!row.local && row.assignee">{{ row.assignee }}</span>
              <span v-if="dueDate(row)" :class="{ overdue: dueDate(row) < now }">{{ dueText(row, now) }}</span>
            </small>
          </button>
          <button v-if="row.local" type="button" class="icon-control priority-toggle marked" :aria-label="'取消重要标记 ' + row.title"
            title="移至普通待办" @click="star(row)"><Star :size="16" fill="currentColor" /></button>
          <button v-else class="icon-control" type="button" :aria-label="'查看 ' + row.title" @click="inspect(row)"><ChevronRight :size="16" /></button>
        </div>
        <div v-if="!lists.priority.length" class="agenda-empty">
          <Flag :size="25" /><span>{{ syncing ? '正在同步重要事项' : '暂无重要事项' }}</span>
          <button type="button" @click="create(true)">添加一件优先处理的事</button>
        </div>
      </div>
      <footer>
        <button v-if="canSchedule && manager" type="button" class="open-schedule" @click="emit('department')">部门待办<ArrowUpRight :size="14" /></button>
        <span v-else>星标待办会出现在这里</span>
        <button v-if="canSchedule" type="button" :disabled="syncing" class="sync" aria-label="刷新待办" @click="refresh">
          <RefreshCw :size="13" />{{ syncFailed ? '同步失败，重试' : '刷新' }}
        </button>
      </footer>
    </section>
    <section ref="todo" tabindex="-1" class="day-card todo" aria-label="我的待办">
      <header>
        <h2><ListChecks :size="19" />我的待办<span>{{ lists.pending.length }}</span></h2>
        <button type="button" class="switch-done" :aria-pressed="done" @click="done = !done">
          {{ done ? '回到待办' : '已完成 ' + lists.completed.length }}
        </button>
      </header>
      <div class="day-list">
        <div v-for="row in (done ? lists.completed : lists.pending)" :key="row.key" class="day-line todo-row" :class="{ finished: row.status === 'done' }">
          <button type="button" class="todo-mark" :aria-label="(row.status === 'done' ? '重新打开 ' : '完成 ') + row.title" :disabled="busy.has(row.key)"
            role="checkbox" :aria-checked="row.status === 'done'" @click="toggle(row)">
            <Check v-if="row.status === 'done'" :size="13" :stroke-width="3" />
          </button>
          <button type="button" class="row-copy" :title="row.title" @click="inspect(row)">
            <strong>{{ row.title }}</strong>
            <small v-if="dueDate(row) || !row.local">
              <span v-if="!row.local">{{ row.group_name }}</span>
              <span v-if="dueDate(row)" :class="{ overdue: !done && dueDate(row) < now }">{{ dueText(row, now) }}</span>
            </small>
          </button>
          <button v-if="row.local && !done" type="button" class="icon-control priority-toggle" :aria-label="(row.important ? '取消重要标记 ' : '标为重要 ') + row.title"
            :aria-pressed="row.important" :class="{ marked: row.important }" @click="star(row)">
            <Star :size="15" :fill="row.important ? 'currentColor' : 'none'" />
          </button>
          <Star v-else-if="row.important && !done" class="marked" :size="14" fill="currentColor" aria-label="重要" />
          <button v-else-if="row.local && done" type="button" class="icon-control" :aria-label="'删除 ' + row.title" @click="remove(row)"><Trash2 :size="15" /></button>
        </div>
        <div v-if="!(done ? lists.completed : lists.pending).length" class="agenda-empty">
          <CircleCheckBig :size="25" />{{ done ? '还没有已完成的待办' : syncing ? '正在同步待办' : '暂无未完成的待办' }}
        </div>
      </div>
      <form class="todo-form" @submit.prevent="quickAdd">
        <Plus :size="16" /><input v-model="quick" ref="quickInput" maxlength="140" autocomplete="off" aria-label="添加个人待办" placeholder="添加个人待办，按回车保存" />
        <button type="submit" aria-label="保存个人待办" :disabled="!quick.trim()"><CornerDownLeft :size="15" /></button>
      </form>
    </section>
    <section class="day-card memo" aria-label="备忘录">
      <header>
        <h2><NotebookPen :size="18" />备忘录</h2>
        <UsagiSticker v-if="appearance === 'studio'" class="note-sticker" pose="shine" :size="47" />
        <button type="button" title="展开备忘录" aria-label="展开备忘录" class="icon-control" @click="memoDialog.showModal()"><Expand :size="16" /></button>
      </header>
      <textarea v-model="memo" aria-label="备忘录内容" placeholder="随手记下灵感、链接、会议要点…" spellcheck="false" maxlength="12000" />
      <footer><span>{{ memo.length }} / 12000</span><span role="status"><CheckCheck v-if="!storageError" :size="14" />{{ saveLabel }}</span></footer>
    </section>
  </div>
  <p v-if="storageError || actionError" class="agenda-warning" role="alert">{{ actionError || '浏览器无法保存，离开页面前请复制个人待办和备忘录。' }}</p>
  <dialog ref="memoDialog" class="agenda-dialog memo-dialog" aria-label="编辑备忘录" @click.self="memoDialog.close()">
    <div>
      <header><h2><NotebookPen :size="19" />备忘录</h2><button aria-label="收起备忘录" @click="memoDialog.close()"><X :size="18" /></button></header>
      <textarea v-model="memo" autofocus aria-label="编辑完整备忘录" maxlength="12000" placeholder="记录想法…" />
      <footer><span>{{ memo.length }} / 12000</span><span>{{ saveLabel }}</span></footer>
    </div>
  </dialog>
  <dialog ref="editDialog" class="agenda-dialog" aria-labelledby="day-editor-title" @click.self="editDialog.close()">
    <form v-if="draft" @submit.prevent="saveDraft">
      <header>
        <h2 id="day-editor-title">{{ !draft.local ? '部门待办详情' : (draft.id ? '编辑' : '新增') + (draft.important ? '重要事项' : '个人待办') }}</h2>
        <button type="button" aria-label="关闭待办详情" @click="editDialog.close()"><X :size="19" /></button>
      </header>
      <template v-if="draft.local">
        <label>事项<input ref="titleInput" v-model="draft.title" maxlength="140" placeholder="需要做什么？" required /></label>
        <label>截止时间<input type="datetime-local" v-model="draft.due_at" /></label>
        <label class="priority-check"><input v-model="draft.important" type="checkbox" />标为重要事项</label>
        <small>个人记录仅保存在当前浏览器，按账号分别保存。</small>
        <footer>
          <button v-if="draft.id" type="button" class="delete-item" @click="remove(draft)">删除</button>
          <button type="button" @click="editDialog.close()">取消</button>
          <button type="submit" class="save-item" :disabled="!draft.title.trim()">保存</button>
        </footer>
      </template>
      <template v-else>
        <h3>{{ draft.title }}</h3>
        <p v-if="draft.detail">{{ draft.detail }}</p>
        <p>{{ [draft.group_name, draft.assignee, dueText(draft, now)].filter(Boolean).join(' · ') }}</p>
        <footer>
          <button type="button" @click="editDialog.close()">关闭</button>
          <button v-if="manager" class="save-item" type="button" @click="editDialog.close(); emit('department')">进入部门待办</button>
        </footer>
      </template>
    </form>
  </dialog>
</template>

<script setup>
import { computed, inject, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { ArrowUpRight, Check, CheckCheck, ChevronRight, CircleCheckBig, CornerDownLeft, Expand, Flag, ListChecks, NotebookPen, Plus, RefreshCw, Star, Trash2, X } from 'lucide-vue-next'
import WorkdayBanner from '../../components/WorkdayBanner.vue'
import UsagiSticker from '../../components/UsagiSticker.vue'
import { loadScheduleTodos, updateScheduleTodoStatus } from '../../api/schedule'
import { useConfirm } from '../../composables/useConfirm'
import { agendaOwner, canManageDepartment, dateKey, dueDate, dueText, homeLists, localItems } from './agenda.mjs'

const props = defineProps({ user: Object, now: Date, canSchedule: Boolean })
const emit = defineEmits(['department'])
const appearance = inject('workspaceAppearance', null)
const ask = useConfirm()
const name = computed(() => props.user?.display_name || props.user?.real_name || props.user?.username || '同事')
const owner = computed(() => agendaOwner(props.user))
const manager = computed(() => canManageDepartment(props.user))
const priority = ref(null), todo = ref(null), quickInput = ref(null), titleInput = ref(null)
const memoDialog = ref(null), editDialog = ref(null), draft = ref(null)
const busy = ref(new Set()), syncing = ref(false), syncFailed = ref(false), storageError = ref(false)
const memo = ref(''), quick = ref(''), personal = ref([]), shared = ref([]), done = ref(false), actionError = ref('')
const lists = computed(() => homeLists(personal.value, shared.value, props.user))
const due = computed(() => lists.value.active.filter(row => {
  const date = dueDate(row)
  return date && dateKey(date) === dateKey(props.now)
}).length)
const saveLabel = computed(() => storageError.value ? '本机保存失败' : memo.value ? '已保存到本机' : '仅当前浏览器')
const memoKey = computed(() => 'usagi:home:memo:v1:' + owner.value)
const tasksKey = computed(() => 'usagi:home:todos:v1:' + owner.value)
let active = false, token = 0, restoring = false
function restore() {
  restoring = true
  storageError.value = false
  try {
    if (!owner.value) return
    memo.value = localStorage.getItem(memoKey.value) || ''
    personal.value = localItems(JSON.parse(localStorage.getItem(tasksKey.value) || '[]'))
  } catch { storageError.value = true }
  restoring = false
}
function write(key, value) {
  if (restoring || !owner.value) return
  try { localStorage.setItem(key, value) } catch { storageError.value = true }
}
watch(memo, value => write(memoKey.value, value), { flush: 'sync' })
watch(personal, tasks => write(tasksKey.value, JSON.stringify(localItems(tasks))), { deep: true, flush: 'sync' })
function onStorage(event) {
  if (event.key === memoKey.value || event.key === tasksKey.value) restore()
}
async function refresh() {
  const seq = ++token
  if (!props.canSchedule || !active) { shared.value = []; syncing.value = false; syncFailed.value = false; return }
  syncing.value = true
  syncFailed.value = false
  try {
    const data = await loadScheduleTodos()
    if (seq === token) shared.value = Array.isArray(data.todos) ? data.todos : []
  } catch {
    if (seq === token) { syncFailed.value = true; shared.value = [] }
  } finally { if (seq === token) syncing.value = false }
}
function focusSection(which) {
  const el = which === 'priority' ? priority.value : todo.value
  el?.scrollIntoView({ block: 'nearest' })
  el?.focus({ preventScroll: true })
}
async function inspect(row) {
  draft.value = { ...row }
  await nextTick()
  editDialog.value?.showModal()
  titleInput.value?.focus()
}
function create(important) {
  inspect({ local: true, title: '', important, due_at: '', status: 'open' })
}
function add(row) {
  const id = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2,9)
  personal.value = [{ ...row, id, title: row.title.trim(), created_at: Math.floor(Date.now()/1000) }, ...personal.value]
  done.value = false
}
function quickAdd() {
  if (!quick.value.trim()) return
  add({ title: quick.value, important: false, status: 'open' })
  quick.value = ''
  quickInput.value?.focus()
}
function saveDraft() {
  const row = draft.value
  if (!row?.local || !row.title.trim()) return
  if (!row.id) add(row)
  else personal.value = personal.value.map(item => item.id === row.id ? { ...item, title: row.title.trim(), due_at: row.due_at, important: row.important } : item)
  editDialog.value.close()
}
async function remove(row) {
  const id = owner.value
  if (!row.local) return
  editDialog.value?.close()
  const ok = await ask({ title: '删除这条个人待办？', message: row.title, confirmText: '删除', type: 'danger' })
  if (ok && id === owner.value) personal.value = personal.value.filter(item => item.id !== row.id)
}
function star(row) {
  if (!row.local) return
  personal.value = personal.value.map(item => item.id === row.id ? { ...item, important: !item.important } : item)
}
async function toggle(row) {
  const status = row.status === 'done' ? 'open' : 'done'
  if (row.local) {
    personal.value = personal.value.map(item => item.id === row.id ? { ...item, status } : item)
    return
  }
  if (busy.value.has(row.key) || !row.mine || !props.canSchedule) return
  const id = owner.value
  busy.value.add(row.key)
  actionError.value = ''
  try {
    if (!await ask({ title: status === 'done' ? '完成这条部门待办？' : '重新打开这条部门待办？',
      message: '操作会同步到排期看板。' + row.title, confirmText: '同步更新' })) return
    if (!active || id !== owner.value || !props.canSchedule) return
    await updateScheduleTodoStatus(row.id, status)
    if (id === owner.value && active) await refresh()
  } catch { if (id === owner.value) actionError.value = '部门待办更新失败，请刷新后再试。' }
  finally { busy.value.delete(row.key) }
}
watch([owner, () => props.canSchedule], () => {
  restoring = true
  shared.value = []
  personal.value = []
  memo.value = ''
  quick.value = ''
  done.value = false
  restoring = false
  if (active) { restore(); refresh() }
})
function deactivate() {
  active = false
  token++
  syncing.value = false
  editDialog.value?.close()
  memoDialog.value?.close()
  window.removeEventListener('storage', onStorage)
}
function activate() {
  if (active) return
  active = true
  if (!storageError.value) restore()
  refresh()
  window.addEventListener('storage', onStorage)
}
onMounted(activate)
onActivated(activate)
onDeactivated(deactivate)
onBeforeUnmount(deactivate)
</script>

<style scoped src="./today.css"></style>
