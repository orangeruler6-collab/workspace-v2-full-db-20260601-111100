<template>
  <section class="radar-page">
    <header class="hero">
      <div><h2>热点雷达</h2></div>
      <div class="hero-actions">
        <span class="snapshot-pill" :class="freshnessTone">{{ freshnessLabel }}</span>
        <button class="ghost-button" :disabled="busy" @click="loadData">读取快照</button>
        <button class="ghost-button diagnostics-toggle" :aria-expanded="showDiagnostics" @click="showDiagnostics = !showDiagnostics">{{ showDiagnostics ? '隐藏自检' : '采集自检' }}</button>
        <button class="primary-button" :disabled="busy" @click="refreshData">{{ refreshing ? '筛选中…' : '重新筛选' }}</button>
      </div>
    </header>

    <div v-if="error" class="notice error">{{ error }}</div>
    <div v-if="analysis.method === 'rules-fallback'" class="notice warning">本次模型细筛未完成，当前内容是兜底结果；请点击“重新筛选”。</div>

    <section class="pipeline">
      <template v-for="(stage, index) in stages" :key="stage.id">
        <article><span>0{{ index + 1 }}</span><div><small>{{ stage.label }}</small><strong>{{ stage.count || 0 }}</strong><p>{{ stage.note }}</p></div></article><i v-if="index < stages.length - 1">→</i>
      </template>
    </section>

    <section class="toolbar">
      <div class="board-tabs">
        <button v-for="tab in boardTabs" :key="tab.id" :class="{ active: board === tab.id }" @click="board = tab.id"><small>{{ tab.icon }}</small>{{ tab.label }}<span>{{ boardCount(tab.id) }}</span></button>
      </div>
      <input v-model.trim="keyword" placeholder="搜索选题、游戏、来源" />
    </section>

    <div class="grade-legend"><span>选题梯度</span><i v-for="item in gradeLegend" :key="item.label" :class="item.className"><b></b>{{ item.label }}</i></div>
    <div class="feedback-strip"><strong>人工方向盘</strong><span>吊爆了 {{ feedback.counts?.['吊爆了'] || 0 }}</span><span>还行 {{ feedback.counts?.['还行'] || 0 }}</span><span>不行 {{ feedback.counts?.['不行'] || 0 }}</span><em>{{ feedback.note || '前期评分只做温和加权，不会卡死选题。' }}</em></div>

    <section v-if="dailyReport" class="daily-report">
      <div class="report-art"><div class="art-placeholder"><span>USAGI</span><small>贴图预留位</small></div><strong>{{ dailyReport.title || '乌萨奇汇报' }}</strong><time>{{ reportDate }}</time></div>
      <div class="report-body">
        <span class="report-kicker">DAILY AI REPORT <b>✦</b></span><h3>{{ dailyReport.headline }}</h3><p>{{ dailyReport.overview }}</p>
        <div class="report-points"><div v-for="(line, index) in dailyReport.signals" :key="line"><b>0{{ index + 1 }}</b><span>{{ line }}</span></div></div>
        <div class="report-foot"><p><strong>今天的玩家情绪</strong>{{ dailyReport.communityMood }}</p><p><strong>明天继续蹲</strong>{{ (dailyReport.tomorrowWatch || []).join(' · ') || '等待下一轮采集' }}</p></div>
      </div>
    </section>

    <div v-if="loading" class="empty">正在读取选题池…</div>
    <div v-else-if="!filteredItems.length" class="empty">当前板块暂时没有已确认发布时间且在 3 天内的内容，下一轮会继续补采。</div>
    <div v-else class="ideas">
      <article v-for="item in filteredItems" :key="item.id" class="idea-card" :class="gradeClass(item.gradeLabel)">
        <div class="card-head">
          <strong class="grade-label"><i></i>{{ item.gradeLabel || '先看看' }}</strong><span class="board-label">{{ item.type || '游戏综合' }}</span><span>{{ item.source }}</span><span v-if="item.retainedFromPrevious">优质保留</span><time>{{ item.freshness }}</time>
        </div>
        <h3>{{ item.title }}</h3>
        <p class="summary">{{ item.summary }}</p>
        <p v-if="item.rawTitle && item.rawTitle !== item.title" class="raw-title">原始标题：{{ item.rawTitle }}</p>
        <div class="judgement-grid">
          <section><label>为什么热</label><p>{{ item.whyHot || '等待补充判断' }}</p></section>
          <section><label>评论方向</label><p>{{ item.commentDirection || '等待补充评论方向' }}</p></section>
          <section class="entry"><label>切入点</label><p>{{ item.entryPoint || '等待补充切入点' }}</p></section>
        </div>
        <div class="human-rating"><span>这条你觉得</span><button v-for="rating in ratings" :key="rating" type="button" :class="{ active: item.userRating === rating }" :disabled="ratingId === item.id" @click="rateItem(item, rating)">{{ ratingId === item.id && item.userRating !== rating ? '…' : rating }}</button></div>
        <div class="card-foot">
          <span v-if="item.coarseReason">粗筛理由：{{ item.coarseReason }}</span>
          <div class="card-actions">
            <a v-if="item.url" :href="item.url" target="_blank" rel="noopener noreferrer">原始证据 ↗</a>
            <button type="button" @click="openModule('workflow')">文案工作流</button>
            <button type="button" class="primary" @click="openModule('styleWriter')">对话写作</button>
          </div>
        </div>
      </article>
    </div>

    <details v-if="showDiagnostics" class="sources-panel" open>
      <summary><strong>信息源与采集健康度</strong><span>{{ runningScouts.length }}/{{ scouts.length }} 可用 · 首发 / 社区 / 核验分层</span></summary>
      <div class="source-grid">
        <a v-for="source in scouts" :key="source.id" :class="source.status" :href="source.url || undefined" target="_blank" rel="noopener noreferrer">
          <i></i><div><strong>{{ source.name }}</strong><span>{{ source.tier || '媒体核验源' }} · {{ source.error || source.scope }}</span></div><em>{{ source.itemCount || 0 }} 条</em>
        </a>
      </div>
      <p>网页新闻负责提供可读事实，赛事站点负责首发，玩家向媒体负责发现离谱事件。采集可以广，粗筛只保留有反差、争议、梗点或评论空间的内容；视频平台、X 与公众号不作为自动信息源。</p>
    </details>
  </section>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { loadHotspotRadar, rateHotspotRadar, refreshHotspotRadar } from '../api/hotspotRadar'

