<template>
  <div class="rating">
    <header>
      <h3>指标评分 <span>{{ rows.length }} 项</span></h3>
      <span class="weight" :class="{invalid:totals.totalWeight!==100}">
        权重合计 <b>{{ totals.totalWeight }}%</b>
      </span>
      <span>总分 <strong>{{ totals.hasAnyScore ? totals.totalScore.toFixed(2) : '—' }}</strong></span>
    </header>
    <article v-for="(row,index) in rows" :key="row.key" :class="{current:highlight===row.key}">
      <div class="marks">
        <h4><i :style="{'--key-color':colors[index%colors.length]}"></i>{{ row.indicator }}</h4>
        <span>权重 {{ row.weight }}%</span>
      </div>
      <div class="values"><slot :row="row" :index="index"/></div>
      <details>
        <summary><ChevronRight :size="14"/>计算公式与目标标准</summary>
        <div v-if="row.formula"><small>指标定义</small><p>{{ row.formula }}</p></div>
        <div v-if="row.standard"><small>目标标准</small><p>{{ row.standard }}</p></div>
        <p v-if="!row.formula && !row.standard">暂未填写</p>
      </details>
    </article>
  </div>
</template>
<script setup>
import { ChevronRight } from 'lucide-vue-next'
defineProps({rows:Array,totals:Object,highlight:String})
const colors=['#108e77','#487ad2','#c78432','#8968c6']
</script>
<style scoped>
.rating { font-variant-numeric:tabular-nums; padding:0 18px; }
.rating header,.marks,.rating h4,.rating summary { display:flex; align-items:center; gap:9px; }
.rating header {
  position:sticky; top:0; z-index:1; gap:14px; padding:18px 0 14px; border-bottom:1px solid var(--border);
  background:var(--panel-bg,var(--ui-bg-card)); font-size:13px; color:var(--text-dim); flex-wrap:wrap;
}
.rating h3 { font-weight:650; color:var(--text); margin:0 auto 0 0; font-size:16px; }
.rating h3 span { font-size:12px; font-weight:400; color:var(--text-muted); padding-left:4px; }
.rating header strong { font-size:18px; color:var(--primary); }
.weight b { font-weight:620; color:var(--primary); }
.weight.invalid b { color:var(--ui-warning); }
.rating article { padding:15px 0; border-bottom:1px solid var(--border); }
.rating article:last-child { border:0; }
.marks { justify-content:space-between; margin-bottom:10px; }
.rating h4 { font-size:14px; font-weight:640; margin:0; line-height:1.55; color:var(--text); }
.rating h4 i { width:8px; height:8px; flex:none; background:var(--key-color); border-radius:3px; }
.marks span { color:var(--text-muted); font-size:12px; white-space:nowrap; }
.values { display:grid; grid-template-columns:minmax(0,1.9fr) minmax(90px,1fr); gap:13px; }
.rating summary { color:var(--text-muted); cursor:pointer; font-size:12px; gap:5px; width:fit-content; margin-top:10px; }
.rating summary:hover,.rating details[open] summary { color:var(--primary); }
.rating details[open] summary svg { transform:rotate(90deg); }
.rating details > div { padding:12px; border-radius:8px; background:var(--ui-bg-surface-soft); margin-top:8px; }
.rating small { color:var(--text-muted); font-size:12px; }
.rating p { white-space:pre-line; overflow-wrap:anywhere; margin:4px 0 0; font-size:13px; color:var(--text); line-height:1.75; }
</style>
