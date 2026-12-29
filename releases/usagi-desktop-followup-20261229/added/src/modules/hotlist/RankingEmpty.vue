<template>
  <section class="rank-empty" role="status">
    <Film :size="24" aria-hidden="true" />
    <strong>{{ title }}</strong>
    <p v-if="hint">{{ hint }}</p>
    <div>
      <button v-if="!hasAccounts && !archived && !failed" type="button" @click="emit('manage')">管理账号</button>
      <button v-if="filtered" type="button" @click="emit('clear')">查看全部账号</button>
      <button v-if="archived" type="button" @click="emit('window','3d')">返回实时榜单</button>
      <button v-if="wider && hasAccounts && !filtered && !archived && !failed" type="button" @click="emit('window', wider)">查看近 {{ wider.slice(0,-1) }} 天</button>
      <button v-if="!archived && (hasAccounts || failed)" type="button" @click="emit('retry')">重新读取</button>
    </div>
  </section>
</template>
<script setup>
import { computed } from 'vue'
import { Film } from 'lucide-vue-next'
const props = defineProps({ range: String, history: Boolean, breakout: Boolean, filtered: Boolean, hasAccounts: Boolean, failed: Boolean })
const emit = defineEmits(['clear','retry','window','manage'])
const wider = computed(() => ({ '24h':'3d', '3d':'7d', '7d':'30d' })[props.range])
const archived = computed(() => props.history || props.breakout)
const title = computed(() => {
  if (props.failed) return '暂时无法读取榜单'
  if (props.filtered) return '当前账号没有符合条件的作品'
  if (props.history) return '这份历史快照中没有作品'
  if (props.breakout) return '暂无点赞超过 10 万的作品'
  if (!props.hasAccounts) return '还没有添加对标账号'
  return `近 ${props.range === '24h' ? '24 小时' : props.range.slice(0,-1) + ' 天'}暂无上榜作品`
})
const hint = computed(() => {
  if (props.filtered || archived.value || props.failed) return ''
  return props.hasAccounts ? '如果账号最近发布过作品，请检查采集端是否仍在登录状态。' : '添加账号后即可抓取作品。'
})
</script>
<style scoped>
.rank-empty { display:grid; justify-items:center; align-content:center; gap:12px; text-align:center; padding:40px 15px; min-height:230px; grid-column:1/-1; background:var(--bg-card); border-radius:14px; color:var(--text-muted); border:1px solid var(--border); }
.rank-empty strong { color:var(--text); font-size:16px; }
.rank-empty p { margin:0; font-size:14px; }
.rank-empty div { display:flex; gap:8px; }
.rank-empty button { padding:7px 13px; font:inherit; font-size:13px; color:var(--text-dim); background:var(--panel-bg-soft); border:1px solid var(--border); border-radius:8px; cursor:pointer; }
.rank-empty button:first-child { color:var(--primary); background:var(--active-bg); border-color:transparent; font-weight:600; }
.rank-empty button:hover { border-color:var(--border-bright); }
</style>
