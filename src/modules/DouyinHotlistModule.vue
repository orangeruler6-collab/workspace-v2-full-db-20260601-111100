<template>
  <section class="style-workbench-native">
    <div class="page douyin-hotlist-page workbench-frame-page">
      <header class="page-header">
        <nav class="hotlist-board-tabs" aria-label="热榜分区">
          <button type="button" :class="{ active: selectedPlatform === 'douyin' }" @click="selectPlatform('douyin')">抖音热榜 <b>{{ accounts.filter(account => account.platform === 'douyin').length }}</b></button>
          <button type="button" :class="{ active: selectedPlatform === 'bilibili' }" @click="selectPlatform('bilibili')">B站数码热榜 <b>{{ accounts.filter(account => account.platform === 'bilibili').length }}</b></button>
        </nav>
        <div class="page-header-meta">
          <span class="stat-pill">{{ accounts.length }} 个账号</span>
          <button class="btn compact" type="button" @click="accountManagerOpen = true">
            <span class="style-workbench-icon" aria-hidden="true">⚙</span>
            管理账号
          </button>
          <button class="btn" type="button" :disabled="loading" @click="loadAll">
            <span class="style-workbench-icon" aria-hidden="true">↻</span>
            重载
          </button>
          <button class="btn primary" type="button" :disabled="refreshing || !accounts.length" @click="refreshHotlist">
            <span class="style-workbench-icon" aria-hidden="true">↗</span>
            {{ refreshing ? '正在抓取' : '抓取全部账号' }}
          </button>
        </div>
      </header>

      <div v-if="message" class="notice" role="status">{{ message }}</div>
      <div v-if="error" class="error" role="alert">{{ error }}</div>

      <section class="douyin-hotlist-workspace workbench-frame-workspace">
        <section class="pane douyin-hotlist-rank-pane">
          <div class="douyin-hotlist-control-panel">
            <div class="pane-header douyin-hotlist-pane-heading">
              <div>
                <h2>{{ selectedAccountName || '实时热度榜' }}</h2>
                <p class="pane-subtitle">{{ rankSubtitle }}</p>
              </div>
              <span class="status-pill" :class="loading ? 'pending' : 'completed'">{{ loading ? '读取中' : `${visibleItems.length} 条内容` }}</span>
            </div>

            <div class="douyin-hotlist-filterbar">
              <div class="douyin-hotlist-filter-group douyin-hotlist-time-group">
                <span class="douyin-hotlist-filter-label">时间</span>
                <div class="segmented-control douyin-hotlist-window-filter" aria-label="时间筛选">
                  <button v-for="option in timeOptions" :key="option.value" type="button" :class="{ active: selectedWindow === option.value && !selectedHistoryId && !breakoutMode }" @click="selectWindow(option.value)">{{ option.label }}</button>
                </div>
              </div>

              <div class="douyin-hotlist-filter-group">
                <span class="douyin-hotlist-filter-label">平台</span>
                <div class="segmented-control douyin-hotlist-window-filter douyin-hotlist-platform-filter" aria-label="平台筛选">
                  <button type="button" :class="{ active: selectedPlatform === 'all' }" @click="selectPlatform('all')">全部</button>
                  <button type="button" :class="{ active: selectedPlatform === 'douyin' }" @click="selectPlatform('douyin')">抖音</button>
                  <button type="button" :class="{ active: selectedPlatform === 'bilibili' }" @click="selectPlatform('bilibili')">B站</button>
                </div>
              </div>

              <button
                class="douyin-hotlist-breakout-toggle"
                :class="{ active: breakoutMode }"
                type="button"
                :aria-pressed="breakoutMode"
                :disabled="loading || !breakoutSnapshot"
                @click="toggleBreakoutMode">
                <span aria-hidden="true">🔥</span>
                爆款狂筛
                <strong>10w+ 点赞</strong>
              </button>

              <div class="douyin-hotlist-filter-spacer" aria-hidden="true"></div>

              <label class="douyin-hotlist-filter-select douyin-hotlist-account-filter">
                <span>账号</span>
                <select v-model="selectedAccountId" :disabled="loading || !accounts.length">
                  <option value="all">全部账号</option>
                  <option v-for="account in visibleAccounts" :key="account.id" :value="account.id">{{ platformLabel(account.platform) }} · {{ account.name }}</option>
                </select>
              </label>
              <label class="douyin-hotlist-filter-select douyin-hotlist-sort">
                <span>排序</span>
                <select v-model="sortMode">
                  <option value="heat">综合热度</option>
                  <option value="surge">异常增长</option>
                  <option value="likes">点赞最高</option>
                  <option value="comments">评论最多</option>
                  <option value="saves">收藏转发</option>
                  <option value="recent">最新发布</option>
                </select>
              </label>
              <label class="douyin-hotlist-filter-select douyin-hotlist-history-filter">
                <span>数据版本</span>
                <select v-model="selectedHistoryId" :disabled="loading" @change="changeHistory">
                  <option value="">当前实时</option>
                  <option v-for="entry in historyEntries" :key="entry.id" :value="entry.id">{{ historyLabel(entry) }}</option>
                </select>
              </label>
            </div>

          </div>

          <div class="douyin-hotlist-list">
            <article
              v-for="entry in visibleItems"
              :key="entry.item.video?.id || entry.displayRank"
              class="douyin-hotlist-item has-cover"
              :class="[rankClass(entry.displayRank), { 'is-surging': entry.item.surge }]">
              <div class="douyin-hotlist-rank" :aria-label="`第 ${entry.displayRank} 名`">
                <strong>{{ entry.displayRank }}</strong>
                <span>{{ sortMode === 'heat' ? '热榜' : `总榜 ${entry.item.rank || entry.displayRank}` }}</span>
              </div>
              <div class="douyin-hotlist-item-content">
                <div class="douyin-hotlist-item-head">
                  <component
                    :is="entry.item.video?.url ? 'a' : 'span'"
                    class="douyin-hotlist-cover douyin-hotlist-cover-placeholder douyin-hotlist-video-link"
                    :class="`tone-${avatarTone(entry.item.account?.id)}`"
                    :href="entry.item.video?.url || undefined"
                    target="_blank"
                    rel="noopener"
                    :aria-label="entry.item.video?.url ? '打开原视频' : undefined">
                    <img
                      v-if="entry.item.video?.coverUrl || entry.item.account?.avatarUrl"
                      :src="entry.item.video?.coverUrl || entry.item.account?.avatarUrl"
                      alt=""
                      referrerpolicy="no-referrer"
                      @error="hideBrokenImage" />
                    <span>{{ accountInitial(entry.item.account?.name) }}</span>
                  </component>
                  <div class="douyin-hotlist-item-main">
                    <h3>
                      <a v-if="entry.item.video?.url" class="douyin-hotlist-video-title-link" :href="entry.item.video.url" target="_blank" rel="noopener">
                        {{ entry.item.video?.title || '未命名视频' }}
                      </a>
                      <span v-else>{{ entry.item.video?.title || '未命名视频' }}</span>
                    </h3>
                    <div class="douyin-hotlist-item-meta">
                      <component
                        :is="accountProfileUrl(entry.item.account) ? 'a' : 'span'"
                        class="douyin-hotlist-account-meta"
                        :href="accountProfileUrl(entry.item.account) || undefined"
                        target="_blank"
                        rel="noopener"
                        :aria-label="accountProfileUrl(entry.item.account) ? `打开${entry.item.account?.name || '账号'}主页` : undefined">
                        <span class="douyin-hotlist-source-avatar" :class="`tone-${avatarTone(entry.item.account?.id)}`" aria-hidden="true">
                          <img
                            v-if="entry.item.account?.avatarUrl"
                            :src="entry.item.account.avatarUrl"
                            alt=""
                            referrerpolicy="no-referrer"
                            @error="hideBrokenImage" />
                          <span>{{ accountInitial(entry.item.account?.name) }}</span>
                        </span>
                        <span class="douyin-hotlist-platform-badge" :class="entry.item.account?.platform || 'douyin'">
                          {{ platformLabel(entry.item.account?.platform) }}
                        </span>
                        {{ entry.item.account?.name || '未知账号' }}
                      </component>
                      <span>发布 {{ dateLabel(entry.item.video?.publishedAt) }}</span>
                    </div>
                    <div class="douyin-hotlist-signal-row">
                      <span class="douyin-hotlist-signal">{{ entry.item.signal || '互动强度较高' }}</span>
                      <span v-if="entry.item.surge" class="douyin-hotlist-surge-badge">{{ entry.item.surge.label || '升温' }}</span>
                    </div>
                  </div>
                  <div class="douyin-hotlist-card-actions">
                    <a v-if="entry.item.video?.url" class="btn icon-only compact" :href="entry.item.video.url" target="_blank" rel="noopener" aria-label="打开原视频" title="打开原视频">↗</a>
                    <button class="btn compact douyin-hotlist-write-action" type="button" @click="openWritingModule('workflow')">工作流</button>
                    <button class="btn compact douyin-hotlist-write-action" type="button" @click="openWritingModule('styleWriter')">对话写作</button>
                  </div>
                </div>

                <div class="douyin-hotlist-item-data">
                  <div class="douyin-hotlist-metrics" aria-label="互动数据">
                    <span
                      v-for="metric in metricItems(entry.item.video)"
                      :key="metric.key"
                      class="douyin-hotlist-metric"
                      :class="`tone-${metric.key}`">
                      <small>{{ metric.label }}</small>
                      <strong>{{ formatNumber(metric.value) }}</strong>
                    </span>
                  </div>
                  <div class="douyin-hotlist-heat">
                    <div class="douyin-hotlist-score">
                      <span>热度</span>
                      <strong>{{ scoreNumber(entry.item.heatScore) }}</strong>
                    </div>
                    <div class="douyin-hotlist-heat-track" aria-hidden="true">
                      <span :style="{ '--heat-strength': `${heatStrength(entry.item.heatScore)}%` }"></span>
                    </div>
                    <small>互动与发布时间综合</small>
                  </div>
                </div>
              </div>
            </article>

            <div v-if="!loading && !visibleItems.length" class="empty-state-panel douyin-hotlist-empty-rank">
              <span class="empty-state-mark">榜</span>
              <h2>{{ breakoutMode ? '暂无全部历史 10w+ 点赞爆款' : `暂无${currentWindowLabel}内容` }}</h2>
              <p class="subtle">添加账号后抓取，榜单会按跨账号热度排序。</p>
            </div>
          </div>
        </section>
      </section>

      <div v-if="accountManagerOpen" class="modal-backdrop" @click.self="accountManagerOpen = false">
        <section class="modal-panel douyin-hotlist-account-modal" role="dialog" aria-modal="true" aria-labelledby="douyin-hotlist-account-modal-title">
          <div class="modal-header">
            <div>
              <span class="eyebrow">独立热榜账号池</span>
              <h2 id="douyin-hotlist-account-modal-title">管理账号</h2>
            </div>
            <button class="btn icon-btn icon-only" type="button" aria-label="关闭管理账号" @click="accountManagerOpen = false">×</button>
          </div>
          <div class="douyin-hotlist-account-modal-body">
            <form class="douyin-hotlist-add-row douyin-hotlist-account-modal-form" @submit.prevent="addAccount">
              <select v-model="selectedPlatform" aria-label="账号平台">
                <option value="douyin">抖音</option>
                <option value="bilibili">B站数码</option>
              </select>
              <input v-model="query" autocomplete="off" :placeholder="selectedPlatform === 'bilibili' ? 'B站账号名 / space.bilibili.com/数字ID' : '抖音账号名 / 主页链接 / sec_uid'" />
              <button class="btn primary compact" type="submit" :disabled="adding || !query.trim()">
                {{ adding ? '添加中' : '添加' }}
              </button>
            </form>
            <div class="douyin-hotlist-account-modal-list">
              <article v-for="account in accounts" :key="account.id" class="douyin-hotlist-managed-account">
                <div>
                  <strong>{{ platformLabel(account.platform) }} · {{ account.name }}</strong>
                  <span>{{ currentWindowLabel }} {{ account.recentVideoCount || 0 }} 条 · 累计 {{ account.videoCount || 0 }} 条</span>
                </div>
                <button class="btn compact danger" type="button" :disabled="removingAccountId === account.id" @click="removeAccount(account)">
                  {{ removingAccountId === account.id ? '移除中' : '移除' }}
                </button>
              </article>
              <div v-if="!accounts.length" class="douyin-hotlist-empty-inline">
                还没有对标账号，先在上方添加。
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { addDouyinHotlistAccount, loadDouyinHotlist, loadDouyinHotlistBreakouts, loadDouyinHotlistHistory, loadDouyinHotlistHistorySnapshot, refreshDouyinHotlist, removeDouyinHotlistAccount } from '../api/styleWorkbench'

