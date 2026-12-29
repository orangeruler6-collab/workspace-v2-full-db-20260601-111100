<template>
  <section class="workspace-home">
    <TodayAgenda :user="currentUser" :now="now" :can-schedule="entries.some(item => item.id === 'schedule')" @department="emit('department')">
      <nav class="home-links" aria-label="常用入口">
        <button v-for="item in shortcuts" :key="item.id" type="button" :title="item.label" @click="go(item.id)">
          <NavIcon :name="item.id" :size="16" /><span>{{ item.label }}</span>
        </button>
        <button type="button" class="edit-shortcuts" aria-label="自定义常用入口" title="自定义常用入口" @click="emit('edit')"><Settings2 :size="16" /></button>
        <button v-if="recent.length" type="button" class="resume-module" @click="go(recent[0].id)">
          <History :size="15" />继续上次 · {{ recent[0].label }}<ArrowRight :size="14" />
        </button>
      </nav>
    </TodayAgenda>

    <section v-if="canReadHotlist" class="home-picks" aria-label="视频热榜">
      <div class="home-row">
        <h2>视频热榜 <small>近 3 天</small></h2>
        <button type="button" @click="go('importedDouyinHotlist')">查看全部<ArrowUpRight :size="15" /></button>
      </div>
      <div v-if="clips.length" class="feature-grid" :class="{ single: clips.length === 1 }">
        <button v-for="(row, i) in clips" :key="row.key" class="video-pick" type="button"
          :class="{ lead: !i, preparing: pending === row.key }" :aria-busy="pending === row.key" :title="row.title"
          :aria-label="(row.target ? '播放 ' : '查看 ') + row.title" @click="play(row)">
          <span class="pick-cover">
            <img v-if="row.cover && !unavailable[row.key]" :src="row.cover" alt="" referrerpolicy="no-referrer" @error="unavailable[row.key] = true" />
            <Film v-else class="no-cover" :size="!i ? 46 : 22" />
            <span class="pick-number">{{ String(i + 1).padStart(2, '0') }}</span>
            <span class="pick-play">
              <LoaderCircle v-if="pending === row.key" class="turning" :size="!i ? 24 : 16" />
              <Play v-else-if="row.target" :size="!i ? 24 : 15" fill="currentColor" />
              <ArrowUpRight v-else :size="19" />
            </span>
          </span>
          <span class="pick-copy">
            <strong>{{ row.title }}</strong>
            <span class="byline">
              <span>{{ row.author }}</span>
              <span v-if="row.likes != null"><Heart :size="13" />{{ compactCount(row.likes) }}</span>
              <span v-if="row.comments != null"><MessageCircle :size="13" />{{ compactCount(row.comments) }}</span>
            </span>
          </span>
        </button>
      </div>
      <div v-else class="home-empty" role="status">
        <LoaderCircle v-if="loading" class="turning" :size="22" /><Film v-else :size="24" />
        {{ loading ? '正在读取视频热榜' : loadFailed ? '视频热榜暂时不可用' : '近 3 天还没有上榜视频' }}
        <button v-if="!loading" type="button" @click="load(true)">重新加载</button>
      </div>
      <div v-if="pending || failed" class="home-notice" role="status">
        <template v-if="pending">正在准备视频…<button type="button" @click="cancelPlay">取消</button></template>
        <template v-else>暂时无法在站内播放。<a v-if="failed.url" :href="failed.url" target="_blank" rel="noopener">打开原视频</a>
          <button type="button" @click="play(failed)">重试</button></template>
      </div>
    </section>
    <section v-if="recent.length" class="home-recent" aria-label="最近访问">
      <div class="home-row"><h2>最近访问</h2></div>
      <div class="recent-entries">
        <button v-for="item in recent" :key="item.id" type="button" @click="go(item.id)">
          <NavIcon :name="item.id" :size="16" />{{ item.label }}<ChevronRight :size="14" />
        </button>
      </div>
    </section>
    <IdeaVideoFeed v-if="feed" title="视频热榜" :items="feed.items" :initial-index="feed.index" copy-original-link @close="feed = null" />
  </section>
</template>

