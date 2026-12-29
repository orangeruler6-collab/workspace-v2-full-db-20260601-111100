<template>
  <section v-if="active" class="selection-hall" aria-label="热榜选片">
    <div class="selection-main">
      <article class="selection-feature" @mouseenter="emit('prewarm', active.entry)" @mouseleave="emit('leave')">
        <div :key="active.id + active.cover" class="selection-still">
          <template v-if="usable(active)">
            <img class="selection-glow" alt="" :src="active.cover" referrerpolicy="no-referrer" />
            <img class="selection-poster" alt="" :src="active.cover" referrerpolicy="no-referrer" @error="failed.add(active.cover)" />
          </template>
          <Clapperboard v-else class="selection-placeholder" :size="130" :stroke-width="1.15" />
        </div>
        <div class="selection-caption">
          <header><span class="selection-rank">{{ number(active.rank) }}</span>
            <span v-if="active.signal" class="selection-signal"><TrendingUp :size="15" />{{ active.signal }}</span>
          </header>
          <div class="selection-summary">
            <h2><button type="button" :title="active.title" @click="play(active)">{{ active.title }}</button></h2>
            <div class="selection-by">
              <component :is="active.profile ? 'a' : 'span'" :href="active.profile || undefined" target="_blank" rel="noopener noreferrer">
                {{ active.author }}
              </component>
              <span>{{ active.platform }}</span><time>{{ active.date }}</time>
            </div>
            <dl>
              <div v-for="metric in active.stats" :key="metric.key">
                <dt>{{ metric.label }}</dt><dd>{{ metric.count }}</dd>
              </div>
            </dl>
          </div>
          <footer>
            <button class="selection-watch" type="button" :title="active.hint" @click="play(active)">
              <LoaderCircle v-if="active.busy" :size="17" class="selection-wait" />
              <Play v-else :size="15" fill="currentColor" />{{ active.busy ? '准备播放' : '播放视频' }}
            </button>
            <button class="selection-write" type="button" @click="emit('write',active.entry.item)">
              <PenLine :size="15" />带入写稿
            </button>
            <a v-if="active.url" :href="active.url" target="_blank" rel="noopener noreferrer">
              原视频<ExternalLink :size="14" />
            </a>
          </footer>
        </div>
        <button type="button" class="selection-open" :aria-label="'播放 ' + active.title" @click="play(active)"></button>
      </article>
      <div class="selection-queue">
        <header>
          <h3>上榜视频</h3>
          <span aria-live="polite">{{ number(active.rank) }} / {{ number(entries.length) }}</span>
          <button type="button" aria-label="上一条" :disabled="currentIndex === 0" @click="move(-1)"><ChevronLeft :size="16" /></button>
          <button type="button" aria-label="下一条" :disabled="currentIndex === entries.length - 1" @click="move(1)"><ChevronRight :size="16" /></button>
        </header>
        <div role="group" aria-label="选择视频" ref="tray" class="selection-tray" @keydown="queueKey">
          <div v-for="item in group" :key="item.id" class="selection-row" :class="{ current: item.id === active.id }"
            @mouseenter="emit('prewarm',item.entry)" @mouseleave="emit('leave')">
            <button type="button" class="selection-pick" :aria-pressed="active.id === item.id" @click="choose(item)">
              <b>{{ number(item.rank) }}</b>
              <span class="selection-thumb">
                <img v-if="usable(item)" :src="item.cover" referrerpolicy="no-referrer" alt="" @error="failed.add(item.cover)" />
                <Clapperboard v-else :size="17" />
              </span>
              <span class="selection-label">
                <strong :title="item.title">{{ item.title }}</strong>
                <small>{{ item.author }} · {{ item.stats[0].count }} {{ item.stats[0].label }}</small>
              </span>
            </button>
            <button type="button" class="selection-play" :aria-label="'直接播放第 ' + item.rank + ' 条'" @click="play(item)">
              <Play :size="13" fill="currentColor" />
            </button>
          </div>
        </div>
      </div>
    </div>
    <div v-if="otherGroup.length" class="selection-more" role="group" aria-label="更多可播放视频">
      <button v-for="item in otherGroup" :key="item.id" type="button" :title="'选中 ' + item.title"
        @click="preview(item)" @mouseenter="emit('prewarm',item.entry)" @mouseleave="emit('leave')">
        <span class="selection-thumb">
          <img v-if="usable(item)" alt="" :src="item.cover" referrerpolicy="no-referrer" @error="failed.add(item.cover)" />
          <Clapperboard v-else :size="25" />
          <b>{{ number(item.rank) }}</b>
          <span><component :is="item.stats[0].key === 'views' ? Eye : Heart" :size="13" />{{ item.stats[0].count }}</span>
        </span>
        <strong>{{ item.title }}</strong>
        <small>{{ item.author }}</small>
      </button>
    </div>
  </section>
</template>

<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { ChevronLeft, ChevronRight, Clapperboard, ExternalLink, Eye, Heart, LoaderCircle, PenLine, Play, TrendingUp } from 'lucide-vue-next'

const props = defineProps({ entries: { type: Array, required: true } })
const emit = defineEmits(['play','write','prewarm','leave'])
const selected = ref('')
const failed = reactive(new Set())
const currentIndex = computed(() => Math.max(0, props.entries.findIndex(item => item.id === selected.value)))
const active = computed(() => props.entries[currentIndex.value])
const group = computed(() => currentIndex.value < 5 ? props.entries.slice(0, 5) : props.entries.slice(5))
const otherGroup = computed(() => currentIndex.value < 5 ? props.entries.slice(5) : props.entries.slice(0, 5))
const usable = item => item.cover && !failed.has(item.cover)
const number = rank => String(rank).padStart(2, '0')
watch(() => props.entries.map(item => item.id).join('|'), () => { selected.value = '' })
function choose(item) {
  if (!item) return
  selected.value = item.id
  emit('prewarm', item.entry)
}
function move(delta) {
  choose(props.entries[currentIndex.value + delta])
}
function play(item) {
  selected.value = item.id
  emit('play', item.entry)
}
function preview(item) {
  choose(item)
  nextTick(() => {
    const parent = tray.value?.closest('.selection-hall')
    if (parent?.getBoundingClientRect().top < 0) parent.scrollIntoView({ block: 'nearest' })
    tray.value?.querySelector('.selection-pick[aria-pressed=true]')?.focus({preventScroll:true})
  })
}
const tray = ref(null)
function queueKey(event) {
  if (event.altKey || event.metaKey || event.ctrlKey) return
  const step = { ArrowUp: -1, ArrowDown: 1 }[event.key]
  if (!step) return
  event.preventDefault()
  const buttons = [...tray.value.querySelectorAll('.selection-pick')]
  const from = buttons.findIndex(b => b.closest('.selection-row').contains(event.target))
  const index = (currentIndex.value >= 5 ? 5 : 0) + from + step
  if (!props.entries[index]) return
  choose(props.entries[index])
  nextTick(() => tray.value?.querySelector('.selection-pick[aria-pressed=true]')?.focus())
}
</script>

<style scoped src="./hotlist-screen.css"></style>