const loading = ref(false)
const refreshing = ref(false)
const adding = ref(false)
const error = ref('')
const message = ref('')
const snapshot = ref(null)
const query = ref('')
const accountManagerOpen = ref(false)
const removingAccountId = ref('')
const selectedAccountId = ref('all')
const selectedPlatform = ref('douyin')
const sortMode = ref('heat')
const selectedWindow = ref('3d')
const historyEntries = ref([])
const selectedHistoryId = ref('')
const breakoutMode = ref(false)
const breakoutSnapshot = ref(null)
const breakoutReturnSnapshot = ref(null)
const breakoutReturnHistoryId = ref('')
const timeOptions = [
  { value: '24h', label: '24h' },
  { value: '3d', label: '3天' },
  { value: '7d', label: '7天' },
  { value: '30d', label: '30天' }
]

const items = computed(() => snapshot.value?.items || [])
const accounts = computed(() => {
  const stored = snapshot.value?.accounts || []
  if (stored.length) return stored
  const unique = new Map()
  items.value.forEach((item) => {
    if (item.account?.id && !unique.has(item.account.id)) unique.set(item.account.id, { ...item.account, videoCount: 0, recentVideoCount: 0 })
  })
  return [...unique.values()]
})
const currentWindowLabel = computed(() => {
  if (selectedHistoryId.value) return '历史快照'
  return timeOptions.find((option) => option.value === selectedWindow.value)?.label || '3天'
})
const visibleAccounts = computed(() => accounts.value.filter((account) => selectedPlatform.value === 'all' || account.platform === selectedPlatform.value))
const selectedAccountName = computed(() => {
  if (selectedAccountId.value === 'all') {
    return selectedPlatform.value === 'all' ? '' : `${platformLabel(selectedPlatform.value)}热度榜`
  }
  return accounts.value.find((account) => account.id === selectedAccountId.value)?.name || ''
})
const visibleItems = computed(() => {
  const filtered = items.value.filter((item) =>
    (selectedPlatform.value === 'all' || item.account?.platform === selectedPlatform.value)
    && (selectedAccountId.value === 'all' || item.account?.id === selectedAccountId.value)
  )
  return [...filtered]
    .sort((left, right) => compareItems(left, right, sortMode.value))
    .map((item, index) => ({ item, displayRank: index + 1 }))
})
const maxHeatScore = computed(() => Math.max(...visibleItems.value.map((entry) => Number(entry.item.heatScore || 0)), 1))
const rankSubtitle = computed(() => {
  const summary = snapshot.value?.summary
  if (!summary) return '跨账号排序，按互动强度和发布时间综合判断。'
  const accountCount = selectedPlatform.value === 'all' ? summary.accountCount || accounts.value.length : visibleAccounts.value.length
  const range = breakoutMode.value ? '全部历史 · 点赞 10w+' : (selectedHistoryId.value ? '历史快照' : (summary.windowLabel || currentWindowLabel.value))
  return `${accountCount} 个账号 · ${range} ${visibleItems.value.length} 条 · ${selectedHistoryId.value ? '采集于' : '最近刷新'} ${dateLabel(summary.lastRefreshedAt)}`
})

