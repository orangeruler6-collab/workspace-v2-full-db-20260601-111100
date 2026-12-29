<template>
  <Teleport to="body">
    <dialog ref="dialog" class="workspace-finder" aria-labelledby="finder-title"
      @click.self="dismiss" @close="emit('close')" @keydown="onKeydown">
      <div class="finder-box">
        <header>
          <strong id="finder-title">{{ editing ? '编辑常用入口' : '快速打开' }}</strong>
          <button type="button" aria-label="关闭" @click="dismiss"><X :size="18" /></button>
        </header>
        <label class="finder-field">
          <Search :size="18" />
          <input ref="input" v-model.trim="query" type="search" aria-label="搜索页面" placeholder="搜索页面，例如写稿、素材库" autocomplete="off"
            role="combobox" aria-controls="finder-results" :aria-expanded="true" :aria-activedescendant="options.length ? 'result-' + selected : undefined" />
        </label>
        <div v-if="editing" class="pin-tray" aria-label="已选入口">
          <button type="button" v-for="item in pinned" :key="item.id" :aria-label="'移除' + item.label" @click="pick(item)">
            {{ item.label }}<X :size="13" />
          </button>
          <span v-if="!pinned.length">按点击顺序添加，最多 6 个</span>
        </div>
        <div id="finder-results" ref="results" role="listbox" aria-label="可访问的页面" :aria-multiselectable="editing || undefined">
          <div v-if="!options.length" class="not-found">没有匹配的页面，换个关键词试试</div>
          <button v-for="(item, i) in options" :id="'result-' + i" :key="item.id" class="finder-item"
            type="button" role="option" tabindex="-1" :aria-selected="editing ? ids.includes(item.id) : selected === i"
            :class="{ current: selected === i }" :aria-disabled="atLimit(item)"
            @pointermove="selected = i" @click="pick(item)">
            <NavIcon :name="item.id" :size="18" />
            <span>{{ item.label }}</span>
            <small>{{ !editing && !query && recent.some(r => r.id === item.id) ? '最近访问' : item.section }}</small>
            <Check v-if="editing && ids.includes(item.id)" :size="17" />
            <Plus v-else-if="editing" :size="16" />
            <CornerDownLeft v-else-if="selected === i" :size="16" />
          </button>
        </div>
        <footer v-if="editing">
          <button type="button" @click="save([])">恢复默认</button>
          <span aria-live="polite">已选 {{ ids.length }} / 6</span>
          <button type="button" class="save-links" :disabled="!ids.length" @click="save(ids)">保存</button>
        </footer>
        <footer v-else><span>↑ ↓ 选择　 Enter 打开</span><span>Esc 关闭</span></footer>
      </div>
    </dialog>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { Check, CornerDownLeft, Plus, Search, X } from 'lucide-vue-next'
import NavIcon from './NavIcon.vue'

const props = defineProps({ entries: Array, shortcuts: Array, recent: Array, editing: Boolean })
const emit = defineEmits(['close', 'open', 'save'])
const dialog = ref(null), input = ref(null), results = ref(null)
const selected = ref(0), query = ref('')
const ids = ref(props.shortcuts.map(item => item.id))
const pinned = computed(() => ids.value.map(id => props.entries.find(e => e.id === id)).filter(Boolean))
const options = computed(() => {
  if (query.value) return props.entries.filter(item => query.value.toLowerCase().split(/\s+/).every(part => item.terms.includes(part)))
  if (props.editing) return props.entries
  return [...new Map([...props.recent, ...props.shortcuts, ...props.entries].map(item => [item.id, item])).values()]
})
function atLimit(item) { return props.editing && ids.value.length >= 6 && !ids.value.includes(item.id) }
function dismiss() { dialog.value?.close() }
function save(list) { emit('save', list); dismiss() }
function pick(item) {
  if (!item || atLimit(item)) return
  if (!props.editing) { dismiss(); emit('open', item.id); return }
  const index = ids.value.indexOf(item.id)
  if (index >= 0) ids.value.splice(index, 1)
  else ids.value.push(item.id)
  input.value?.focus()
}
watch(query, () => { selected.value = 0; results.value.scrollTop = 0 })
async function onKeydown(event) {
  if (event.isComposing || event.target !== input.value) return
  if (event.key === 'Enter') { event.preventDefault(); pick(options.value[selected.value]); return }
  if (!['ArrowUp', 'ArrowDown'].includes(event.key) || !options.value.length) return
  event.preventDefault()
  const count = options.value.length
  selected.value = (selected.value + (event.key === 'ArrowDown' ? 1 : -1) + count) % count
  await nextTick()
  results.value?.querySelector('.current')?.scrollIntoView({ block: 'nearest' })
}
onMounted(() => { dialog.value.showModal(); input.value.focus() })
</script>

<style scoped>
.workspace-finder { width: min(536px, 94vw); max-height: min(720px, 88dvh); margin: auto; background: var(--bg-card); border: 1px solid var(--border); color: var(--text); border-radius: 18px; padding: 0; box-shadow: var(--shadow-lg); text-align: left; font-size: 14px; }
.workspace-finder::backdrop { background: rgb(15 25 37 / 41%); backdrop-filter: blur(5px); }
.finder-box { max-height: min(715px, 87dvh); display: flex; flex-direction: column; background: var(--bg-card); }
header, footer, .pin-tray, button, label { display: flex; gap: 10px; align-items: center; }
header, footer { justify-content: space-between; padding: 14px 20px; }
header strong { font-size: 17px; }
button { background: transparent; color: inherit; border: none; font: inherit; cursor: pointer; padding: 5px; border-radius: 7px; }
button:hover { background: var(--surface2); }
button:focus-visible { outline: 2px solid var(--primary); }
.finder-field { border: 1px solid var(--border-mid); border-radius: 10px; margin: 0 18px 12px; padding: 0 12px; color: var(--text-muted); }
.finder-field:focus-within { border-color: var(--primary); box-shadow: 0 0 0 3px var(--focus-ring); }
.finder-field input { flex: 1; min-width: 0; min-height: 42px; background: transparent; outline: 0; border: 0; font: inherit; color: var(--text); box-shadow: none; }
.pin-tray { padding: 0 18px 12px; flex-wrap: wrap; gap: 6px; font-size: 13px; color: var(--text-muted); }
.pin-tray button { gap: 4px; color: var(--primary); background: var(--accent-soft); padding: 5px 8px; }
#finder-results { min-height: 0; max-height: 390px; overflow: auto; padding: 8px 12px 12px; scrollbar-width: thin; overscroll-behavior: contain; }
.finder-item { width: 100%; padding: 11px 12px; gap: 12px; }
.finder-item.current { background: var(--accent-soft); color: var(--primary); }
.finder-item small { margin-left: auto; color: var(--text-muted); font-size: 12px; }
.finder-item[aria-disabled=true], button:disabled { opacity: .48; cursor: default; }
.not-found { padding: 28px; color: var(--text-muted); text-align: center; }
footer { border-top: 1px solid var(--border); color: var(--text-muted); font-size: 13px; }
footer button:first-child { margin-right: auto; }
footer .save-links { color: white; background: var(--primary-dark); padding: 8px 22px; }
</style>
