<template>
  <section class="artwork-gallery">
    <header class="artwork-top">
      <div>
        <h2>{{ heading }}</h2>
        <p>{{ subtitle }}</p>
      </div>
      <div class="artwork-actions">
        <label>
          <Search :size="16"/>
          <input v-model="query" type="search" :placeholder="isAsset ? '在已加载素材中搜索' : '在已加载作品中搜索'" aria-label="搜索当前列表"/>
        </label>
        <button type="button" :disabled="loading" @click="refresh"><RefreshCw :size="15"/>刷新</button>
      </div>
    </header>
    <div class="artwork-filters">
      <div role="group" aria-label="作品范围">
        <button v-if="isPersonal" type="button" :aria-pressed="onlyFavorites" @click="onlyFavorites=true">
          <Heart :size="15"/>我的收藏 <span>{{ favorites.length }}</span>
        </button>
        <button type="button" :aria-pressed="!onlyFavorites" @click="onlyFavorites=false">
          <Images :size="15"/>{{ isPersonal ? '生成记录' : isAsset ? '全部素材' : '全部作品' }} <span>{{ total }}</span>
        </button>
        <button v-if="!isPersonal" type="button" :aria-pressed="onlyFavorites" @click="onlyFavorites=true">
          <Heart :size="15"/>只看收藏
        </button>
      </div>
      <span v-if="query.trim()" role="status">当前匹配 {{ rows.length }} 项</span>
      <span v-else>已显示 {{ rows.length }} 项</span>
    </div>
    <div class="artwork-scroll" ref="scrollArea">
      <div v-if="rows.length" class="artwork-grid">
        <article v-for="entry in rows" :key="entry.id" class="artwork" draggable="true"
          @dragstart="$emit('drag', $event, entry)"
          @contextmenu.prevent.stop="$emit('menu', $event, {type:kind,id:entry.id,url:entry.result_url})">
          <div class="artwork-picture">
            <button type="button" class="view-art" :aria-label="'预览' + caption(entry)" @click="$emit('preview', entry)">
              <img v-if="image(entry)" :src="image(entry)" alt="" loading="lazy" decoding="async" draggable="false"/>
              <ImageOff v-else :size="26"/>
            </button>
            <button type="button" class="favorite-art" :aria-pressed="isFavorite(kind,entry.id)"
              :aria-label="isFavorite(kind,entry.id) ? '取消收藏' : '收藏'" :title="isFavorite(kind,entry.id) ? '取消收藏' : '收藏'"
              @click="$emit('favorite', kind, entry.id)">
              <Heart :size="16" :fill="isFavorite(kind,entry.id) ? 'currentColor' : 'none'"/>
            </button>
          </div>
          <div class="artwork-caption">
            <strong :title="caption(entry)">{{ caption(entry) }}</strong>
            <small>{{ info(entry) }}</small>
          </div>
          <div class="artwork-tools">
            <button type="button" class="reference-art" :disabled="busy" @click="$emit('reference',entry)">
              <ImagePlus :size="15"/>加入参考
            </button>
            <button v-if="isAsset" type="button" :disabled="busy" @click="$emit('canvas',entry)">放入画布</button>
            <button v-else-if="entry.prompt" type="button" @click="$emit('copy',entry.prompt)">复制描述</button>
            <button type="button" class="download-art" title="下载" aria-label="下载" @click="$emit('download',entry)">
              <Download :size="16"/>
            </button>
          </div>
        </article>
      </div>
      <div v-else class="no-art">
        <component :is="onlyFavorites ? Heart : Images" :size="34" :stroke-width="1.6" />
        <strong>{{ query.trim() ? '当前列表里没有匹配项' : onlyFavorites ? '还没有收藏' : isAsset ? '素材库还是空的' : '这里还没有作品' }}</strong>
        <p>{{ query.trim() ? '可以换个关键词，或加载更多后再查找。' : onlyFavorites ? '点击图片右上角的爱心，即可在这里找到它。' : isAsset ? '上传和引用过的原始图片都会保存在这里。' : '图片生成完成后，可以在这里查看。' }}</p>
        <button v-if="query.trim()" type="button" @click="query=''">清空搜索</button>
        <button v-else-if="onlyFavorites" type="button" @click="onlyFavorites=false">{{ isPersonal ? '查看生成记录' : '查看全部' }}</button>
        <button v-else-if="!isTeam" type="button" @click="$emit('create')">{{ isAsset ? '去添加素材' : '去创作' }}</button>
      </div>
      <div class="artwork-more" v-if="hasMore || moreTeam">
        <button type="button" v-if="hasMore" :disabled="loading" @click="more(section)">{{ loading ? '正在加载…' : (moreTeam ? '加载更多个人作品' : '加载更多') }}</button>
        <button type="button" v-if="moreTeam" :disabled="loading" @click="more('team')">加载更多团队作品</button>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { Download, Heart, ImageOff, ImagePlus, Images, RefreshCw, Search } from 'lucide-vue-next'
