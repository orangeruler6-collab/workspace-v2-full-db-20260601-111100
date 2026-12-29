import { computed, ref, watch } from 'vue'

// These are UI preferences. Neither module grants nor work content are stored here.
const preferred = ['importedDouyinHotlist', 'ideoboard', 'styleWriter', 'material', 'schedule', 'projectAgent']
const aliases = {
  importedDouyinHotlist: '抖音 B站 人工热榜 视频榜单 选题 douyin',
  ideoboard: '灵感 创意 收藏 选题', styleWriter: '写稿 写文案 草稿 对话',
  projectAgent: 'AI 助手 聊天 智能体', imagegen: '画图 图片 绘图',
  schedule: '排班 日历 日程', material: '媒体 文件 视频', posttools: '剪辑 后期 视频',
  accountDataDashboard: '账号 数据分析', videopublish: '发布 发视频', hotspotRadar: '热点 雷达 趋势'
}
function getIds(key) {
  try {
    const stored = JSON.parse(localStorage.getItem(key))
    return Array.isArray(stored) ? [...new Set(stored.filter(x => typeof x === 'string'))] : []
  } catch { return [] }
}
function saveIds(key, ids) {
  try { localStorage.setItem(key, JSON.stringify(ids)) } catch { /* private browsing */ }
}

export function useWorkspaceLinks(user, sections, activeModule) {
  const owner = computed(() => user.value?.id ?? user.value?.username)
  const enabled = computed(() => !!user.value && user.value.role !== 'guest' && sections.value.length > 0)
  const entries = computed(() => sections.value.flatMap(section => section.items.flatMap(parent =>
    (parent.children || [parent]).map(item => ({
      id: item.id, label: item.label, section: section.label,
      terms: [item.label, parent.label, section.label, aliases[item.id], item.id].join(' ').toLowerCase()
    }))
  )))
  const byId = computed(() => new Map(entries.value.map(entry => [entry.id, entry])))
  const selected = ref([]), visited = ref([])
  const pinsKey = computed(() => 'usagi:home:pins:v1:' + owner.value)
  const visitsKey = computed(() => 'usagi:home:recent:v1:' + owner.value)
  const resolve = ids => ids.map(id => byId.value.get(id)).filter(Boolean)
  const defaults = computed(() => resolve([...new Set([...preferred, ...byId.value.keys()])]).slice(0, 6))
  const shortcuts = computed(() => {
    const pinned = resolve(selected.value)
    return pinned.length ? pinned : defaults.value
  })
  const recent = computed(() => resolve(visited.value))
  function saveShortcuts(ids) {
    selected.value = resolve(ids).map(item => item.id).slice(0, 6)
    if (owner.value != null) saveIds(pinsKey.value, selected.value)
  }
  watch(owner, id => {
    selected.value = id == null ? [] : getIds(pinsKey.value)
    visited.value = id == null ? [] : getIds(visitsKey.value)
  }, { immediate: true, flush: 'sync' })
  watch([owner, activeModule, enabled], ([id, moduleId, allowed]) => {
    if (!allowed || id == null || !byId.value.has(moduleId) || visited.value[0] === moduleId) return
    visited.value = [moduleId, ...visited.value.filter(v => v !== moduleId)].slice(0, 5)
    saveIds(visitsKey.value, visited.value)
  }, { immediate: true })
  return { enabled, entries, shortcuts, recent, saveShortcuts }
}
