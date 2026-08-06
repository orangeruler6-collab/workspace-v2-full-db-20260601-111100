<template>
  <main class="delivery">
    <header class="delivery-header">
      <div>
        <small>逆水寒 · 第三期</small>
        <h2>带货数据看板</h2>
        <p>把执行进度、周期完成和 GMV 结果拆开看，避免明细淹没重点。</p>
      </div>
      <button type="button" @click="sync" :disabled="loading">{{ loading ? '回读中…' : '立即回读' }}</button>
    </header>

    <p v-if="data.error" class="error">企微回读状态：{{ data.error }}</p>
    <p v-else class="sync">企微数据已更新 · {{ updatedText }} · 自动每 6 小时回读</p>

    <section class="metrics" aria-label="带货关键指标">
      <article><span>总计划</span><b>{{ data.summary.planned }}</b><em>当前已录 {{ data.summary.count }} 条</em></article>
      <article><span>已认领计划</span><b>{{ data.summary.claimed }}</b><em>认领率 {{ percentage(data.summary.claimed_rate) }}</em></article>
      <article class="gap"><span>实际完成</span><b>{{ data.summary.completed }}</b><em>完成率 {{ percentage(data.summary.completion_rate) }}</em></article>
      <article><span>累计 GMV</span><b>¥{{ money(data.summary.gmv) }}</b><em>有效成交金额</em></article>
      <article><span>制作方结算</span><b>¥{{ money(data.summary.settlement) }}</b><em>GMV × 5% 口径</em></article>
    </section>

    <section class="overall-panel" aria-label="总进度榜">
      <div class="overall-progress-orb" :style="{ '--total-progress': `${Math.min(100, data.summary.completion_rate) * 3.6}deg` }">
        <strong>{{ percentage(data.summary.completion_rate) }}</strong><span>总完成率</span>
      </div>
      <div class="overall-copy">
        <small>PROJECT OVERVIEW</small><h3>总进度榜</h3>
        <p>目标 {{ data.summary.planned }} 条，已通过 {{ data.summary.completed }} 条；当前明细审核通过率 {{ percentage(data.summary.audit_rate) }}。</p>
        <div class="overall-progress-row"><div><span>计划认领</span><b>{{ data.summary.claimed }} / {{ data.summary.planned }}</b></div><i><u :style="{ width: `${Math.min(100, data.summary.claimed_rate)}%` }"></u></i><em>{{ percentage(data.summary.claimed_rate) }}</em></div>
        <div class="overall-progress-row"><div><span>实际完成</span><b>{{ data.summary.completed }} / {{ data.summary.planned }}</b></div><i class="done"><u :style="{ width: `${Math.min(100, data.summary.completion_rate)}%` }"></u></i><em>{{ percentage(data.summary.completion_rate) }}</em></div>
      </div>
      <div class="overall-stats"><div><span>已写入明细</span><strong>{{ data.summary.count }}</strong></div><div><span>待审核处理</span><strong>{{ Math.max(0, data.summary.count - data.summary.completed) }}</strong></div><div><span>计划待认领</span><strong>{{ Math.max(0, data.summary.planned - data.summary.claimed) }}</strong></div></div>
    </section>

    <section class="dashboard-grid top-grid">
      <section class="panel period-panel">
        <div class="panel-heading">
          <div><small>PERIOD PROGRESS</small><h3>周期完成看板</h3></div>
          <span>按回读周期统计</span>
        </div>
        <div v-if="data.periods.length" class="period-list">
          <article v-for="period in data.periods" :key="period.period" class="period-row">
            <strong>{{ period.period }}</strong>
            <div class="period-progress"><span><i :style="{ width: `${Math.min(100, period.completion_rate)}%` }"></i></span><small>已通过 {{ period.passed }} / {{ period.count }}</small></div>
            <b>{{ percentage(period.completion_rate) }}</b>
          </article>
        </div>
        <div v-else class="empty">暂无周期数据</div>
      </section>

      <section class="panel ranking-panel">
        <div class="panel-heading">
          <div><small>GMV RANKING</small><h3>GMV 排行榜</h3></div>
          <span>按发布账号</span>
        </div>
        <ol v-if="data.account_rankings.length" class="rank-list">
          <li v-for="(account, index) in data.account_rankings" :key="account.account">
            <span class="rank-no" :class="{ top: index < 3 }">{{ index + 1 }}</span>
            <div><strong>{{ account.account }}</strong><small>{{ account.count }} 条 · {{ account.plays.toLocaleString('zh-CN') }} 播放</small></div>
            <b>¥{{ money(account.gmv) }}</b>
          </li>
        </ol>
        <div v-else class="empty">暂无 GMV 数据</div>
      </section>
    </section>

    <section class="panel group-panel">
      <div class="panel-heading">
        <div><small>TEAM EXECUTION</small><h3>小组执行看板</h3></div>
        <span>执行量、完成率与 GMV</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>组别</th><th>执行</th><th>通过</th><th>待处理</th><th>完成进度</th><th>播放</th><th>GMV</th><th>结算收益</th></tr></thead>
          <tbody>
            <tr v-for="group in data.groups" :key="group.group">
              <td><strong>{{ group.group }}</strong><small v-if="group.planned">计划 {{ group.planned }}</small></td><td>{{ group.count }}</td><td>{{ group.passed }}</td><td>{{ group.pending }}</td>
              <td class="progress-cell"><span><i :style="{ width: `${Math.min(100, group.completion_rate)}%` }"></i></span><b>{{ percentage(group.completion_rate) }}</b></td>
              <td>{{ group.plays.toLocaleString('zh-CN') }}</td><td>¥{{ money(group.gmv) }}</td><td class="money">¥{{ money(group.settlement) }}</td>
            </tr>
            <tr v-if="!data.groups.length"><td colspan="8" class="empty">暂无小组数据</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="panel material-panel">
      <div class="panel-heading">
        <div><small>MATERIAL REVIEW</small><h3>高表现素材 · 优先复盘</h3></div>
        <span>按 GMV、播放量排序</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>周期</th><th>组别</th><th>发布账号</th><th>方向</th><th>素材文案</th><th>审核</th><th>播放</th><th>GMV</th></tr></thead>
          <tbody>
            <tr v-for="item in data.items.slice(0, 20)" :key="`${item.period}-${item.no}`">
              <td>{{ item.period }}</td><td>{{ item.group }}</td><td>{{ item.account }}</td><td>{{ item.direction || '-' }}</td>
              <td class="title" :title="item.title">{{ item.title || '-' }}</td><td><span class="audit" :class="{ passed: item.audit_status === '通过' }">{{ item.audit_status || '待更新' }}</span></td>
              <td>{{ item.plays.toLocaleString('zh-CN') }}</td><td class="money">¥{{ money(item.gmv) }}</td>
            </tr>
            <tr v-if="!data.items.length"><td colspan="8" class="empty">暂无素材数据</td></tr>
          </tbody>
        </table>
      </div>
    </section>
  </main>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { loadDeliveryDashboard, syncDeliveryDashboard } from '../api/deliveryDashboard'