import { normalizeImageUrl } from '../../api/imagegen'
import { filterArtwork } from './creationStarters.mjs'
import { T2I_MODEL_OPTIONS } from './constants'

const props = defineProps({
  section: { type: String, required: true },
  entries: { type: Array, required: true },
  total: { type: Number, required: true },
  busy: Boolean,
  favorites: { type: Array, required: true },
  hasMoreTeam: Boolean,
  isFavorite: { type: Function, required: true },
  load: { type: Function, required: true }
})
defineEmits(['reference','preview','drag','favorite','canvas','copy','download','menu','create'])
const isAsset = computed(() => props.section === 'materials')
const isPersonal = computed(() => props.section === 'gallery')
const isTeam = computed(() => props.section === 'team')
const kind = computed(() => isAsset.value ? 'asset' : 'history')
const heading = computed(() => isAsset.value ? '素材库' : isPersonal.value ? '我的作品' : '团队作品')
const onlyFavorites = ref(isPersonal.value)
const loading = ref(false)
const query = ref('')
const scrollArea = ref(null)
const hasMore = computed(() => props.entries.length < props.total)
const moreTeam = computed(() => isPersonal.value && onlyFavorites.value && props.hasMoreTeam)
const subtitle = computed(() => {
  if (isAsset.value) return '上传和引用过的图片都可以再次使用。'
  if (isTeam.value) return '引用团队作品时，会在你的私人素材库保存一份副本。'
  return onlyFavorites.value ? '你收藏的个人作品和团队作品。' : '从过去生成的图片中挑选参考图，或复制描述继续创作。'
})
const rows = computed(() => {
  let items = props.entries
  if (onlyFavorites.value) {
    items = isPersonal.value ? props.favorites : items.filter(item => props.isFavorite(kind.value, item.id))
  }
  return filterArtwork(items,query.value)
})
watch([query, onlyFavorites], () => { if (scrollArea.value) scrollArea.value.scrollTop = 0 })
function caption(entry) {
  return isAsset.value ? entry.name || '未命名素材' : entry.prompt || '未命名作品'
}
function image(entry) {
  return isAsset.value ? entry.thumbnail : normalizeImageUrl(entry.result_url)
}
function info(entry) {
  if (isAsset.value) return entry.width && entry.height ? entry.width + ' × ' + entry.height : '图片素材'
  const model = T2I_MODEL_OPTIONS.find(option => option.value === entry.model)?.label || entry.model
  const name = entry._team ? entry.username || '团队成员' : null
  return [name, model, entry.ratio, entry.resolution].filter(Boolean).join(' · ')
}
async function refresh() {
  if (loading.value) return
  loading.value = true
  try {
    await Promise.all([props.load(props.section, false), isPersonal.value && onlyFavorites.value && props.load('team', false)])
  } finally { loading.value = false }
}
async function more(section) {
  if (loading.value) return
  loading.value = true
  try { await props.load(section, true) } finally { loading.value = false }
}
</script>
<style scoped src="./artwork-gallery.css"></style>
