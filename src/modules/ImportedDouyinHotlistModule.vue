<template>
  <section class="hotlist-page">
    <header class="hotlist-header">
      <div><span class="eyebrow">对标账号 · 近 3 天</span><h2>抖音热点榜</h2><p>从独立账号池聚合高互动视频，按热度、点赞和发布时间快速筛选。</p></div>
      <div class="actions">
        <button @click="managerOpen = true">管理账号</button>
        <button :disabled="loading" @click="loadAll">重新读取</button>
        <button class="primary" :disabled="refreshing || !accounts.length || selectedHistoryId" @click="refreshAll">{{ refreshing ? '抓取中…' : '刷新账号池' }}</button>
      </div>
    </header>

    <div class="platform-board-tabs" role="tablist" aria-label="视频热榜板块">
      <button
        v-for="board in platformBoards"
        :key="board.id"
        type="button"
        :class="{ active: selectedPlatform === board.id }"
        @click="selectPlatform(board.id)"
      >{{ board.label }} <b>{{ board.count }}</b></button>
    </div>

    <div class="time-toolbar">
      <div class="preset-group">
        <button v-for="option in timeOptions" :key="option.value" :class="{ active: timeRange === option.value && !selectedHistoryId }" @click="selectTimeRange(option.value)">{{ option.label }}</button>
      </div>
      <label class="history-picker">
        <span>历史批次</span>
        <select v-model="selectedHistoryId" @change="changeHistory">
          <option value="">实时数据</option>
          <option v-for="entry in historyEntries" :key="entry.id" :value="entry.id">{{ historyLabel(entry) }}</option>
        </select>
      </label>
    </div>

    <div v-if="message" class="notice">{{ message }}</div>
    <div v-if="error" class="error">{{ error }}</div>

    <div class="stats">
      <article><span>账号池</span><strong>{{ accounts.length }}</strong></article>
      <article><span>近 3 天视频</span><strong>{{ summary.recentVideoCount || items.length }}</strong></article>
      <article><span>榜单结果</span><strong>{{ visibleItems.length }}</strong></article>
      <article><span>{{ selectedHistoryId ? '历史采集时间' : '最近刷新' }}</span><strong class="time">{{ dateLabel(summary.lastRefreshedAt) }}</strong></article>
    </div>

    <div class="filters">
      <label>账号<select v-model="selectedAccountId"><option value="all">全部账号</option><option v-for="account in accounts" :key="account.id" :value="account.id">{{ account.name }}</option></select></label>
      <label>排序<select v-model="sortMode"><option value="heat">综合热度</option><option value="likes">点赞最高</option><option value="comments">评论最多</option><option value="saves">收藏转发</option><option value="recent">最新发布</option></select></label>
    </div>

    <div v-if="loading" class="empty">正在读取热榜数据…</div>
    <div v-else-if="!visibleItems.length" class="empty">暂无榜单数据，可在“管理账号”中添加账号并刷新。</div>
    <div v-else class="rank-list">
      <article v-for="(item,index) in visibleItems" :key="item.video?.id || `${item.account?.id}-${index}`" class="rank-card" :class="rankClass(index)">
        <div class="rank"><strong>{{ index + 1 }}</strong><span>热榜</span></div>
        <div class="video-main">
          <div class="video-line"><span class="avatar">{{ initial(item.account?.name) }}</span><div><h3>{{ item.video?.title || '未命名视频' }}</h3><p>{{ item.account?.name || '未知账号' }} · 发布于 {{ dateLabel(item.video?.publishedAt) }}</p></div></div>
          <div class="signal-row"><span>{{ item.signal || '互动表现较高' }}</span><b v-if="item.surge">{{ item.surge.label || '升温' }}</b></div>
        </div>
        <div class="metrics">
          <span><small>点赞</small><strong>{{ shortNumber(item.video?.stats?.likes) }}</strong></span>
          <span><small>评论</small><strong>{{ shortNumber(item.video?.stats?.comments) }}</strong></span>
          <span><small>收藏</small><strong>{{ shortNumber(item.video?.stats?.favorites) }}</strong></span>
          <span><small>转发</small><strong>{{ shortNumber(item.video?.stats?.shares) }}</strong></span>
        </div>
        <div class="heat"><small>热度</small><strong>{{ Math.round(Number(item.heatScore || 0)) }}</strong><i><em :style="{ width: `${heatWidth(item.heatScore)}%` }"></em></i></div>
        <a v-if="item.video?.url" :href="item.video.url" target="_blank" rel="noopener">查看</a>
      </article>
    </div>

    <div v-if="managerOpen" class="modal-backdrop" @click.self="managerOpen = false">
      <section class="manager">
        <header><div><span class="eyebrow">独立账号池</span><h3>管理热点账号</h3></div><button @click="managerOpen = false">×</button></header>
        <form @submit.prevent="addAccount"><input v-model="query" placeholder="账号名、主页链接或平台 ID" /><button class="primary" :disabled="adding || !query.trim()">{{ adding ? '添加中…' : '添加' }}</button></form>
        <div class="account-list"><article v-for="account in accounts" :key="account.id"><div><strong>{{ account.name }}</strong><span>近 3 天 {{ account.recentVideoCount || 0 }} 条 · 累计 {{ account.videoCount || 0 }} 条</span></div><button :disabled="removingId === account.id" @click="removeAccount(account)">移除</button></article></div>
      </section>
    </div>
  </section>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { addDouyinHotlistAccount, loadDouyinHotlist, loadDouyinHotlistHistory, loadDouyinHotlistHistorySnapshot, refreshDouyinHotlist, removeDouyinHotlistAccount } from '../api/styleWorkbench'