onMounted(async () => {
  await Promise.all([loadAll(), loadHistory(), preloadBreakouts()])
})

async function loadAll() {
  loading.value = true
  error.value = ''
  try {
    if (breakoutMode.value) {
      breakoutSnapshot.value = await loadDouyinHotlistBreakouts(100000)
      snapshot.value = breakoutSnapshot.value
    } else if (selectedHistoryId.value) {
      snapshot.value = await loadDouyinHotlistHistorySnapshot(selectedHistoryId.value)
    } else {
      snapshot.value = await loadDouyinHotlist({ window: selectedWindow.value })
    }
  } catch (err) {
    error.value = err.message || '热榜读取失败'
  } finally {
    loading.value = false
  }
}

async function preloadBreakouts() {
  try {
    breakoutSnapshot.value = await loadDouyinHotlistBreakouts(100000)
  } catch (err) {
    console.warn('[douyin-hotlist] breakout preload failed', err)
  }
}

async function loadHistory() {
  try {
    const data = await loadDouyinHotlistHistory(40)
    historyEntries.value = data.history || []
  } catch (err) {
    console.warn('[douyin-hotlist] history list failed', err)
  }
}

async function selectWindow(value) {
  const wasBreakoutMode = breakoutMode.value
  breakoutMode.value = false
  if (wasBreakoutMode && breakoutReturnSnapshot.value) snapshot.value = breakoutReturnSnapshot.value
  selectedWindow.value = value
  selectedHistoryId.value = ''
  selectedAccountId.value = 'all'
  await loadAll()
}

