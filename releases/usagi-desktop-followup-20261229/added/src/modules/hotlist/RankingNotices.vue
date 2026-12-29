<template>
  <div v-if="message || warning || error || fallback" class="ranking-notices">
    <div v-if="message" role="status" class="ranking-note">{{ message }}</div>
    <div v-if="warning || error" class="ranking-note" :class="error ? 'issue' : 'warning'" role="alert">
      <AlertCircle :size="16" aria-hidden="true" /><span>{{ error || warning }}</span>
      <button v-if="error" type="button" :disabled="busy" @click="emit('retry')">重载榜单</button>
    </div>
    <div v-if="fallback" class="ranking-note warning" role="status">
      <History :size="16" aria-hidden="true" /><span>近 3 天暂无作品，当前显示近 7 天榜单。</span>
      <button type="button" :disabled="busy" @click="emit('restore')">重查近 3 天</button>
    </div>
  </div>
</template>
<script setup>
import { AlertCircle, History } from 'lucide-vue-next'
defineProps({ message: String, warning: String, error: String, fallback: Boolean, busy: Boolean })
const emit = defineEmits(['retry','restore'])
</script>
<style scoped>
.ranking-notices { display:grid; gap:6px; flex:none; }
.ranking-note { display:flex; align-items:center; gap:8px; border-radius:10px; padding:10px 14px; background:var(--success-bg); color:var(--success-text); font-size:13px; }
.warning { color:var(--warning-text); background:var(--warning-bg); }
.issue { color:var(--danger-text); background:var(--danger-bg); }
.ranking-note button { margin-left:auto; flex:none; font:inherit; font-weight:600; color:inherit; background:none; border:0; cursor:pointer; text-decoration:underline; text-underline-offset:3px; }
.ranking-note button:disabled { opacity:.55; cursor:wait; }
</style>
