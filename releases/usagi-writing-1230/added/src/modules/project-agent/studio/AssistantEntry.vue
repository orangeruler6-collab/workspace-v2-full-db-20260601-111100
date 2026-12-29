<template>
  <a class="uw-btn uw-open-window" :href="destination" target="_blank" rel="noopener" title="独立打开乌萨奇助手"
    aria-label="独立打开乌萨奇助手" @click="openWindow"><ArrowUpRight/><span>独立打开</span></a>
  <dialog class="uw-invite" ref="intro" aria-labelledby="uw-invite-title" @cancel.prevent="close" @click.self="close">
    <section>
      <div class="invite-art">
        <img alt="" :src="art" />
        <button class="uw-icon" aria-label="关闭推荐" @click="close"><X/></button>
      </div>
      <div class="invite-body">
        <h2 id="uw-invite-title">给创作多一点空间</h2>
        <p>推荐用独立窗口打开乌萨奇助手。工作台留在这里，你可以一边查数据，一边看参考视频、改大纲。</p>
        <a :href="destination" target="_blank" rel="noopener" class="uw-btn invite-start" @click="openWindow">
          <ExternalLink/>在新标签页打开助手
        </a>
        <button class="uw-plain" type="button" @click="close">留在工作台使用</button>
      </div>
    </section>
  </dialog>
</template>

<script setup>
import { ref, computed, nextTick, onMounted, onDeactivated } from 'vue'
import { ArrowUpRight, ExternalLink, X } from 'lucide-vue-next'
import spring from '../../../assets/workspace/spring-assistant.webp'
import orchard from '../../../assets/workspace/assistant-orchard.webp'
import meadow from '../../../assets/workspace/assistant-meadow.webp'
import stars from '../../../assets/workspace/assistant-violet.webp'

const props=defineProps({user:Object,theme:String,mode:String,kind:String,flush:Function})
const intro=ref(null)
const art=computed(()=>({apple:spring,usagi:orchard,violet:stars})[props.theme] || meadow)
const destination=computed(()=>props.mode==='work'?'/assistant?work='+encodeURIComponent(props.kind):'/assistant')
const seenKey=computed(()=>'usagi:assistant:invite:v1:'+String(props.user?.id||props.user?.username||'local'))
function close(){
  if(intro.value?.open)intro.value.close()
  try{ localStorage.setItem(seenKey.value,'1') }catch{}
}
function openWindow(){
  props.flush?.()
  close()
}
onMounted(async()=>{
  await nextTick()
  try { if(localStorage.getItem(seenKey.value)==='1')return }catch{}
  if(intro.value?.isConnected&&!intro.value.open)intro.value.showModal()
})
onDeactivated(()=>intro.value?.close())
</script>

<style scoped>
.uw-invite { margin:auto; padding:0; width:min(448px,90vw); max-height:90dvh; overflow:auto; color:var(--text); background:var(--surface); border:1px solid var(--border); border-radius:24px; box-shadow:0 24px 100px #150e2038; }
.uw-invite::backdrop { background:rgba(18,24,31,.46); backdrop-filter:blur(5px); }
.invite-art { position:relative; display:grid; justify-items:center; background:linear-gradient(180deg,var(--surface2),var(--surface)); }
.invite-art img { width:100%; height:174px; object-fit:cover; object-position:center 46%; }
.invite-art .uw-icon { position:absolute; right:14px; top:14px; background:var(--surface); border-radius:50%; width:32px; height:32px; }
.invite-body { display:flex; flex-direction:column; gap:13px; padding:24px 34px 22px; align-items:center; text-align:center; }
.invite-body h2 { font-size:23px; font-weight:680; margin:0; }
.invite-body p { font-size:14px; line-height:1.8; color:var(--text-dim); margin:0 0 6px; text-wrap:pretty; }
.uw-invite a.invite-start { width:100%; justify-content:center; height:44px; color:var(--primary-contrast,white); background:var(--primary); border-radius:12px; font-size:15px; text-decoration:none; }
.uw-invite .uw-plain { padding:6px 12px; font-size:14px; }
.uw-open-window { text-decoration:none; white-space:nowrap; flex-shrink:0; }
@media(max-width:1330px){.uw-open-window span{display:none}}
</style>