const data = reactive({
  summary: { count: 0, planned: 600, claimed: 0, claimed_rate: 0, gap: 600, completed: 0, completion_rate: 0, audit_rate: 0, gmv: 0, settlement: 0 },
  periods: [], groups: [], account_rankings: [], items: [], updated_at: 0, error: ''
})
const loading = ref(false)
const money = value => Number(value || 0).toLocaleString('zh-CN', { maximumFractionDigits: 2 })
const percentage = value => `${Number(value || 0).toLocaleString('zh-CN', { maximumFractionDigits: 1 })}%`
const updatedText = computed(() => data.updated_at ? new Date(data.updated_at).toLocaleString('zh-CN') : '等待首次同步')

function apply(payload) { Object.assign(data, payload || {}) }
async function load() {
  loading.value = true
  try { apply(await loadDeliveryDashboard()) }
  catch (error) { data.error = error.message || '看板数据加载失败' }
  finally { loading.value = false }
}
async function sync() {
  loading.value = true
  try { apply(await syncDeliveryDashboard()) }
  catch (error) { data.error = error.message || '企微表格回读失败' }
  finally { loading.value = false }
}
onMounted(load)
</script>

<style scoped>
.delivery { height: 100%; overflow: auto; padding: 28px; background: var(--bg, #f7f4f0); color: var(--text, #24201c); }
.delivery-header, .panel-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.delivery-header { padding-bottom: 18px; border-bottom: 1px solid var(--border, #ddd); }
.delivery-header small, .panel-heading small { color: #aa601d; font-size: 11px; font-weight: 800; letter-spacing: .08em; }
h2 { margin: 6px 0; font-size: 30px; } h3 { margin: 4px 0 0; font-size: 17px; } p { margin: 0; color: #766f68; }
button { border: 0; border-radius: 9px; padding: 10px 14px; background: #e77923; color: #fff; font-weight: 800; cursor: pointer; } button:disabled { cursor: wait; opacity: .7; }
.sync, .error { margin: 12px 0; } .sync { color: #28875f; } .error { color: #bb3e32; }
.metrics { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; margin: 16px 0; }
.metrics article, .panel { border: 1px solid var(--border, #ddd); border-radius: 14px; background: #fff; }
.metrics article { padding: 16px; } .metrics span, .metrics em { display: block; color: #766f68; font-size: 12px; font-style: normal; } .metrics b { display: block; margin: 9px 0 4px; color: #e77923; font: 800 23px Consolas, monospace; }
.metrics .gap { border-color: #e6a46d; background: #fff8f1; } .metrics .gap b { color: #bf4d10; }
.overall-panel { display: grid; grid-template-columns: 120px minmax(300px, 1fr) minmax(240px, .72fr); align-items: center; gap: 22px; margin-bottom: 12px; padding: 20px; border: 1px solid #e7c3a0; border-radius: 16px; background: linear-gradient(105deg, #fff8f1, #fff 58%); }
.overall-progress-orb { position: relative; display: grid; width: 104px; height: 104px; place-content: center; border-radius: 50%; background: conic-gradient(#e77923 var(--total-progress), #f1e7dc 0); text-align: center; } .overall-progress-orb::before { position: absolute; inset: 10px; border-radius: 50%; background: #fffaf5; content: ''; } .overall-progress-orb strong, .overall-progress-orb span { z-index: 1; position: relative; } .overall-progress-orb strong { color: #bd5e16; font-size: 18px; } .overall-progress-orb span { margin-top: 3px; color: #8b8179; font-size: 10px; }
.overall-copy > small { color: #aa601d; font-size: 10px; font-weight: 800; letter-spacing: .1em; } .overall-copy h3 { margin: 4px 0; font-size: 19px; } .overall-copy p { margin-bottom: 13px; font-size: 12px; }
.overall-progress-row { display: grid; grid-template-columns: 116px minmax(100px, 1fr) 45px; align-items: center; gap: 10px; margin-top: 8px; } .overall-progress-row div { display: flex; justify-content: space-between; gap: 8px; color: #766f68; font-size: 11px; } .overall-progress-row div b { color: #55483e; white-space: nowrap; } .overall-progress-row i { display: block; height: 8px; overflow: hidden; border-radius: 999px; background: #efe5dc; } .overall-progress-row i u { display: block; height: 100%; border-radius: inherit; background: #e9a05f; } .overall-progress-row i.done u { background: linear-gradient(90deg, #dd7d2b, #bf5a11); } .overall-progress-row em { color: #aa601d; font-size: 11px; font-style: normal; font-weight: 800; text-align: right; }
.overall-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; } .overall-stats div { min-width: 0; padding: 11px 8px; border: 1px solid #efe3d8; border-radius: 10px; background: rgba(255,255,255,.65); text-align: center; } .overall-stats span, .overall-stats strong { display: block; } .overall-stats span { color: #8b8179; font-size: 10px; } .overall-stats strong { margin-top: 5px; color: #b75b19; font-size: 17px; }
.dashboard-grid { display: grid; gap: 12px; } .top-grid { grid-template-columns: minmax(0, 1.15fr) minmax(0, .85fr); } .panel { overflow: hidden; margin-top: 12px; } .top-grid .panel { margin-top: 0; }
.panel-heading { padding: 15px 17px; border-bottom: 1px solid #eee; } .panel-heading > span { padding-top: 8px; color: #8b8179; font-size: 12px; }
.period-list, .rank-list { padding: 4px 17px 12px; } .period-row { display: grid; grid-template-columns: 48px 1fr 54px; align-items: center; gap: 12px; padding: 13px 0; border-bottom: 1px solid #f0ece8; } .period-row:last-child { border: 0; } .period-row strong { color: #6a4430; } .period-row b { text-align: right; color: #d7651e; font-size: 12px; }
.period-progress > span, .progress-cell > span { display: block; height: 7px; overflow: hidden; border-radius: 999px; background: #f0e8df; } .period-progress i, .progress-cell i { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, #eea15c, #e77923); } .period-progress small { display: block; margin-top: 5px; color: #8b8179; font-size: 11px; }
.rank-list { margin: 0; list-style: none; counter-reset: rank; } .rank-list li { display: grid; grid-template-columns: 27px 1fr auto; align-items: center; gap: 10px; min-height: 47px; border-bottom: 1px solid #f0ece8; } .rank-list li:last-child { border: 0; } .rank-no { display: grid; width: 22px; height: 22px; place-items: center; border-radius: 7px; color: #897e76; background: #f3eee8; font-size: 11px; font-weight: 800; } .rank-no.top { color: #fff; background: #df7a28; } .rank-list strong, .rank-list small { display: block; } .rank-list small { margin-top: 3px; color: #8b8179; font-size: 11px; } .rank-list b { color: #d7651e; font-size: 12px; }
.table-wrap { overflow: auto; } table { width: 100%; min-width: 760px; border-collapse: collapse; } th, td { padding: 11px 14px; border-top: 1px solid #eee; text-align: left; font-size: 12px; } th { color: #766f68; background: #faf8f5; font-weight: 700; } .progress-cell { display: flex; min-width: 130px; align-items: center; gap: 8px; } .progress-cell > span { width: 76px; } .progress-cell b, .money { color: #d7651e; font-weight: 800; } .title { max-width: 320px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .audit { color: #90725c; } .audit.passed { color: #23805c; }
.empty { padding: 28px; color: #938981; text-align: center; } td.empty { padding: 28px; } td > small { display: block; margin-top: 3px; color: #8b8179; font-size: 10px; }
@media (max-width: 1050px) { .metrics { grid-template-columns: repeat(3, minmax(0, 1fr)); } .overall-panel { grid-template-columns: 104px 1fr; } .overall-stats { grid-column: 1 / -1; } } @media (max-width: 760px) { .delivery { padding: 18px; } .delivery-header, .panel-heading { align-items: flex-start; flex-direction: column; } .metrics, .top-grid, .overall-panel { grid-template-columns: 1fr; } .overall-progress-orb { margin: 0 auto; } .overall-stats { grid-column: auto; } .overall-progress-row { grid-template-columns: 1fr; gap: 5px; } h2 { font-size: 25px; } }
</style>
