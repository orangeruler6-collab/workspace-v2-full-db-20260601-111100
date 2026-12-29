<template>
  <ol class="ref-videos">
    <li v-for="(row,index) in items" :key="row.id || row.url || index" :class="{ chosen:selected && selected === row.id }">
      <span class="ref-index">{{ String(index+1).padStart(2,'0') }}</span>
      <div class="ref-summary">
        <component :is="publicVideoLink(row.url) ? 'a' : 'strong'" class="ref-name"
          :href="publicVideoLink(row.url) || undefined" target="_blank" rel="noopener noreferrer"
          :title="row.title || row.caption">
          <Play v-if="publicVideoLink(row.url)" :size="12" fill="currentColor" />{{ row.title || row.caption || '未命名视频' }}
          <ArrowUpRight v-if="publicVideoLink(row.url)" :size="13" />
        </component>
        <div class="ref-byline">
          <span>{{ row.platform === 'bilibili' ? 'B 站' : '抖音' }}</span>
          <span v-if="row.author" :title="row.author">{{ row.author }}</span>
          <span v-for="stat in referenceStats(row)" :key="stat.key">{{ stat.name }} {{ stat.value }}</span>
        </div>
        <p v-if="row.caption && row.caption !== row.title" :title="row.caption">{{ row.caption }}</p>
        <slot name="note" :row="row"></slot>
      </div>
      <slot name="actions" :row="row"></slot>
    </li>
  </ol>
</template>
<script setup>
import { Play, ArrowUpRight } from 'lucide-vue-next'
import { publicVideoLink, referenceStats } from './references.mjs'
defineProps({ items: { type:Array, required:true }, selected:[String, Number] })
</script>
<style scoped>
.ref-videos { display:grid; gap:0; margin:0; list-style:none; padding:0; min-width:0; }
.ref-videos li { display:flex; align-items:flex-start; gap:12px; min-width:0; padding:14px 8px; border-bottom:1px solid var(--divider); }
.ref-videos li:last-child { border:0; }
.ref-videos .chosen { background:var(--active-bg); border-radius:12px; }
.ref-index { color:var(--text-muted); font-size:13px; line-height:22px; font-weight:600; font-variant-numeric:tabular-nums; }
.ref-videos li:nth-child(-n+3) .ref-index { color:var(--primary); }
.ref-summary { display:grid; min-width:0; flex:1; gap:6px; overflow-wrap:anywhere; }
.ref-name { font-size:15px; font-weight:620; color:var(--text); line-height:1.55; text-decoration:none; }
.ref-name svg { vertical-align:-1px; margin-right:6px; color:var(--primary); }
.ref-name svg:last-child { margin-left:4px; color:var(--text-muted); }
.ref-name[href]:hover { color:var(--primary); text-decoration:underline; }
.ref-byline { display:flex; flex-wrap:wrap; align-items:center; gap:4px 12px; color:var(--text-muted); font-size:12px; line-height:19px; font-variant-numeric:tabular-nums; }
.ref-byline span { max-width:100%; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.ref-byline span:first-child { background:var(--surface2); color:var(--text-dim); border-radius:5px; padding:0 6px; }
.ref-summary p { display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; font-size:13px; line-height:1.6; color:var(--text-dim); margin:1px 0 0; }
</style>
