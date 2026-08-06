<template>
  <main class="xglt-page">
    <header class="xglt-hero">
      <div>
        <span class="eyebrow">XINGGUANG LEDGER</span>
        <h2>星广联投消耗看板</h2>
        <p>自孵化达人投放消耗、收益与流量表现的长期账本</p>
      </div>
      <div class="hero-actions">
        <span :class="['auth-pill', data.authorized && !data.needs_reauth ? 'online' : 'offline']">{{ data.needs_reauth ? 'ERP 需重新授权' : (data.authorized ? 'ERP 已连接' : 'ERP 待连接') }}</span>
        <button class="ghost" @click="connectErp">{{ data.authorized ? '重新授权' : '连接 ERP' }}</button>
        <button class="primary" :disabled="syncing || !data.authorized" @click="runSync">{{ syncing ? '同步中…' : '立即同步' }}</button>
      </div>
    </header>

    <section class="period-bar">
      <div class="preset-tabs">
        <button v-for="item in presets" :key="item.id" :class="{ active: preset === item.id }" @click="selectPreset(item.id)">{{ item.label }}</button>
      </div>
      <div class="date-range">
        <div class="account-group-switcher" aria-label="账号分组切换">
          <button v-for="group in accountGroups" :key="group.id" :class="{ active: accountGroup === group.id }" @click="changeAccountGroup(group.id)">{{ group.label }}</button>
        </div>
        <input type="date" v-model="period.start_date" @change="useCustomRange" />
        <span>至</span>
        <input type="date" v-model="period.end_date" @change="useCustomRange" />
        <button @click="applyPeriod">查询区间</button>
      </div>
    </section>

    <p v-if="error" class="error-banner">{{ error }}</p>
    <p v-else-if="!data.latest" class="period-empty">这个区间还没有历史快照。<button :disabled="syncing || !data.authorized" @click="runSync">同步该区间</button></p>
    <section class="metric-grid">
      <article><span>总消耗</span><strong>{{ money(summary.total_cost) }}</strong><small>广告 + 自然流量</small></article>
      <article><span>广告消耗</span><strong>{{ money(summary.ad_cost) }}</strong><small>{{ ratio(summary.ad_cost, summary.total_cost) }}%</small></article>
      <article><span>达人预估收益</span><strong>{{ money(summary.estimated_reward) }}</strong><small>已结算 {{ money(summary.settled_reward) }}</small></article>
      <article><span>区间视频</span><strong>{{ integer(summary.item_count) }}</strong><small>来源池 {{ integer(summary.source_item_count) }} 条 · {{ latestLabel }}</small></article>
    </section>

    <section class="efficiency-strip">
      <div><span>千次观看成本</span><strong>{{ money(cpm) }}</strong></div>
      <div><span>预估收益 / 消耗</span><strong>{{ percent(rewardRate) }}</strong></div>
      <div><span>有消耗视频</span><strong>{{ integer(summary.active_video_count) }} / {{ integer(summary.item_count) }}</strong></div>
      <div><span>头部视频消耗占比</span><strong>{{ percent(topVideoShare) }}</strong></div>
      <div><span>点赞增量率</span><strong>{{ percent(likeRate) }}</strong></div>
    </section>

    <section class="yesterday-strip">
      <header><div><span class="panel-kicker">YESTERDAY GROWTH</span><h3>昨日增长</h3></div><em>{{ yesterday.available ? `${yesterday.date} · 每天 11:00 更新` : '等待 11:00 自动取数' }}</em></header>
      <div class="yesterday-metrics">
        <article><span>昨日发布</span><strong>{{ integer(yesterday.published_count) }} 条</strong><small>{{ integer(yesterday.active_video_count) }} 条产生数据</small></article>
        <article><span>消耗增长</span><strong>{{ money(yesterday.total_cost) }}</strong><small>广告 {{ money(yesterday.ad_cost) }}</small></article>
        <article><span>预估收益增长</span><strong>{{ money(yesterday.estimated_reward) }}</strong><small>结算 {{ money(yesterday.settled_reward) }}</small></article>
        <article><span>播放增长</span><strong>{{ integer(yesterday.watch_count) }}</strong><small>点赞 {{ integer(yesterday.like_count) }}</small></article>
      </div>
    </section>

    <section class="top-grid">
      <article class="panel trend-panel">
        <header>
          <div><span class="panel-kicker">MONTHLY COMPARE</span><h3>月度消耗对比</h3></div>
          <div class="chart-actions"><em>自然月口径 · 悬停节点查看详情</em><button aria-label="缩小趋势图" :disabled="chartZoom <= 1" @click="changeChartZoom(-0.25)">−</button><b>{{ chartZoomLabel }}</b><button aria-label="放大趋势图" :disabled="chartZoom >= 2.5" @click="changeChartZoom(0.25)">＋</button><button class="reset-zoom" :disabled="chartZoom === 1" @click="resetChartZoom">复位</button></div>
        </header>
        <div v-if="chartSeries.length > 1" class="chart-wrap">
          <div class="chart-viewport">
            <div class="chart-canvas" :style="{ width: `${chartZoom * 100}%` }" @mouseleave="hoveredPointId = ''">
              <svg viewBox="0 0 720 220" preserveAspectRatio="none" aria-label="消耗趋势图">
                <defs><linearGradient id="xgltArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff7a1a" stop-opacity=".42"/><stop offset="1" stop-color="#ff7a1a" stop-opacity="0"/></linearGradient></defs>
                <path :d="areaPath" fill="url(#xgltArea)"/><path :d="linePath" fill="none" stroke="#ff8a2a" stroke-width="4" vector-effect="non-scaling-stroke"/>
                <g v-for="point in chartPoints" :key="point.id" class="chart-node" tabindex="0" role="button" :aria-label="`${point.item.start_date}，总消耗${money(point.item.total_cost)}`" @mouseenter="hoveredPointId = point.id" @focus="hoveredPointId = point.id" @blur="hoveredPointId = ''" @click="toggleChartPoint(point.id)">
                  <circle class="node-hit" :cx="point.x" :cy="point.y" r="13"/>
                  <circle :cx="point.x" :cy="point.y" :r="hoveredPointId === point.id ? 7 : 4" fill="#fff3db" stroke="#ff7a1a" stroke-width="2" vector-effect="non-scaling-stroke"/>
                </g>
              </svg>
              <div v-if="hoveredPoint" class="chart-tooltip" :class="{ right: hoveredPoint.x > 540 }" :style="{ left: `${hoveredPoint.x / 720 * 100}%`, top: `${Math.max(4, hoveredPoint.y / 220 * 210 - 8)}px` }">
                <strong>{{ hoveredPoint.item.start_date.slice(0, 7) }}</strong><span>总消耗 {{ money(hoveredPoint.item.total_cost) }}</span><small>广告 {{ money(hoveredPoint.item.ad_cost) }} · 自然 {{ money(hoveredPoint.item.natural_cost) }}</small><small>预估收益 {{ money(hoveredPoint.item.estimated_reward) }} · 播放 {{ integer(hoveredPoint.item.watch_count) }}</small>
              </div>
            </div>
          </div>
          <div class="chart-axis"><span>{{ chartSeries[0]?.start_date }}</span><strong>峰值 {{ money(trendMax) }}</strong><span>{{ chartSeries[chartSeries.length - 1]?.end_date }}</span></div>
        </div>
        <div v-else class="empty-state">再完成一次同步后，就能看到消耗变化曲线。</div>
      </article>

      <article class="panel rank-panel">
        <header><div><span class="panel-kicker">CREATOR RANK</span><h3>达人消耗榜</h3></div><em>{{ ranking.length }} 位达人</em></header>
        <div class="rank-list">
          <div v-for="(item, index) in ranking" :key="item.shortid" class="rank-row">
            <b>{{ String(index + 1).padStart(2, '0') }}</b>
            <div><strong>{{ item.nickname || item.shortid }}</strong><small>{{ integer(item.video_count) }} 条视频 · {{ integer(item.watch_count) }} 播放增量</small></div>
            <span>{{ money(item.total_cost) }}</span>
          </div>
        </div>
      </article>
    </section>

    <section class="panel ledger-panel">
      <header class="ledger-head">
        <div><span class="panel-kicker">FULL LEDGER</span><h3>全部视频明细</h3></div>
        <div class="filters">
          <input v-model.trim="filters.keyword" placeholder="搜索标题、视频ID或达人" @keyup.enter="applyFilters" />
          <select v-model="filters.nickname" @change="applyFilters"><option value="">全部达人</option><option v-for="name in data.creators" :key="name" :value="name">{{ name }}</option></select>
          <button @click="applyFilters">查询</button>
        </div>
      </header>
      <div class="table-scroll">
        <table>
          <thead><tr><th>视频 / 达人</th><th>总消耗</th><th>广告 / 自然</th><th>收益</th><th>观看增量</th><th>点赞增量</th><th>发布时间</th></tr></thead>
          <tbody>
            <tr v-for="item in data.videos" :key="item.item_id">
              <td><a :href="item.link" target="_blank" rel="noopener">{{ item.title || item.item_id }}</a><small>{{ item.nickname }} · {{ item.item_id }}</small></td>
              <td class="accent">{{ money(item.total_cost) }}</td><td>{{ money(item.ad_cost) }} / {{ money(item.natural_cost) }}</td>
              <td>{{ money(item.estimated_reward) }}</td><td>{{ integer(item.watch_count) }}</td><td :class="{ negative: item.like_count < 0 }">{{ integer(item.like_count) }}</td><td>{{ item.release_time || '待补全' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <footer class="pager"><span>共 {{ integer(data.page_info.total) }} 条</span><button :disabled="page <= 1" @click="changePage(page - 1)">上一页</button><b>{{ page }}</b><button :disabled="page * pageSize >= data.page_info.total" @click="changePage(page + 1)">下一页</button></footer>
    </section>
  </main>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { loadXgltDashboard, syncXgltDashboard } from '../api/xgltDashboard'
import { redirectToErpLogin } from '../api/auth'

const data = reactive({ authorized: false, needs_reauth: false, latest: null, summary: {}, yesterday_growth: {}, ranking: [], videos: [], trend: [], comparison: [], available_periods: [], creators: [], account_groups: [], page_info: { total: 0 } })
const filters = reactive({ keyword: '', nickname: '' })
const accountGroup = ref('content_six')
const defaultAccountGroups = [{ id: 'content_six', label: '内容六组' }, { id: 'tech', label: '技术组' }]
const presets = [{ id: 'month', label: '本月' }, { id: 'yesterday', label: '昨日' }, { id: 'lastMonth', label: '上月' }, { id: '7d', label: '近7天' }, { id: '30d', label: '近30天' }, { id: 'year', label: '今年' }, { id: 'custom', label: '自定义' }]
const preset = ref('month')
const period = reactive({ start_date: '', end_date: '' })
const loading = ref(false), syncing = ref(false), error = ref(''), page = ref(1), pageSize = 50
const chartZoom = ref(1), hoveredPointId = ref('')
const summary = computed(() => data.summary || {})
const accountGroups = computed(() => data.account_groups?.length ? data.account_groups : defaultAccountGroups)
const yesterday = computed(() => data.yesterday_growth || {})
const ranking = computed(() => (data.ranking || []).slice(0, 8))
const chartSeries = computed(() => (data.comparison || []).filter(item => {
  const [startYear, startMonth, startDay] = String(item.start_date || '').split('-').map(Number)
  const [endYear, endMonth, endDay] = String(item.end_date || '').split('-').map(Number)
  const today = formatDate(new Date())
  const monthEnd = new Date(endYear, endMonth, 0).getDate()
  return startDay === 1 && startYear === endYear && startMonth === endMonth && (endDay === monthEnd || item.end_date === today)
}))
const trendMax = computed(() => Math.max(0, ...chartSeries.value.map(item => Number(item.total_cost) || 0)))
const chartPoints = computed(() => { const rows = chartSeries.value, max = trendMax.value || 1; return rows.map((item, index) => ({ id: `${item.start_date}-${item.end_date}`, item, x: rows.length === 1 ? 360 : index * 720 / (rows.length - 1), y: 196 - (Number(item.total_cost) || 0) / max * 170 })) })
const hoveredPoint = computed(() => chartPoints.value.find(point => point.id === hoveredPointId.value) || null)
const chartZoomLabel = computed(() => `${Math.round(chartZoom.value * 100)}%`)
const linePath = computed(() => chartPoints.value.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' '))
const areaPath = computed(() => chartPoints.value.length ? `${linePath.value} L720,220 L0,220 Z` : '')
const latestLabel = computed(() => data.latest?.completed_at ? `更新于 ${new Date(data.latest.completed_at * 1000).toLocaleString('zh-CN', { hour12: false })}` : '暂无同步记录')
const cpm = computed(() => Number(summary.value.watch_count) ? Number(summary.value.total_cost || 0) / Number(summary.value.watch_count) * 1000 : 0)
const rewardRate = computed(() => Number(summary.value.total_cost) ? Number(summary.value.estimated_reward || 0) / Number(summary.value.total_cost) : 0)
const likeRate = computed(() => Number(summary.value.watch_count) ? Number(summary.value.like_count || 0) / Number(summary.value.watch_count) : 0)
const topVideoShare = computed(() => Number(summary.value.total_cost) ? Number(summary.value.top_video_cost || 0) / Number(summary.value.total_cost) : 0)
let hasReportedYesterday = false
function money(value) { return `¥${Number(value || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` }
function integer(value) { return Number(value || 0).toLocaleString('zh-CN') }
function ratio(value, total) { return total ? Math.round(Number(value || 0) / Number(total) * 1000) / 10 : 0 }
function percent(value) { return `${(Number(value || 0) * 100).toFixed(1)}%` }
function changeChartZoom(delta) { chartZoom.value = Math.min(2.5, Math.max(1, Math.round((chartZoom.value + delta) * 100) / 100)); hoveredPointId.value = '' }
function resetChartZoom() { chartZoom.value = 1; hoveredPointId.value = '' }
function toggleChartPoint(id) { hoveredPointId.value = hoveredPointId.value === id ? '' : id }
function reportYesterday() {
  if (hasReportedYesterday || !yesterday.value.available) return
  hasReportedYesterday = true
  const report = `早上好，昨日战报送到！共发布 ${integer(yesterday.value.published_count)} 条，${integer(yesterday.value.active_video_count)} 条视频产生增长；新增消耗 ${money(yesterday.value.total_cost)}，预估收益增长 ${money(yesterday.value.estimated_reward)}，播放增加 ${integer(yesterday.value.watch_count)}。今天也稳稳推进吧！`
  window.setTimeout(() => window.dispatchEvent(new CustomEvent('usagi:pet-report', { detail: { message: report, mood: 'celebrate', duration: 16000 } })), 280)
}
function formatDate(date) { const pad = value => String(value).padStart(2, '0'); return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` }
function setPresetRange(id) { const today = new Date(); let start = new Date(today), end = new Date(today); if (id === 'month') start = new Date(today.getFullYear(), today.getMonth(), 1); else if (id === 'yesterday') start.setDate(today.getDate() - 1); else if (id === 'lastMonth') { start = new Date(today.getFullYear(), today.getMonth() - 1, 1); end = new Date(today.getFullYear(), today.getMonth(), 0) } else if (id === '7d') start.setDate(today.getDate() - 6); else if (id === '30d') start.setDate(today.getDate() - 29); else if (id === 'year') start = new Date(today.getFullYear(), 0, 1); period.start_date = formatDate(start); period.end_date = formatDate(end) }
function selectPreset(id) { preset.value = id; if (id !== 'custom') setPresetRange(id); applyPeriod() }
function useCustomRange() { preset.value = 'custom' }
function applyPeriod() { page.value = 1; filters.nickname = ''; load() }
function changeAccountGroup(id) { if (accountGroup.value === id) return; accountGroup.value = id; page.value = 1; filters.nickname = ''; load() }
async function load() { loading.value = true; error.value = ''; try { Object.assign(data, await loadXgltDashboard({ page: page.value, limit: pageSize, start_date: period.start_date, end_date: period.end_date, account_group: accountGroup.value, ...filters })); accountGroup.value = data.account_group || accountGroup.value; reportYesterday() } catch (e) { error.value = e.message || '看板加载失败' } finally { loading.value = false } }
async function runSync() { syncing.value = true; error.value = ''; try { await syncXgltDashboard({ start_date: period.start_date, end_date: period.end_date }); page.value = 1; await load() } catch (e) { error.value = e.message || '同步失败，请重新连接 ERP' } finally { syncing.value = false } }
function connectErp() { redirectToErpLogin() }
function applyFilters() { page.value = 1; load() }
function changePage(value) { page.value = value; load() }
onMounted(() => { setPresetRange('month'); load() })
</script>

<style scoped>
.xglt-page{--ink:var(--text,#25221f);--muted:var(--text-muted,#81786f);--line:var(--border,#d8d0c8);--surface:var(--panel-bg,#fff);--surface-soft:var(--panel-bg-soft,#f7f4f0);--control:var(--input-bg,var(--surface-soft));--orange:#ed741f;height:100%;overflow:auto;padding:25px;background:radial-gradient(circle at 88% 0,color-mix(in srgb,var(--orange) 12%,transparent),transparent 30%),repeating-linear-gradient(90deg,color-mix(in srgb,var(--line) 22%,transparent) 0 1px,transparent 1px 48px),var(--bg,var(--surface-soft));color:var(--ink);font-family:"Microsoft YaHei UI",sans-serif}.xglt-hero{display:flex;justify-content:space-between;align-items:flex-end;gap:24px;padding:4px 2px 22px;border-bottom:1px solid var(--line)}.eyebrow,.panel-kicker{font:800 10px/1.2 Consolas,monospace;letter-spacing:.18em;color:var(--orange)}h2{margin:7px 0 5px;font-size:30px;letter-spacing:-.03em}.xglt-hero p{margin:0;color:var(--muted);font-size:12px}.hero-actions,.filters,.pager,.date-range{display:flex;align-items:center;gap:8px}.auth-pill{padding:7px 10px;border-radius:99px;font-size:10px}.auth-pill.online{background:rgba(31,167,105,.13);color:#19905c}.auth-pill.offline{background:rgba(237,116,31,.12);color:#d35f10}button,input,select{border:1px solid var(--line);border-radius:8px;background:var(--control);color:var(--ink);padding:8px 11px}button{cursor:pointer}button:disabled{cursor:not-allowed;opacity:.45}.primary{border-color:var(--orange);background:var(--orange);color:#fff;font-weight:900}.ghost{background:transparent}.period-bar{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:14px 0;padding:10px;border:1px solid var(--line);border-radius:12px;background:color-mix(in srgb,var(--surface) 86%,transparent)}.preset-tabs{display:flex;gap:4px}.preset-tabs button{padding:7px 10px;background:transparent}.preset-tabs button.active{border-color:var(--orange);background:color-mix(in srgb,var(--orange) 12%,var(--surface));color:var(--orange);font-weight:800}.date-range span{color:var(--muted);font-size:10px}.period-empty{display:flex;align-items:center;justify-content:center;gap:10px;padding:12px;border:1px dashed var(--line);border-radius:10px;color:var(--muted);font-size:11px}.metric-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:14px 0 10px}.metric-grid article,.panel{border:1px solid var(--line);border-radius:14px;background:linear-gradient(145deg,color-mix(in srgb,var(--surface) 96%,white),var(--surface-soft));box-shadow:0 18px 50px color-mix(in srgb,#000 8%,transparent)}.metric-grid article{padding:16px}.metric-grid span,.metric-grid small{display:block;color:var(--muted);font-size:10px}.metric-grid strong{display:block;margin:8px 0 5px;font:800 23px/1 Consolas,monospace}.efficiency-strip{display:grid;grid-template-columns:repeat(5,1fr);gap:1px;margin-bottom:10px;overflow:hidden;border:1px solid var(--line);border-radius:11px;background:var(--line)}.efficiency-strip div{padding:10px 12px;background:var(--surface)}.efficiency-strip span,.efficiency-strip strong{display:block}.efficiency-strip span{color:var(--muted);font-size:9px}.efficiency-strip strong{margin-top:5px;font:700 12px Consolas,monospace}.top-grid{display:grid;grid-template-columns:minmax(0,1.55fr) minmax(320px,.75fr);gap:10px}.panel{padding:16px}.panel>header{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:14px}.panel h3{margin:4px 0 0;font-size:16px}.panel header em{color:var(--muted);font-size:10px;font-style:normal}.chart-actions{display:flex;align-items:center;justify-content:flex-end;gap:5px}.chart-actions button{min-width:29px;padding:5px 7px}.chart-actions b{min-width:38px;color:var(--orange);font:700 10px Consolas,monospace;text-align:center}.chart-actions .reset-zoom{font-size:9px}.chart-wrap{height:250px}.chart-viewport{height:215px;overflow-x:auto;overflow-y:hidden;scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--orange) 55%,transparent) transparent}.chart-canvas{position:relative;min-width:100%;height:210px;transition:width .2s ease}.chart-canvas svg{display:block;width:100%;height:210px;overflow:visible}.chart-node{cursor:pointer;outline:none}.chart-node .node-hit{fill:transparent;stroke:none}.chart-node:focus circle:last-child{filter:drop-shadow(0 0 5px var(--orange))}.chart-tooltip{position:absolute;z-index:2;display:grid;gap:3px;min-width:205px;padding:9px 11px;border:1px solid color-mix(in srgb,var(--orange) 45%,var(--line));border-radius:9px;background:color-mix(in srgb,var(--surface) 94%,transparent);box-shadow:0 12px 30px rgba(0,0,0,.16);backdrop-filter:blur(12px);pointer-events:none;transform:translate(10px,-100%)}.chart-tooltip.right{transform:translate(calc(-100% - 10px),-100%)}.chart-tooltip strong{color:var(--orange);font:800 11px Consolas,monospace}.chart-tooltip span{font-size:11px;font-weight:800}.chart-tooltip small{color:var(--muted);font-size:9px;white-space:nowrap}.chart-axis{display:flex;justify-content:space-between;color:var(--muted);font-size:9px}.chart-axis strong{color:var(--orange)}.empty-state{display:grid;place-items:center;height:220px;color:var(--muted);font-size:12px}.rank-list{display:grid;gap:7px}.rank-row{display:grid;grid-template-columns:32px 1fr auto;align-items:center;gap:9px;padding:9px;border-bottom:1px solid color-mix(in srgb,var(--line) 60%,transparent)}.rank-row>b{font:800 14px Consolas;color:var(--muted)}.rank-row:first-child>b{color:var(--orange)}.rank-row div strong,.rank-row div small{display:block}.rank-row div strong{font-size:12px}.rank-row div small{margin-top:3px;color:var(--muted);font-size:8px}.rank-row>span{font:700 12px Consolas;color:var(--orange)}.ledger-panel{margin-top:10px;padding:0}.ledger-head{padding:16px;margin:0!important}.filters input{width:230px}.table-scroll{overflow:auto;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}table{width:100%;min-width:1100px;border-collapse:collapse}th,td{padding:11px 13px;text-align:left;border-bottom:1px solid color-mix(in srgb,var(--line) 55%,transparent);font-size:10px}th{position:sticky;top:0;background:var(--surface-soft);color:var(--muted);font-weight:600}td:first-child{max-width:390px}td a{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--ink);text-decoration:none;font-size:11px}td small{display:block;margin-top:4px;color:var(--muted)}td.accent{color:var(--orange);font:700 11px Consolas}.negative{color:#d83d3d}.pager{justify-content:flex-end;padding:12px 16px;color:var(--muted);font-size:10px}.error-banner{padding:10px 12px;border:1px solid rgba(216,61,61,.3);border-radius:9px;background:rgba(216,61,61,.09);color:#d83d3d;font-size:11px}@media(max-width:1100px){.period-bar{align-items:flex-start;flex-direction:column}.efficiency-strip{grid-template-columns:repeat(3,1fr)}.trend-panel>header{align-items:flex-start;flex-direction:column}.chart-actions{justify-content:flex-start}}@media(max-width:1000px){.metric-grid{grid-template-columns:repeat(2,1fr)}.top-grid{grid-template-columns:1fr}.xglt-hero{align-items:flex-start;flex-direction:column}}@media(max-width:680px){.xglt-page{padding:15px}.metric-grid{grid-template-columns:1fr 1fr}.efficiency-strip{grid-template-columns:1fr 1fr}.hero-actions,.filters,.date-range,.preset-tabs{flex-wrap:wrap}.filters input{width:100%}.ledger-head{align-items:flex-start!important;flex-direction:column}.chart-actions{flex-wrap:wrap}.chart-actions em{width:100%}.chart-wrap{height:215px}.chart-viewport,.chart-canvas,.chart-canvas svg{height:175px}.chart-tooltip{min-width:185px}.chart-tooltip small{white-space:normal}}
</style>

<style scoped>
.account-group-switcher{display:flex;gap:2px;padding:2px;border:1px solid var(--line);border-radius:9px;background:var(--surface-soft)}
.account-group-switcher button{border:0;border-radius:6px;padding:6px 9px;background:transparent;font-size:11px}
.account-group-switcher button.active{background:var(--orange);color:#fff;font-weight:800}
.yesterday-strip{margin:0 0 10px;padding:14px 16px;border:1px solid color-mix(in srgb,var(--orange) 30%,var(--line));border-radius:14px;background:linear-gradient(110deg,color-mix(in srgb,var(--orange) 9%,var(--surface)),var(--surface));box-shadow:0 14px 38px color-mix(in srgb,#000 6%,transparent)}
.yesterday-strip>header{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:11px}.yesterday-strip h3{margin:4px 0 0;font-size:16px}.yesterday-strip header em{color:var(--muted);font-size:10px;font-style:normal}.yesterday-metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:1px;overflow:hidden;border:1px solid var(--line);border-radius:10px;background:var(--line)}.yesterday-metrics article{padding:11px 13px;background:color-mix(in srgb,var(--surface) 96%,transparent)}.yesterday-metrics span,.yesterday-metrics strong,.yesterday-metrics small{display:block}.yesterday-metrics span,.yesterday-metrics small{color:var(--muted);font-size:9px}.yesterday-metrics strong{margin:6px 0 4px;color:var(--orange);font:800 15px Consolas,monospace}
@media(max-width:900px){.yesterday-metrics{grid-template-columns:repeat(2,1fr)}}
@media(max-width:560px){.yesterday-strip>header{align-items:flex-start;flex-direction:column}.yesterday-metrics{grid-template-columns:1fr 1fr}}
</style>