<script setup>
import { computed, defineAsyncComponent, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { ArrowRight, ArrowUpRight, ChevronRight, Film, Heart, History, LoaderCircle, MessageCircle, Play, Settings2 } from 'lucide-vue-next'
import TodayAgenda from './home/TodayAgenda.vue'
import NavIcon from '../components/NavIcon.vue'
import { loadDouyinHotlist, peekDouyinHotlistCache } from '../api/styleWorkbench'
import { compactCount, hotlistClip, mediaTarget } from './ideas/playback.mjs'
const IdeaVideoFeed = defineAsyncComponent(() => import('./ideas/IdeaVideoFeed.vue'))

const props = defineProps({
  currentUser: Object, entries: Array, shortcuts: Array, recent: Array, moduleId: String, trafficContext: Object
})
const emit = defineEmits(['navigate', 'edit', 'department'])
const now = ref(new Date())
const canReadHotlist = computed(() => props.entries.some(e => e.id === 'importedDouyinHotlist'))
const query = { window: '3d' }
const snapshot = ref(null), loading = ref(false), loadFailed = ref(false)
const pending = ref(''), failed = ref(null), feed = ref(null), unavailable = ref({})
let active = false, sequence = 0, playingRequest, clock

function go(id) { emit('navigate', id) }
const clips = computed(() => {
  const items = Array.isArray(snapshot.value?.items) ? snapshot.value.items : []
  return items.filter(row => row?.video).sort((a,b) => Number(b.heatScore || 0) - Number(a.heatScore || 0)
    || Number(a.rank || 9999) - Number(b.rank || 9999)).slice(0, 5).map((row, index) => {
    const video = row.video
    const target = mediaTarget(row)
    return {
      row, target, rank: index + 1, key: target?.key || String(video.id || index),
      url: /^https?:\/\//i.test(video.url) ? video.url : '',
      title: video.title || '未命名视频', author: row.account?.name || (video.platform === 'bilibili' ? 'B站' : '抖音'),
      cover: video.coverUrl || '', likes: video.stats?.likes, comments: video.stats?.comments
    }
  })
})
async function load(force = false) {
  if (!canReadHotlist.value || !active) return
  const token = ++sequence
  loading.value = true
  loadFailed.value = false
  snapshot.value = peekDouyinHotlistCache(query)
  try {
    const data = await loadDouyinHotlist(query, { force })
    if (token === sequence) snapshot.value = data
  } catch {
    if (token === sequence) loadFailed.value = true
  } finally {
    if (token === sequence) loading.value = false
  }
}
function cancelPlay() {
  playingRequest?.abort()
  playingRequest = null
  pending.value = ''
}
async function play(row) {
  if (row.key === pending.value) return
  cancelPlay()
  failed.value = null
  if (!row.target) {
    if (row.url) window.open(row.url, '_blank', 'noopener')
    else go('importedDouyinHotlist')
    return
  }
  const ctrl = new AbortController()
  const signal = ctrl.signal
  pending.value = row.key
  playingRequest = ctrl
  const timeout = setTimeout(() => ctrl.abort(), 45000)
  try {
    const { checkVideoMediaPreviewCache, createVideoMediaPreview } = await import('../api/tools')
    if (signal.aborted) return
    // Avoid downloading the whole ranking on home. Only a clicked cache miss
    // enters the existing media preview pipeline, without transcription.
    const targets = clips.value.filter(c => c.target).map(c => ({ platform: c.target.platform, url: c.target.url }))
    const cache = await checkVideoMediaPreviewCache(targets, 'douyin-hotlist', { signal }).catch(() => null)
    if (signal.aborted) throw new Error()
    const ready = { ...cache?.items }
    if (!ready[row.key]?.mediaUrl) {
      ready[row.key] = await createVideoMediaPreview(row.target.platform, row.target.url, {
        signal, storageScope: 'douyin-hotlist', persistVideo: true, needTranscript: false
      })
    }
    if (signal.aborted || !ready[row.key]?.mediaUrl) throw new Error()
    const playlist = clips.value.filter(c => ready[c.key]?.mediaUrl)
    const index = playlist.findIndex(c => c.key === row.key)
    if (index >= 0 && active) feed.value = { index, items: playlist.map(c => hotlistClip(c.row, c.rank, ready[c.key])) }
  } catch {
    if (playingRequest === ctrl) failed.value = row
  } finally {
    clearTimeout(timeout)
    if (playingRequest === ctrl) cancelPlay()
  }
}
function reset() {
  sequence++
  cancelPlay()
  feed.value = null
  failed.value = null
  snapshot.value = null
  unavailable.value = {}
}
// Stay aligned to the wall clock even if this tab slept through the change.
function syncDayClock() {
  clearTimeout(clock)
  if (!active || document.hidden) return
  now.value = new Date()
  clock = setTimeout(syncDayClock, 60000 - (now.value.getTime() % 60000))
}
function deactivate() {
  active = false
  clearTimeout(clock)
  document.removeEventListener('visibilitychange', syncDayClock)
  reset()
}
onActivated(() => {
  active = true
  document.addEventListener('visibilitychange', syncDayClock)
  syncDayClock()
  load()
})
watch([() => props.currentUser?.id, canReadHotlist], () => { reset(); load() })
onDeactivated(deactivate)
onBeforeUnmount(deactivate)
</script>

<style scoped src="./home.css"></style>