async function changeHistory() {
  breakoutMode.value = false
  selectedAccountId.value = 'all'
  message.value = ''
  await loadAll()
}

function toggleBreakoutMode() {
  if (!breakoutSnapshot.value) return
  selectedAccountId.value = 'all'
  message.value = ''
  if (!breakoutMode.value) {
    breakoutReturnSnapshot.value = snapshot.value
    breakoutReturnHistoryId.value = selectedHistoryId.value
    selectedHistoryId.value = ''
    breakoutMode.value = true
    snapshot.value = breakoutSnapshot.value
    return
  }
  breakoutMode.value = false
  selectedHistoryId.value = breakoutReturnHistoryId.value
  snapshot.value = breakoutReturnSnapshot.value || snapshot.value
}

function historyLabel(entry) {
  return `${dateLabel(entry.collected_at)} · ${entry.video_count || 0}条`
}

function localDateValue(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

async function addAccount() {
  if (!query.value.trim()) {
    error.value = '请输入账号信息'
    return
  }
  adding.value = true
  error.value = ''
  message.value = ''
  try {
    snapshot.value = await addDouyinHotlistAccount(query.value.trim(), selectedPlatform.value)
    query.value = ''
    message.value = '已加入独立热榜账号池。'
  } catch (err) {
    error.value = err.message || '账号添加失败'
  } finally {
    adding.value = false
  }
}

async function removeAccount(account) {
  if (!account?.id) return
  if (!window.confirm(`从热榜账号池移除“${account.name}”？`)) return
  removingAccountId.value = account.id
  error.value = ''
  message.value = ''
  try {
    snapshot.value = await removeDouyinHotlistAccount(account.id)
    if (selectedAccountId.value === account.id) selectedAccountId.value = 'all'
    message.value = '已从独立热榜账号池移除。'
  } catch (err) {
    error.value = err.message || '账号移除失败'
  } finally {
    removingAccountId.value = ''
  }
}

async function refreshHotlist() {
  refreshing.value = true
  error.value = ''
  const refreshWindow = selectedWindow.value || '3d'
  selectedHistoryId.value = ''
  breakoutMode.value = false
  message.value = `后端已接收，正在抓取 ${accounts.value.length} 个账号…`
  try {
    snapshot.value = await refreshDouyinHotlist({ window: refreshWindow, limit: 40 })
    const refresh = snapshot.value?.refresh
    message.value = refresh ? `已刷新 ${refresh.completed}/${refresh.requested} 个账号，并保存历史快照。` : '热榜已更新并留存。'
    await loadHistory()
    if (breakoutMode.value) await loadAll()
  } catch (err) {
    message.value = ''
    error.value = err.message || '热榜更新失败'
  } finally {
    refreshing.value = false
  }
}

function compareItems(left, right, mode) {
  if (mode === 'surge') {
    return Number(right.surge?.heatPerHour || 0) - Number(left.surge?.heatPerHour || 0)
      || Number(right.heatScore || 0) - Number(left.heatScore || 0)
  }
  if (mode === 'likes') return Number(right.video?.stats?.likes || 0) - Number(left.video?.stats?.likes || 0)
  if (mode === 'comments') return Number(right.video?.stats?.comments || 0) - Number(left.video?.stats?.comments || 0)
  if (mode === 'saves') {
    const rightScore = Number(right.video?.stats?.favorites || 0) + Number(right.video?.stats?.shares || 0)
    const leftScore = Number(left.video?.stats?.favorites || 0) + Number(left.video?.stats?.shares || 0)
    return rightScore - leftScore
  }
  if (mode === 'recent') return timeValue(right.video?.publishedAt) - timeValue(left.video?.publishedAt)
  return Number(right.heatScore || 0) - Number(left.heatScore || 0)
}

function rankClass(rank) {
  if (rank === 1) return 'rank-one'
  if (rank === 2) return 'rank-two'
  if (rank === 3) return 'rank-three'
  return ''
}

function heatStrength(value) {
  return Math.max(6, Math.min(100, Math.round((Number(value || 0) / maxHeatScore.value) * 100)))
}

function formatNumber(value) {
  const number = Number(value || 0)
  if (!Number.isFinite(number) || number <= 0) return '0'
  if (number >= 10000) return `${(number / 10000).toFixed(1)}万`
  return String(Math.round(number))
}

function scoreNumber(value) {
  return Math.round(Number(value || 0)).toLocaleString('zh-CN')
}

function dateLabel(value) {
  if (!value) return '未刷新'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '未刷新'
  return date.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function timeValue(value) {
  if (!value) return 0
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 0 : date.getTime()
}

function avatarTone(id) {
  const text = String(id || '')
  const sum = Array.from(text).reduce((total, char) => total + char.charCodeAt(0), 0)
  return (sum % 7) + 1
}

function accountInitial(name) {
  return String(name || '抖').trim().slice(0, 1)
}

function platformLabel(platform) {
  return platform === 'bilibili' ? 'B站' : '抖音'
}

function accountProfileUrl(account) {
  const sourceUrl = String(account?.sourceUrl || '').trim()
  if (/^https?:\/\//i.test(sourceUrl)) return sourceUrl
  const uid = String(account?.uid || sourceUrl || '').trim()
  if (!uid) return ''
  return account?.platform === 'bilibili'
    ? `https://space.bilibili.com/${encodeURIComponent(uid)}`
    : `https://www.douyin.com/user/${encodeURIComponent(uid)}`
}

function selectPlatform(platform) {
  selectedPlatform.value = platform
  if (selectedAccountId.value !== 'all' && !visibleAccounts.value.some((account) => account.id === selectedAccountId.value)) {
    selectedAccountId.value = 'all'
  }
}

function metricItems(video) {
  const stats = video?.stats || {}
  if (video?.platform === 'bilibili') {
    return [
      { key: 'views', label: '播放', value: stats.views },
      { key: 'likes', label: '点赞', value: stats.likes },
      { key: 'comments', label: '评论', value: stats.comments },
      { key: 'favorites', label: '收藏', value: stats.favorites }
    ]
  }
  return [
    { key: 'likes', label: '点赞', value: stats.likes },
    { key: 'comments', label: '评论', value: stats.comments },
    { key: 'favorites', label: '收藏', value: stats.favorites },
    { key: 'shares', label: '转发', value: stats.shares }
  ]
}

function hideBrokenImage(event) {
  if (event?.currentTarget) event.currentTarget.style.display = 'none'
}

function openWritingModule(module) {
  window.dispatchEvent(new CustomEvent('usagi:navigate', { detail: { module } }))
}
</script>

<style scoped>
.hotlist-board-tabs{display:flex;gap:8px;margin:0}.hotlist-board-tabs button{border:1px solid var(--border,#d7dbe8);border-radius:10px;padding:9px 13px;background:var(--card-bg,#fff);color:var(--text-dim,#667085);font-weight:700;cursor:pointer}.hotlist-board-tabs button.active{border-color:var(--primary,#6d5dfc);background:color-mix(in srgb,var(--primary,#6d5dfc) 12%,var(--card-bg,#fff));color:var(--primary,#6d5dfc)}.hotlist-board-tabs b{display:inline-grid;min-width:18px;height:18px;margin-left:5px;place-items:center;border-radius:10px;background:rgba(0,0,0,.07);font-size:10px}.hotlist-board-tabs button.active b{background:var(--primary,#6d5dfc);color:#fff}
.douyin-hotlist-control-panel {
  border-bottom: 1px solid color-mix(in oklch, var(--line-subtle) 82%, transparent);
  background: linear-gradient(180deg, color-mix(in oklch, var(--panel-raised) 98%, var(--panel)) 0%, color-mix(in oklch, var(--panel) 96%, var(--panel-soft)) 100%);
}

.douyin-hotlist-pane-heading {
  min-height: 58px !important;
  padding-bottom: 8px !important;
  border-bottom: 0 !important;
  background: transparent !important;
}

.douyin-hotlist-pane-heading .status-pill {
  min-height: 28px;
  padding-inline: 11px;
}

.douyin-hotlist-filterbar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 16px 12px;
}

.douyin-hotlist-filter-group {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 7px;
}

.douyin-hotlist-filter-label {
  color: var(--muted);
  font-size: 11px;
  font-weight: 760;
  white-space: nowrap;
}

.douyin-hotlist-window-filter {
  flex-wrap: nowrap;
  white-space: nowrap;
}

.douyin-hotlist-filter-spacer {
  flex: 1 1 24px;
  min-width: 8px;
}

.douyin-hotlist-breakout-toggle {
  display: inline-flex;
  flex: 0 0 auto;
  min-height: 34px;
  align-items: center;
  gap: 5px;
  padding: 0 11px;
  border: 1px solid color-mix(in oklch, var(--amber) 28%, var(--line));
  border-radius: 999px;
  color: color-mix(in oklch, var(--amber) 68%, var(--text));
  background: color-mix(in oklch, var(--amber-soft) 52%, var(--panel));
  font: inherit;
  font-size: 12px;
  font-weight: 760;
  white-space: nowrap;
  cursor: pointer;
  transition: transform var(--motion-base) var(--ease-apple), border-color var(--motion-base) var(--ease-apple), background-color var(--motion-base) var(--ease-apple), box-shadow var(--motion-base) var(--ease-apple);
}

.douyin-hotlist-breakout-toggle strong {
  padding: 2px 6px;
  border-radius: 999px;
  color: inherit;
  background: color-mix(in oklch, var(--amber) 12%, transparent);
  font-size: 10px;
}

.douyin-hotlist-breakout-toggle:hover:not(:disabled) {
  border-color: color-mix(in oklch, var(--amber) 56%, var(--line));
  transform: translateY(-1px);
}

.douyin-hotlist-breakout-toggle.active {
  border-color: color-mix(in oklch, var(--amber) 72%, var(--line));
  color: color-mix(in oklch, var(--amber) 74%, var(--text-strong));
  background: color-mix(in oklch, var(--amber-soft) 82%, var(--panel-raised));
  box-shadow: 0 0 0 3px color-mix(in oklch, var(--amber) 10%, transparent), 0 4px 12px color-mix(in oklch, var(--amber) 12%, transparent);
}

.douyin-hotlist-breakout-toggle:disabled {
  cursor: not-allowed;
  opacity: .58;
}

.douyin-hotlist-filter-select {
  position: relative;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  flex: 0 0 auto;
  align-items: center;
  min-width: 154px;
  height: 36px;
  overflow: hidden;
  border: 1px solid color-mix(in oklch, var(--line-strong) 58%, var(--line));
  border-radius: 999px;
  color: var(--text);
  background: linear-gradient(180deg, color-mix(in oklch, var(--panel-raised) 98%, var(--panel)) 0%, color-mix(in oklch, var(--panel) 91%, var(--panel-soft)) 100%);
  transition: border-color var(--motion-base) var(--ease-apple), box-shadow var(--motion-base) var(--ease-apple);
}

.douyin-hotlist-filter-select:hover {
  border-color: color-mix(in oklch, var(--accent) 32%, var(--line));
}

.douyin-hotlist-filter-select:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--focus);
}

.douyin-hotlist-filter-select > span {
  padding-left: 12px;
  color: var(--muted);
  font-size: 10px;
  font-weight: 760;
  letter-spacing: .02em;
  white-space: nowrap;
}

.douyin-hotlist-filter-select select {
  width: 100%;
  min-width: 0;
  height: 34px;
  padding: 0 30px 0 8px;
  border: 0;
  outline: 0;
  color: var(--text-strong);
  background-color: transparent;
  font: inherit;
  font-size: 12px;
  font-weight: 680;
}

.douyin-hotlist-account-filter {
  min-width: 190px;
}

.douyin-hotlist-sort {
  min-width: 164px;
}

.douyin-hotlist-history-filter {
  min-width: 232px;
}

.douyin-hotlist-custom-range {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 16px 12px;
  padding: 9px 10px;
  border: 1px solid color-mix(in oklch, var(--accent) 18%, var(--line));
  border-radius: 12px;
  color: var(--text-muted);
  background: color-mix(in oklch, var(--accent-tint) 28%, var(--panel));
  font-size: 12px;
}

.douyin-hotlist-custom-range strong {
  margin-right: 4px;
  color: var(--text-strong);
  font-size: 12px;
}

.douyin-hotlist-custom-icon {
  display: inline-flex;
  width: 24px;
  height: 24px;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  color: var(--accent-strong);
  background: color-mix(in oklch, var(--accent-tint) 72%, var(--panel-raised));
  font-size: 10px;
  font-weight: 800;
}

.douyin-hotlist-custom-range input {
  min-height: 34px;
  padding: 5px 9px;
  border: 1px solid var(--input-border, var(--border));
  border-radius: 9px;
  background: var(--input-bg, var(--panel-bg));
  color: var(--text);
}

.douyin-hotlist-custom-range em {
  font-style: normal;
}

@media (max-width: 1380px) {
  .douyin-hotlist-filterbar {
    flex-wrap: wrap;
  }

  .douyin-hotlist-filter-spacer {
    display: none;
  }

  .douyin-hotlist-history-filter {
    min-width: 210px;
  }
}

@media (max-width: 880px) {
  .douyin-hotlist-filterbar {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .douyin-hotlist-filter-group,
  .douyin-hotlist-filter-select {
    width: 100%;
    min-width: 0;
  }

  .douyin-hotlist-time-group,
  .douyin-hotlist-history-filter {
    grid-column: 1 / -1;
  }

  .douyin-hotlist-custom-range {
    flex-wrap: wrap;
  }
}
</style>