const snapshot=ref(null),loading=ref(false),refreshing=ref(false),adding=ref(false),removingId=ref(''),managerOpen=ref(false),query=ref(''),selectedAccountId=ref('all'),selectedPlatform=ref('douyin'),sortMode=ref('heat'),error=ref(''),message=ref('')
const timeOptions=[{value:'24h',label:'24h'},{value:'3d',label:'3天'},{value:'7d',label:'7天'},{value:'30d',label:'30天'}]
const timeRange=ref('3d'),historyEntries=ref([]),selectedHistoryId=ref('')
const items=computed(()=>snapshot.value?.items||[])
const allAccounts=computed(()=>{const stored=snapshot.value?.accounts||[];if(stored.length)return stored;const map=new Map();for(const item of items.value){const account=item.account;if(account?.id&&!map.has(account.id))map.set(account.id,{...account,recentVideoCount:0,videoCount:0})}return[...map.values()]})
const accounts=computed(()=>allAccounts.value.filter(account=>(account.platform||'douyin')===selectedPlatform.value))
const platformBoards=computed(()=>[
  {id:'douyin',label:'抖音热榜',count:allAccounts.value.filter(account=>(account.platform||'douyin')==='douyin').length},
  {id:'bilibili',label:'B站数码热榜',count:allAccounts.value.filter(account=>account.platform==='bilibili').length}
])
const summary=computed(()=>snapshot.value?.summary||{})
const visibleItems=computed(()=>items.value.filter(item=>(item.account?.platform||'douyin')===selectedPlatform.value).filter(item=>selectedAccountId.value==='all'||item.account?.id===selectedAccountId.value).sort((a,b)=>compare(a,b,sortMode.value)))
const maxHeat=computed(()=>Math.max(...visibleItems.value.map(item=>Number(item.heatScore||0)),1))
onMounted(async()=>{await Promise.all([loadAll(),loadHistory()])})
async function loadAll(){loading.value=true;error.value='';try{if(selectedHistoryId.value){snapshot.value=await loadDouyinHotlistHistorySnapshot(selectedHistoryId.value)}else{snapshot.value=await loadDouyinHotlist({window:timeRange.value})}}catch(e){error.value=e.message||'热榜读取失败'}finally{loading.value=false}}
async function loadHistory(){try{const data=await loadDouyinHotlistHistory(40);historyEntries.value=data.history||[]}catch(e){console.warn('[douyin-hotlist] history list failed',e)}}
async function refreshAll(){refreshing.value=true;error.value='';message.value=`后端已接收，正在抓取 ${accounts.value.length} 个账号…`;try{selectedHistoryId.value='';snapshot.value=await refreshDouyinHotlist({window:timeRange.value,limit:40,accountIds:accounts.value.map(account=>account.id)});const r=snapshot.value?.refresh;message.value=r?`已刷新 ${r.completed}/${r.requested} 个账号，并保存历史快照。`:'热榜已更新并留存。';await loadHistory()}catch(e){message.value='';error.value=e.message||'热榜刷新失败'}finally{refreshing.value=false}}
async function selectTimeRange(value){timeRange.value=value;selectedHistoryId.value='';await loadAll()}
async function changeHistory(){selectedAccountId.value='all';message.value=selectedHistoryId.value?'正在查看历史采集快照。':'';await loadAll()}
function historyLabel(entry){return `${dateLabel(entry.collected_at)} · ${entry.video_count||0}条`}
async function addAccount(){if(!query.value.trim())return;adding.value=true;error.value='';try{snapshot.value=await addDouyinHotlistAccount(query.value.trim(),selectedPlatform.value);query.value='';message.value='账号已加入当前热榜采集队列。'}catch(e){error.value=e.message||'账号添加失败'}finally{adding.value=false}}
function selectPlatform(platform){selectedPlatform.value=platform;selectedAccountId.value='all';selectedHistoryId.value=''}
async function removeAccount(account){if(!account?.id||!window.confirm(`从热点账号池移除“${account.name}”？`))return;removingId.value=account.id;try{snapshot.value=await removeDouyinHotlistAccount(account.id);if(selectedAccountId.value===account.id)selectedAccountId.value='all'}catch(e){error.value=e.message||'账号移除失败'}finally{removingId.value=''}}
function compare(a,b,mode){if(mode==='likes')return Number(b.video?.stats?.likes||0)-Number(a.video?.stats?.likes||0);if(mode==='comments')return Number(b.video?.stats?.comments||0)-Number(a.video?.stats?.comments||0);if(mode==='saves')return Number(b.video?.stats?.favorites||0)+Number(b.video?.stats?.shares||0)-Number(a.video?.stats?.favorites||0)-Number(a.video?.stats?.shares||0);if(mode==='recent')return Date.parse(b.video?.publishedAt||0)-Date.parse(a.video?.publishedAt||0);return Number(b.heatScore||0)-Number(a.heatScore||0)}
function shortNumber(value){const n=Number(value||0);return n>=10000?`${(n/10000).toFixed(1)}万`:Math.round(n).toLocaleString('zh-CN')}
function dateLabel(value){if(!value)return'未刷新';const d=new Date(value);return Number.isNaN(d.getTime())?'未刷新':d.toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})}
function initial(name){return String(name||'热').trim().slice(0,1)}
function heatWidth(value){return Math.max(5,Math.min(100,Math.round(Number(value||0)/maxHeat.value*100)))}
function rankClass(index){return index===0?'gold':index===1?'silver':index===2?'bronze':''}
</script>