const props = defineProps({ currentUser: { type: Object, default: null } })

const loading = ref(false), refreshing = ref(false), error = ref(''), snapshot = ref(null), board = ref('all'), keyword = ref(''), ratingId = ref(''), showDiagnostics = ref(false)
const ratings = ['吊爆了', '还行', '不行']
const boardTabs = [
  { id: 'all', label: '全部板块', icon: '◫' }, { id: '赛事电竞', label: '赛事电竞', icon: '⚔' },
  { id: '官方官宣', label: '官方官宣', icon: '◆' }, { id: '突发运营', label: '突发运营', icon: '!' },
  { id: '娱乐破圈', label: '娱乐破圈', icon: '✦' }
]
const gradeMap = { top: '吊爆了', interesting: '有点东西', doable: '能做', okay: '还行', watch: '先看看' }
const gradeLegend = Object.entries(gradeMap).map(([className, label]) => ({ className, label }))
const items = computed(() => snapshot.value?.hotspots || [])
const scouts = computed(() => snapshot.value?.scouts || [])
const analysis = computed(() => snapshot.value?.analysis || {})
const dailyReport = computed(() => snapshot.value?.dailyReport || null)
const feedback = computed(() => snapshot.value?.feedback || { counts: {} })
const runningScouts = computed(() => scouts.value.filter(item => item.status === 'running'))
const stages = computed(() => analysis.value.stages || [
  { id: 'raw', label: '原始汇总', count: snapshot.value?.summary?.signalCount || 0, note: '保留网页原始证据' },
  { id: 'coarse', label: '模型粗筛', count: 0, note: '先剔除普通和无趣信息' },
  { id: 'fine', label: '模型细筛', count: analysis.value.fineCount ?? items.value.length, note: '为什么热、评论方向、切入点' },
  { id: 'selected', label: '编辑复核池', count: analysis.value.selectedCount ?? items.value.length, note: '按口语梯度复核' }
])
const filteredItems = computed(() => {
  const needle = keyword.value.toLowerCase()
  return items.value.filter(item => (board.value === 'all' || item.type === board.value) && (!needle || [item.title, item.summary, item.source, item.whyHot, item.commentDirection, item.entryPoint].filter(Boolean).join(' ').toLowerCase().includes(needle)))
})
const snapshotAgeDays = computed(() => { const time = Date.parse(snapshot.value?.generatedAt || ''); return Number.isFinite(time) ? Math.max(0, Math.floor((Date.now() - time) / 86400000)) : null })
const freshnessLabel = computed(() => !snapshot.value?.generatedAt ? '暂无筛选' : snapshotAgeDays.value === 0 ? `今日筛选 · ${new Date(snapshot.value.generatedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}` : `${snapshotAgeDays.value} 天前的结果`)
const freshnessTone = computed(() => snapshotAgeDays.value !== null && snapshotAgeDays.value > 1 ? 'stale' : 'fresh')
const reportDate = computed(() => snapshot.value?.generatedAt ? new Date(snapshot.value.generatedAt).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' }) : '今日')
const busy = computed(() => loading.value || refreshing.value)
const viewer = computed(() => ({
  userId: props.currentUser?.id || '',
  userName: props.currentUser?.display_name || props.currentUser?.real_name || props.currentUser?.username || ''
}))
onMounted(loadData)
async function loadData(){ loading.value=true; error.value=''; try{ snapshot.value=await loadHotspotRadar(viewer.value) }catch(err){ error.value=err.message||'读取失败' }finally{ loading.value=false } }
async function refreshData(){ refreshing.value=true; error.value=''; try{ snapshot.value=await refreshHotspotRadar(viewer.value) }catch(err){ error.value=err.message||'重新筛选失败' }finally{ refreshing.value=false } }
async function rateItem(item, rating){ ratingId.value=item.id; error.value=''; try{ const result=await rateHotspotRadar({ hotspotId:item.id, rating, ...viewer.value }); if(result.hotspots) snapshot.value.hotspots=result.hotspots; else item.userRating=rating; if(result.feedback) snapshot.value.feedback=result.feedback; if(result.summary) snapshot.value.summary=result.summary; if(result.analysis) snapshot.value.analysis=result.analysis }catch(err){ error.value=err.message||'评分保存失败' }finally{ ratingId.value='' } }
function boardCount(id){ return id === 'all' ? items.value.length : items.value.filter(item=>item.type===id).length }
function gradeClass(label){ return Object.keys(gradeMap).find(key=>gradeMap[key]===label)||'watch' }
function openModule(module){ window.dispatchEvent(new CustomEvent('usagi:navigate', { detail: { module } })) }
</script>

<style scoped>
.radar-page{--radar-panel:var(--card-bg);--radar-panel-hover:var(--card-bg-hover);--radar-soft:var(--panel-bg-soft);--radar-border:var(--card-border);--radar-border-hover:var(--card-border-hover);--radar-accent:var(--primary);--radar-accent-soft:var(--accent-soft);--radar-text:var(--text);--radar-dim:var(--text-dim);--radar-muted:var(--text-muted);height:100%;overflow:auto;padding:26px;color:var(--radar-text);background:radial-gradient(circle at 84% 0,color-mix(in srgb,var(--primary) 12%,transparent),transparent 35%),var(--page-bg)}.hero{display:flex;justify-content:space-between;align-items:flex-start;gap:24px}.eyebrow{color:var(--radar-accent);font-size:11px;font-weight:800;letter-spacing:.13em}.hero h2{margin:6px 0;font-size:29px}.hero p{margin:0;color:var(--radar-dim);font-size:13px}.hero-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap}.snapshot-pill,.primary-button,.ghost-button{border:1px solid var(--control-bg-hover);border-radius:999px;padding:8px 12px;font-size:11px}.snapshot-pill{color:var(--radar-accent);background:var(--radar-accent-soft)}.snapshot-pill.stale{color:var(--warning-text)}.primary-button,.ghost-button{cursor:pointer;font-weight:700}.primary-button{color:#fff;background:var(--primary-gradient);border-color:var(--primary)}.ghost-button{color:var(--radar-dim);background:var(--control-bg)}.primary-button:disabled,.ghost-button:disabled{opacity:.55}.notice{margin-top:14px;padding:11px 13px;border-radius:10px;font-size:12px}.notice.error{color:var(--danger-text);background:var(--danger-bg)}.notice.working{color:var(--radar-accent);background:var(--radar-accent-soft)}.notice.warning{color:var(--warning-text);background:var(--warning-bg)}
.pipeline{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:12px 0}.pipeline article{display:flex;align-items:center;gap:8px;min-width:0;padding:8px 10px;border:1px solid var(--radar-border);border-radius:10px;background:var(--radar-panel)}.pipeline article>span{display:grid;flex:0 0 auto;place-items:center;width:22px;height:22px;border-radius:7px;background:var(--radar-accent-soft);color:var(--radar-accent);font-size:8px;font-weight:800}.pipeline article>div{min-width:0}.pipeline small,.pipeline strong{display:inline}.pipeline small{color:var(--radar-dim);font-size:9px}.pipeline strong{margin-left:6px;color:var(--radar-text);font-size:15px}.pipeline p{margin:2px 0 0;overflow:hidden;color:var(--radar-muted);font-size:8px;line-height:1.25;text-overflow:ellipsis;white-space:nowrap}.pipeline>i{display:none}.toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px}.grade-tabs{display:flex;gap:6px;flex-wrap:wrap}.grade-tabs button,.toolbar input{border:1px solid var(--input-border);border-radius:999px;background:var(--input-bg);color:var(--radar-dim);padding:8px 11px;font-size:11px}.grade-tabs button{cursor:pointer}.grade-tabs button.active{color:white;border-color:var(--primary);background:var(--primary-gradient)}.grade-tabs span{margin-left:5px;opacity:.6}.toolbar input{width:220px;border-radius:9px}.ideas{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.idea-card{padding:17px;border:1px solid var(--radar-border);border-radius:16px;background:var(--radar-panel);box-shadow:var(--shadow)}.idea-card.top{border-color:color-mix(in srgb,#ec4899 50%,var(--radar-border));background:linear-gradient(145deg,color-mix(in srgb,#ec4899 8%,var(--radar-panel)),var(--radar-panel))}.idea-card.interesting{border-color:color-mix(in srgb,var(--primary) 48%,var(--radar-border))}.card-head{display:flex;align-items:center;gap:7px;color:var(--radar-muted);font-size:9px}.grade-label{padding:4px 8px;border-radius:999px;color:var(--radar-dim);background:var(--chip-bg);font-size:10px}.top .grade-label{color:#db2777;background:color-mix(in srgb,#ec4899 14%,transparent)}.interesting .grade-label{color:var(--radar-accent)}.doable .grade-label{color:#3b82f6;background:color-mix(in srgb,#3b82f6 12%,transparent)}.okay .grade-label{color:var(--success-text);background:var(--success-bg)}.watch .grade-label{color:var(--radar-muted);background:var(--chip-bg)}.card-head time{margin-left:auto}.idea-card h3{margin:10px 0 6px;font-size:17px;line-height:1.4}.summary{margin:0;color:var(--radar-dim);font-size:11px;line-height:1.65}.raw-title{margin:6px 0 0;color:var(--radar-muted);font-size:8px}.judgement-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px}.judgement-grid section{padding:10px;border-radius:10px;background:var(--row-bg)}.judgement-grid .entry{grid-column:1/-1;background:var(--radar-accent-soft)}.judgement-grid label{display:block;margin-bottom:5px;color:var(--radar-muted);font-size:9px;font-weight:800}.judgement-grid p{margin:0;color:var(--radar-dim);font-size:10px;line-height:1.55}.entry p{color:var(--radar-text);font-size:11px}.card-foot{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;margin-top:11px}.card-foot span{color:var(--radar-muted);font-size:8px}.card-foot a{flex:none;color:var(--radar-accent);font-size:9px;text-decoration:none}.empty{padding:60px;border:1px dashed var(--radar-border);border-radius:15px;text-align:center;color:var(--radar-muted);font-size:12px}
.sources-panel{margin-top:20px;padding:15px;border:1px solid var(--radar-border);border-radius:14px;background:var(--radar-panel)}.sources-panel>summary{display:flex;justify-content:space-between;cursor:pointer;color:var(--radar-dim);font-size:11px}.sources-panel>summary span{color:var(--radar-muted);font-weight:400}.source-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-top:13px}.source-grid a{display:grid;grid-template-columns:8px 1fr auto;align-items:center;gap:8px;padding:9px;border-radius:9px;background:var(--row-bg);color:inherit;text-decoration:none}.source-grid a:hover{background:var(--row-bg-hover)}.source-grid i{width:7px;height:7px;border-radius:50%;background:#64748b}.source-grid .running i{background:#22c55e}.source-grid .failed i{background:#ef4444}.source-grid strong,.source-grid span{display:block}.source-grid strong{font-size:10px}.source-grid span,.source-grid em{color:var(--radar-muted);font-size:8px;font-style:normal}.sources-panel>p{margin:12px 0 0;color:var(--radar-muted);font-size:9px}
.feedback-strip{display:flex;align-items:center;gap:8px;margin:-5px 0 13px;padding:9px 11px;border:1px solid var(--radar-border);border-radius:11px;background:var(--row-bg);font-size:9px}.feedback-strip strong{color:var(--radar-text)}.feedback-strip span{padding:3px 7px;border-radius:999px;background:var(--chip-bg);color:var(--radar-dim)}.feedback-strip em{margin-left:auto;color:var(--radar-muted);font-style:normal}.human-rating{display:flex;align-items:center;gap:5px;margin-top:10px;padding-top:9px;border-top:1px solid var(--divider)}.human-rating span{margin-right:3px;color:var(--radar-muted);font-size:9px}.human-rating button{border:1px solid var(--input-border);border-radius:999px;padding:5px 9px;background:var(--control-bg);color:var(--radar-dim);font-size:9px;cursor:pointer}.human-rating button:hover,.human-rating button.active{border-color:var(--primary);color:#fff;background:var(--primary-gradient)}.human-rating button:disabled{opacity:.55}
@media(max-width:1050px){.pipeline{grid-template-columns:1fr 1fr}.pipeline>i{display:none}.ideas{grid-template-columns:1fr}.source-grid{grid-template-columns:1fr 1fr}}@media(max-width:700px){.radar-page{padding:16px}.hero,.toolbar{flex-direction:column;align-items:flex-start}.pipeline,.source-grid{grid-template-columns:1fr}.toolbar input{width:calc(100% - 22px)}.judgement-grid{grid-template-columns:1fr}.judgement-grid .entry{grid-column:auto}}
.toolbar{margin-bottom:7px}.board-tabs{display:flex;padding:3px;border:1px solid var(--input-border);border-radius:11px;background:var(--control-bg);overflow:hidden}.board-tabs button{border:0;border-radius:8px;padding:8px 11px;background:transparent;color:var(--radar-muted);font-size:11px;cursor:pointer;white-space:nowrap}.board-tabs button+button{border-left:1px solid var(--divider)}.board-tabs button.active{color:var(--radar-text);background:var(--control-bg-hover);box-shadow:inset 0 0 0 1px var(--radar-border)}.board-tabs small{margin-right:6px;color:var(--radar-accent)}.board-tabs span{margin-left:5px;opacity:.48}.grade-legend{display:flex;align-items:center;gap:0;margin:0 0 12px;color:var(--radar-muted);font-size:9px}.grade-legend>span{margin-right:8px}.grade-legend i{display:flex;align-items:center;gap:4px;padding:2px 7px;border-left:1px solid var(--divider);font-style:normal}.grade-legend b,.grade-label i{display:inline-block;width:5px;height:5px;border-radius:50%;background:#78716c}.grade-legend .top b,.top .grade-label i{background:#ec4899}.grade-legend .interesting b,.interesting .grade-label i{background:var(--primary)}.grade-legend .doable b,.doable .grade-label i{background:#3b82f6}.grade-legend .okay b,.okay .grade-label i{background:#22c55e}.grade-label{display:inline-flex;align-items:center;gap:5px;padding:3px 7px;color:var(--radar-dim);background:var(--chip-bg);font-size:9px}.board-label{color:var(--radar-dim)}.idea-card{padding:15px;border-color:var(--radar-border);border-radius:14px;background:var(--radar-panel)}.idea-card:hover{border-color:var(--radar-border-hover);background:var(--radar-panel-hover)}.idea-card.top{border:1px solid var(--radar-border);border-left:3px solid #ec4899;background:var(--radar-panel)}.idea-card.interesting{border:1px solid var(--radar-border);border-left:3px solid var(--primary)}.idea-card.doable{border-left:3px solid #3b82f6}.idea-card.okay{border-left:3px solid #22c55e}.ideas{gap:10px}.judgement-grid{gap:7px;margin-top:10px}.judgement-grid section{padding:9px}.card-actions{display:flex;align-items:center;justify-content:flex-end;gap:6px;flex-wrap:wrap}.card-actions button{border:1px solid var(--input-border);border-radius:8px;padding:6px 8px;color:var(--radar-dim);background:var(--control-bg);font-size:9px;cursor:pointer}.card-actions button:hover{color:var(--radar-text);background:var(--control-bg-hover)}.card-actions button.primary{color:#fff;border-color:var(--primary);background:var(--primary-gradient)}.daily-report{position:relative;display:grid;grid-template-columns:180px 1fr;min-height:238px;margin:0 0 15px;border:1px solid var(--usagi-border);border-radius:18px;overflow:hidden;background:radial-gradient(circle at 12% 20%,color-mix(in srgb,var(--usagi-yellow) 16%,transparent),transparent 30%),linear-gradient(135deg,color-mix(in srgb,var(--usagi-paper) 65%,var(--radar-panel)),var(--radar-panel))}.daily-report:after{content:'✦';position:absolute;right:20px;top:13px;color:color-mix(in srgb,var(--usagi-yellow) 48%,transparent);font-size:28px}.report-art{display:flex;flex-direction:column;align-items:center;justify-content:center;padding:18px;border-right:1px solid var(--divider)}.art-placeholder{display:grid;place-items:center;width:118px;height:118px;border:1px dashed var(--usagi-border);border-radius:50%;color:var(--usagi-orange);background:var(--usagi-paper)}.art-placeholder span{align-self:end;font-size:12px;font-weight:900;letter-spacing:.18em}.art-placeholder small{align-self:start;margin-top:5px;color:color-mix(in srgb,var(--usagi-ink) 65%,var(--radar-muted));font-size:8px}.report-art>strong{margin-top:10px;color:var(--usagi-orange);font-size:15px}.report-art>time{margin-top:3px;color:var(--radar-muted);font-size:9px}.report-body{padding:22px 28px 18px}.report-kicker{color:var(--radar-muted);font-size:9px;font-weight:800;letter-spacing:.14em}.report-kicker b{color:var(--usagi-orange)}.report-body h3{margin:7px 0 6px;color:var(--radar-text);font-size:20px}.report-body>p{max-width:850px;margin:0;color:var(--radar-dim);font-size:11px;line-height:1.7}.report-points{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-top:13px}.report-points>div{display:grid;grid-template-columns:24px 1fr;gap:7px;padding:9px;border-radius:10px;background:var(--row-bg)}.report-points b{color:var(--usagi-orange);font-size:9px}.report-points span{color:var(--radar-dim);font-size:10px;line-height:1.45}.report-foot{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}.report-foot p{margin:0;padding:8px 10px;border-radius:9px;background:var(--radar-accent-soft);color:var(--radar-muted);font-size:9px;line-height:1.5}.report-foot strong{display:block;margin-bottom:3px;color:var(--radar-dim);font-size:9px}
@media(max-width:700px){.board-tabs{width:100%;overflow-x:auto}.grade-legend{overflow-x:auto;white-space:nowrap}.daily-report{grid-template-columns:1fr}.report-art{border-right:0;border-bottom:1px solid var(--divider)}.art-placeholder{width:88px;height:88px}.report-points,.report-foot{grid-template-columns:1fr}.card-foot{align-items:flex-start;flex-direction:column}.card-actions{justify-content:flex-start}}
</style>
