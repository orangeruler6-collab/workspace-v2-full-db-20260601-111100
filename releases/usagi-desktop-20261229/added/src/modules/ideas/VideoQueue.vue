<template>
  <section v-if="items.length > 1" class="play-queue" aria-label="播放列表">
    <div class="queue-heading">
      <h3><ListVideo :size="17" /> 播放列表 <span>{{ items.length }}</span></h3>
      <button v-if="sameAuthor.length > 1 && sameAuthor.length < items.length" type="button"
        :aria-pressed="authorOnly" @click="authorOnly = !authorOnly">
        {{ authorOnly ? '查看全部' : '只看该作者' }}
      </button>
    </div>
    <div ref="list" class="queue-list" @wheel.stop>
      <button v-for="entry in visible" :key="entry.key" type="button" class="queue-entry"
        :aria-current="entry.index === index ? 'true' : undefined" :title="entry.item.video_title"
        @click="emit('pick', entry.index)">
        <span class="queue-number">
          <AudioLines v-if="entry.index === index" :size="17" aria-label="当前视频" />
          <template v-else>{{ String(entry.item.rank || entry.index + 1).padStart(2, '0') }}</template>
        </span>
        <span class="queue-preview">
          <ImagePlay v-if="!entry.item.coverUrl || failed[entry.key]" :size="19" />
          <img v-else :src="entry.item.coverUrl" alt="" loading="lazy" @error="failed[entry.key] = true" />
        </span>
        <span class="queue-copy">
          <strong>{{ entry.item.video_title || '视频素材' }}</strong>
          <small v-if="entry.byline">{{ entry.byline }}</small>
        </span>
      </button>
    </div>
  </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { AudioLines, ImagePlay, ListVideo } from 'lucide-vue-next'
import { mediaIdentity } from './playback.mjs'

const props = defineProps({ items: { type: Array, required: true }, index: { type: Number, required: true } })
const emit = defineEmits(['pick'])
const list = ref(null)
const failed = ref({})
const authorOnly = ref(false)
const rows = computed(() => props.items.map((item, index) => ({
  item, index, key: mediaIdentity(item),
  byline: item.sourceAuthorName || item.display_user_name || item.sourceLabel
})))
const author = computed(() => props.items[props.index]?.sourceAuthorName)
const sameAuthor = computed(() => author.value ? rows.value.filter(row =>
  row.item.sourceAuthorName === author.value && row.item.platform === props.items[props.index]?.platform
) : [])
const visible = computed(() => authorOnly.value ? sameAuthor.value : rows.value)
watch(author, () => { authorOnly.value = false })

// Scroll only the queue. scrollIntoView would also move the surrounding page.
watch([list, visible, () => props.index], () => {
  const root = list.value
  const active = root?.querySelector('[aria-current="true"]')
  if (!active) return
  const y = active.offsetTop
  if (y < root.scrollTop || y + active.offsetHeight > root.scrollTop + root.clientHeight) {
    root.scrollTop = Math.max(0, y - root.clientHeight / 3)
  }
}, { flush: 'post' })
</script>

<style scoped>
.play-queue { display: flex; flex-direction: column; min-height: 158px; flex: 1; border-top: 1px solid var(--feed-line); }
.queue-heading, h3 { display: flex; align-items: center; gap: 8px; }
.queue-heading { padding: 18px 22px 12px; justify-content: space-between; }
h3 { font-size: 15px; color: var(--feed-ink); font-weight: 650; margin: 0; }
h3 span { font-weight: 500; color: var(--feed-dim); font-size: 13px; }
button { color: var(--feed-ink); font: inherit; cursor: pointer; border: 0; background: transparent; }
.queue-heading button { color: var(--feed-accent); font-size: 13px; }
.queue-list { position: relative; flex: 1; min-height: 0; padding: 0 12px 12px; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; }
.queue-entry { display: grid; grid-template-columns: 20px 75px 1fr; gap: 10px; width: 100%; padding: 9px 10px; border-radius: 10px; text-align: left; align-items: center; transition: background-color 160ms; }
.queue-entry:hover { background: var(--feed-hover); }
.queue-entry[aria-current] { background: var(--feed-tint); }
.queue-number { display: grid; place-items: center; font-size: 12px; font-weight: 550; color: var(--feed-dim); font-variant-numeric: tabular-nums; }
.queue-preview { height: 52px; border-radius: 6px; display: grid; place-items: center; overflow: hidden; color: var(--feed-dim); background: var(--feed-hover); }
.queue-preview img { width: 100%; height: 100%; min-height: 0; object-fit: cover; }
.queue-copy { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.queue-copy strong { font-weight: 550; font-size: 14px; line-height: 1.45; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; }
.queue-entry[aria-current] .queue-copy strong, .queue-entry[aria-current] .queue-number { color: var(--feed-accent); }
.queue-copy small { color: var(--feed-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; }
@media (max-width: 760px), (max-height: 620px) {
  .play-queue { flex: none; }
  .queue-list { overflow: visible; }
  .queue-heading { padding-block: 13px 8px; }
}
</style>
