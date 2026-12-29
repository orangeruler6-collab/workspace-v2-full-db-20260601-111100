<template>
  <dialog ref="dialog" class="uw-dialog uw-ui studio-access" aria-label="扫码中心" @cancel.prevent="close" @click.self="close">
    <section>
      <header class="uw-row"><span class="uw-spark"><ScanQrCode/></span><h2>扫码中心</h2><button class="uw-icon uw-right" aria-label="关闭扫码中心" @click="close"><X/></button></header>
      <nav aria-label="授权平台"><button v-for="item of platforms" :key="item.id" :aria-pressed="platform===item.id" @click="select(item.id)">{{ item.label }}</button></nav>
      <div class="access-middle">
        <img v-if="session.qr&&session.status==='pending'" :src="session.qr" :alt="label+'授权二维码'" width="198" height="198"/>
        <div v-else class="access-placeholder"><CircleCheck v-if="authorized"/><LoaderCircle v-else-if="waiting" class="uw-spin"/><QrCode v-else/></div>
        <strong role="status">{{ status }}</strong>
        <p v-if="session.status==='pending'">{{ platform==='feishu'?'请使用飞书扫码，在手机上确认授权。':'请用企业微信扫码，按提示接入有文档权限的机器人。' }}</p>
        <p v-else-if="platform==='feishu'">使用你的飞书身份，读取你发到项目中的文档、知识库页面和表格。</p>
        <p v-else>使用企微机器人读取分享给它的文档。请确认该机器人有权查看客户 Brief。</p>
        <a v-if="session.verificationUrl&&session.status==='pending'" class="uw-plain" :href="session.verificationUrl" target="_blank" rel="noreferrer">在新窗口授权 <ExternalLink/></a>
        <div class="uw-row uw-wrap">
          <button v-if="pending" class="uw-btn" @click="select(platform,true)">取消扫码</button>
          <button v-if="!waiting||session.status==='pending'" class="uw-btn" :class="{'is-primary':!authorized}" @click="start"><RefreshCw v-if="pending||authorized"/><ScanLine v-else/>{{ pending?'刷新二维码':authorized?'重新授权':'获取二维码' }}</button>
          <button v-if="authorized" class="uw-btn is-primary" @click="close">完成</button>
        </div>
      </div>
      <footer><LockKeyhole :size="14"/>授权仅供当前工作台账号使用。授权后可回到对话重试失败的文档。</footer>
    </section>
  </dialog>
</template>
<script setup>
import { computed,onBeforeUnmount,onDeactivated,ref } from 'vue'
import { CircleCheck,ExternalLink,LoaderCircle,LockKeyhole,QrCode,RefreshCw,ScanLine,ScanQrCode,X } from 'lucide-vue-next'
import { assistantRequest } from './service'
const props=defineProps({valid:Function})
const platforms=[{id:'feishu',label:'飞书'},{id:'wecom',label:'企业微信'}]
const dialog=ref(null),platform=ref('feishu'),session=ref({})
const label=computed(()=>platforms.find(i=>i.id===platform.value)?.label)
const pending=computed(()=>['starting','pending'].includes(session.value.status))
const waiting=computed(()=>pending.value||session.value.status==='checking')
const authorized=computed(()=>session.value.status==='authorized')
const status=computed(()=>({authorized:label.value+'已授权',pending:session.value.qr?'等待扫码':'正在生成二维码…',checking:'正在核对授权状态…',starting:'正在生成二维码…',failed:'授权未完成，可重试或直接导入文件',expired:'二维码已过期',error:'暂时无法连接授权服务',idle:label.value+'尚未授权'})[session.value.status]||'准备授权')
let timer,epoch=0
const request=(platform,action,sessionId)=>assistantRequest('access',{platform,action,sessionId},AbortSignal.timeout(12000))
function cancel(){
  ++epoch;clearTimeout(timer)
  const id=session.value.sessionId
  if(id&&pending.value&&props.valid())request(platform.value,'cancel',id).catch(()=>{})
  session.value={}
}
async function check(action){
  const version=epoch,service=platform.value
  try{
    if(!props.valid())return
    const result=await request(service,action,session.value.sessionId)
    if(version!==epoch||!dialog.value?.open||!props.valid()){
      if(action==='start'&&result.sessionId&&props.valid())request(service,'cancel',result.sessionId).catch(()=>{})
      return
    }
    session.value=result
    if(pending.value)timer=setTimeout(()=>check('poll'),result.qr?2000:800)
  }catch{if(version===epoch){cancel();session.value={status:'error'}}}
}
function select(id,force=false){
  if(!force&&platform.value===id)return
  cancel();platform.value=id;session.value={status:'checking'};check('status')
}
function start(){cancel();session.value={status:'starting'};check('start')}
function open(){if(!dialog.value.open)dialog.value.showModal();select('feishu',true)}
function close(){cancel();dialog.value?.close()}
onBeforeUnmount(close);onDeactivated(close)
defineExpose({open,close})
</script>
<style scoped>
.studio-access{width:438px}
.studio-access section{padding:23px;display:grid;gap:19px}
.studio-access h2{margin:0;font-size:18px}
.studio-access nav{display:flex;gap:4px;background:var(--uw-soft);padding:4px;border-radius:12px}
.studio-access nav button{flex:1;height:34px;background:transparent;border:0;border-radius:9px;font:inherit;color:var(--text-dim);cursor:pointer}
.studio-access nav button[aria-pressed=true]{color:var(--uw-accent);background:var(--uw-bg);font-weight:620;box-shadow:0 1px 5px #12121210}
.access-middle{display:flex;align-items:center;flex-direction:column;gap:15px;min-height:255px;justify-content:center;text-align:center}
.access-middle strong{font-size:16px}.access-middle p{font-size:13px;max-width:305px;line-height:1.75;margin:-5px 0 0;color:var(--text-dim)}
.access-placeholder{display:grid;place-items:center;width:82px;height:82px;background:var(--uw-tint);color:var(--uw-accent);border-radius:25px}
.access-placeholder svg{width:38px;height:38px;stroke-width:1.65}
.studio-access img{border:6px solid white;border-radius:13px;object-fit:contain;background:white}
.studio-access footer{color:var(--uw-dim);border-top:1px solid var(--uw-line);padding-top:17px;display:flex;gap:8px;line-height:1.65;font-size:12px}
.studio-access footer svg{flex:none;margin-top:2px}
</style>
