<template>
  <dialog ref="dialog" class="uw-dialog uw-player" aria-label="查看样片" @cancel.prevent="close" @click.self="close">
    <div v-if="row" class="uw-player-box">
      <header class="uw-row">
        <span class="uw-kicker">{{ row.platform==='bilibili'?'哔哩哔哩':'抖音' }} · 原片</span>
        <a :href="row.url" target="_blank" rel="noreferrer" class="uw-plain uw-right">打开原片 <ExternalLink :size="14"/></a>
        <button class="uw-icon" aria-label="关闭播放" @click="close"><X/></button>
      </header>
      <div class="uw-screen">
        <video v-if="src&&!error" ref="video" :src="src" :poster="poster" controls autoplay playsinline preload="metadata"
          @error="error='浏览器无法播放这个文件，可以重试或打开原片。'"></video>
        <div v-else-if="error" class="uw-player-status" role="alert">
          <CircleAlert :size="26"/>{{ error }}
          <div class="uw-row"><button class="uw-btn" @click="open(row,true)">重新加载</button><a :href="row.url" target="_blank" rel="noreferrer" class="uw-btn">打开原片</a></div>
        </div>
        <div v-else class="uw-player-status" role="status"><LoaderCircle class="uw-spin" :size="28"/>{{ stage }}</div>
      </div>
      <footer>
        <span v-if="row.author" class="uw-small">@{{ row.author }}</span>
        <strong>{{ row.title }}</strong>
        <div class="uw-row">
          <span v-for="stat of referenceStats(row)" :key="stat.key" class="uw-small">{{ stat.name }} {{ stat.value }}</span>
          <button v-if="canChoose" class="uw-btn is-primary uw-right" :disabled="busy" @click="choose">参考这条 <ArrowUpRight :size="15"/></button>
        </div>
      </footer>
    </div>
  </dialog>
</template>

<script setup>
import { nextTick, onBeforeUnmount, ref, shallowRef } from 'vue'
import { ArrowUpRight, CircleAlert, ExternalLink, LoaderCircle, X } from 'lucide-vue-next'
import { checkVideoMediaPreviewCache, createVideoMediaPreview } from '../../../api/tools'
import { referenceStats } from '../../tools/references.mjs'
import { videoLink } from './model.mjs'
import { serviceError } from './authoring.mjs'
defineProps({canChoose:Boolean,busy:Boolean})
const emit=defineEmits(['choose'])
const dialog=ref(null),video=ref(null),row=shallowRef(null),src=ref(''),poster=ref(''),error=ref(''),stage=ref('')
let controller
function stop(){
  controller?.abort()
  video.value?.pause()
  if(video.value){video.value.removeAttribute('src');video.value.load()}
  src.value='';poster.value='';error.value=''
}
function close(){stop();dialog.value?.close();row.value=null}
async function open(sample,force=false){
  const platform=sample.platform||'douyin',url=videoLink(sample.url,platform)
  if(!url)return
  stop()
  const current=controller=new AbortController()
  const {signal}=current,storageScope='douyin-hotlist'
  row.value=sample;stage.value='正在查找已缓存的视频'
  await nextTick()
  if(signal.aborted)return
  if(!dialog.value.open)dialog.value.showModal()
  try {
    let media
    if(!force){
      try{
        const result=await checkVideoMediaPreviewCache([{platform,url}],storageScope,{signal})
        media=result?.items?.[`${platform}|${url}`]
      }catch(err){if(err?.status===403||err?.status===401)throw err}
    }
    if(signal.aborted)return
    if(!media?.mediaUrl){
      stage.value='正在准备原片，可以先打开平台链接'
      media=await createVideoMediaPreview(platform,url,{signal,storageScope,persistVideo:true,needTranscript:false})
    }
    if(signal.aborted)return
    if(!media?.mediaUrl)throw new Error('暂时没拿到可播放的文件，仍可打开原片。')
    poster.value=media.coverUrl||'';src.value=media.mediaUrl
  }catch(err){if(!signal.aborted)error.value=serviceError(err,'原片加载失败，请重试或在平台中打开。')}
}
function choose(){const selected=row.value;close();emit('choose',selected)}
onBeforeUnmount(close)
defineExpose({open,close})
</script>

<style scoped>
.uw-player{width:min(780px,88vw);max-height:92dvh}
.uw-player-box>header,.uw-player-box>footer{padding:12px 20px}
.uw-player-box>footer{display:grid;gap:7px;font-size:14px;line-height:1.55}
.uw-player-box>footer strong{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.uw-screen{display:grid;place-items:center;background:#14131a;color:#fcfbff;height:clamp(200px,58dvh,710px);overflow:hidden}
.uw-screen video{width:100%;height:100%;min-height:0;object-fit:contain}
.uw-player-status{display:grid;justify-items:center;gap:16px;font-size:14px;padding:20px}
.uw-player-status .uw-btn{color:var(--text)}
</style>