<style scoped>
.hotlist-page{height:100%;overflow:auto;padding:24px;color:var(--text,#edeaf7);background:radial-gradient(circle at 15% 0,rgba(249,115,22,.09),transparent 30%),var(--bg,#090912)}.hotlist-header{display:flex;align-items:center;justify-content:space-between;gap:20px}.eyebrow{color:#fb923c;font-size:11px;font-weight:800;letter-spacing:.14em}.hotlist-header h2{font-size:28px;margin:6px 0}.hotlist-header p{margin:0;color:#928ba6;font-size:13px}.actions{display:flex;gap:8px}.actions button,.manager button{border:1px solid #332e43;border-radius:9px;padding:8px 11px;background:#171420;color:#c7c1d2;cursor:pointer}.actions .primary,.manager .primary{border-color:#ea580c;background:#ea580c;color:#fff;font-weight:800}.actions button:disabled,.manager button:disabled{opacity:.5}.notice,.error{margin-top:14px;padding:10px 12px;border-radius:9px;font-size:12px}.notice{background:rgba(34,197,94,.1);color:#86efac}.error{background:rgba(239,68,68,.1);color:#fca5a5}.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:11px;margin:22px 0}.stats article{padding:15px;border:1px solid #292638;border-radius:13px;background:#14121e}.stats span{display:block;color:#898295;font-size:10px}.stats strong{display:block;margin-top:6px;font-size:23px}.stats strong.time{font-size:14px;padding-top:6px}.filters{display:flex;justify-content:flex-end;gap:10px;margin-bottom:12px}.filters label{font-size:10px;color:#8f879a}.filters select{margin-left:6px;border:1px solid #302c40;border-radius:8px;padding:7px 9px;background:#15131e;color:#ddd8e8}.rank-list{display:grid;gap:9px}.rank-card{display:grid;grid-template-columns:54px minmax(220px,1fr) minmax(260px,.7fr) 100px auto;align-items:center;gap:14px;padding:14px;border:1px solid #292638;border-radius:13px;background:#14121e}.rank-card.gold{border-color:rgba(245,158,11,.42)}.rank-card.silver{border-color:rgba(148,163,184,.36)}.rank-card.bronze{border-color:rgba(180,83,9,.38)}.rank{display:flex;flex-direction:column;align-items:center;color:#9f98aa}.rank strong{font-size:20px}.rank span{font-size:9px}.gold .rank{color:#fbbf24}.video-line{display:flex;align-items:center;gap:10px}.avatar{display:grid;place-items:center;flex:0 0 34px;height:34px;border-radius:10px;background:linear-gradient(145deg,#f97316,#7c2d12);color:#fff;font-weight:900}.video-main h3{margin:0;font-size:13px;line-height:1.45}.video-main p{margin:4px 0 0;color:#827b90;font-size:10px}.signal-row{display:flex;gap:6px;margin-top:7px}.signal-row span,.signal-row b{padding:3px 6px;border-radius:5px;background:rgba(249,115,22,.09);color:#fdba74;font-size:9px}.signal-row b{background:rgba(239,68,68,.13);color:#fca5a5}.metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:7px}.metrics span{padding:7px;border-radius:8px;background:rgba(255,255,255,.025)}.metrics small,.metrics strong{display:block}.metrics small{color:#7f788c;font-size:8px}.metrics strong{margin-top:3px;font-size:11px}.heat small,.heat strong{display:block}.heat small{color:#827b90;font-size:9px}.heat strong{font-size:17px;color:#fb923c}.heat i{display:block;height:3px;margin-top:5px;border-radius:4px;background:#2a2635}.heat em{display:block;height:100%;border-radius:4px;background:linear-gradient(90deg,#f97316,#facc15)}.rank-card>a{color:#fdba74;font-size:11px;text-decoration:none}.empty{padding:60px;text-align:center;color:#817a8d;border:1px dashed #302c40;border-radius:14px}.modal-backdrop{position:fixed;inset:0;z-index:700;display:grid;place-items:center;padding:20px;background:rgba(0,0,0,.68);backdrop-filter:blur(5px)}.manager{width:min(620px,92vw);max-height:82vh;overflow:auto;padding:20px;border:1px solid #3a334a;border-radius:16px;background:#15121f;box-shadow:0 25px 70px rgba(0,0,0,.5)}.manager header{display:flex;justify-content:space-between;align-items:center}.manager h3{margin:5px 0}.manager form{display:flex;gap:8px;margin:14px 0}.manager input{flex:1;border:1px solid #332e43;border-radius:9px;padding:9px 11px;background:#0f0d16;color:#eee}.account-list{display:grid;gap:7px}.account-list article{display:flex;align-items:center;justify-content:space-between;padding:10px;border-radius:9px;background:rgba(255,255,255,.025)}.account-list strong,.account-list span{display:block}.account-list strong{font-size:12px}.account-list span{margin-top:3px;color:#827b90;font-size:9px}@media(max-width:1050px){.rank-card{grid-template-columns:45px 1fr 90px auto}.metrics{grid-column:2/-1}.stats{grid-template-columns:repeat(2,1fr)}}@media(max-width:760px){.hotlist-header{align-items:flex-start;flex-direction:column}.actions{flex-wrap:wrap}.rank-card{grid-template-columns:38px 1fr}.heat,.rank-card>a{grid-column:auto}.metrics{grid-column:1/-1}.filters{justify-content:flex-start;flex-wrap:wrap}}
/* The first version of this page was dark-only. These late overrides keep its
   surfaces and typography connected to the shared theme tokens. */
.hotlist-page {
  --hot-page: var(--page-bg, var(--bg, #090912));
  --hot-panel: var(--card-bg, var(--panel-bg, #14121e));
  --hot-panel-hover: var(--card-bg-hover, var(--row-bg-hover, var(--hot-panel)));
  --hot-row: var(--row-bg, var(--panel-bg-soft, var(--hot-panel)));
  --hot-control: var(--control-bg, var(--input-bg, var(--hot-panel)));
  --hot-border: var(--card-border, var(--border, #292638));
  --hot-border-strong: var(--border-mid, var(--input-border, var(--hot-border)));
  --hot-text: var(--text, #edeaf7);
  --hot-dim: var(--text-dim, #928ba6);
  --hot-muted: var(--text-muted, #827b90);
  --hot-accent: var(--accent, var(--primary, #f97316));
  color: var(--hot-text);
  background:
    radial-gradient(circle at 15% 0, color-mix(in srgb, var(--hot-accent) 10%, transparent), transparent 30%),
    var(--hot-page);
}
.hotlist-header p,
.stats span,
.filters label,
.rank,
.video-main p,
.metrics small,
.heat small,
.account-list span { color: var(--hot-muted); }
.actions button,
.manager button {
  border-color: var(--hot-border-strong);
  background: var(--hot-control);
  color: var(--hot-dim);
}
.actions button:hover,
.manager button:hover { background: var(--hot-panel-hover); color: var(--hot-text); }
.actions .primary,
.manager .primary { border-color: var(--hot-accent); background: var(--hot-accent); color: #fff; }
:global(:root[data-ui-style="usagi"]) .actions .primary,
:global(:root[data-ui-style="usagi"]) .manager .primary { color: var(--usagi-ink); }
.notice { background: var(--success-bg); color: var(--success-text); }
.error { background: var(--danger-bg); color: var(--danger-text); }
.stats article,
.rank-card {
  border-color: var(--hot-border);
  background: var(--hot-panel);
  box-shadow: var(--shadow-sm, none);
}
.rank-card:hover { border-color: var(--card-border-hover, var(--hot-border-strong)); background: var(--hot-panel-hover); }
.filters select,
.manager input {
  border-color: var(--input-border, var(--hot-border-strong));
  background: var(--input-bg, var(--hot-control));
  color: var(--hot-text);
}
.metrics span,
.account-list article { background: var(--hot-row); }
.signal-row span { background: color-mix(in srgb, var(--hot-accent) 11%, transparent); color: var(--hot-accent); }
.signal-row b { background: var(--danger-bg); color: var(--danger-text); }
.heat strong,
.rank-card > a,
.eyebrow { color: var(--hot-accent); }
.heat i { background: var(--progress-track, var(--hot-row)); }
.empty { color: var(--hot-muted); border-color: var(--hot-border-strong); }
.manager {
  border-color: var(--hot-border-strong);
  background: var(--modal-bg, var(--hot-panel));
  color: var(--hot-text);
  box-shadow: var(--shadow-lg, 0 25px 70px rgba(0,0,0,.35));
}
.time-toolbar{display:flex;align-items:center;gap:12px;margin-top:18px;padding:10px 12px;border:1px solid var(--hot-border);border-radius:12px;background:var(--hot-panel)}
.platform-board-tabs{display:flex;gap:8px;margin-top:18px}
.platform-board-tabs button{border:1px solid var(--hot-border-strong);border-radius:10px;padding:9px 13px;background:var(--hot-panel);color:var(--hot-muted);font-weight:700;cursor:pointer}
.platform-board-tabs button.active{border-color:var(--hot-accent);background:color-mix(in srgb,var(--hot-accent) 14%,var(--hot-panel));color:var(--hot-text)}
.platform-board-tabs b{display:inline-grid;min-width:18px;height:18px;margin-left:5px;place-items:center;border-radius:99px;background:var(--hot-row);font-size:10px}
.platform-board-tabs button.active b{background:var(--hot-accent);color:#fff}
.preset-group{display:flex;gap:5px;padding:3px;border-radius:9px;background:var(--hot-row)}
.preset-group button,.custom-range button{border:0;border-radius:7px;padding:6px 10px;background:transparent;color:var(--hot-muted);cursor:pointer}
.preset-group button.active{background:var(--hot-accent);color:#fff;font-weight:800;box-shadow:var(--shadow-sm,none)}
.custom-range{display:flex;align-items:center;gap:7px;color:var(--hot-muted);font-size:11px}
.custom-range input,.history-picker select{border:1px solid var(--input-border,var(--hot-border-strong));border-radius:8px;padding:6px 8px;background:var(--input-bg,var(--hot-control));color:var(--hot-text)}
.custom-range button{border:1px solid var(--hot-border-strong);background:var(--hot-control);color:var(--hot-text)}
.history-picker{display:flex;align-items:center;gap:7px;margin-left:auto;color:var(--hot-muted);font-size:10px}
.history-picker select{min-width:210px}
@media(max-width:900px){.time-toolbar{align-items:flex-start;flex-direction:column}.history-picker{margin-left:0}.preset-group{flex-wrap:wrap}}
</style>
