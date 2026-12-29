<template>
  <div class="metric-arc" :class="{ 'is-empty': !valid, 'is-long': display.length > 6 }" role="img" :aria-label="label + ' ' + display" :title="label + ' ' + display">
    <svg viewBox="0 0 80 80" aria-hidden="true">
      <circle cx="40" cy="40" r="36" stroke="var(--arc-track, var(--surface3))"/>
      <circle v-if="valid && rate > 0" cx="40" cy="40" r="36" pathLength="100" transform="rotate(-90 40 40)"
        :stroke-dasharray="`${Math.min(100, rate)} 100`" stroke="var(--arc-color, var(--primary))"/>
    </svg>
    <div><b>{{ display }}</b><small>{{ label }}</small></div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
const props = defineProps({ value: [String, Number], total: [String, Number], label: { type: String, required: true } })
const valid = computed(() => props.value != null && props.value !== '' && Number.isFinite(Number(props.value)) && Number.isFinite(Number(props.total)) && Number(props.total) > 0)
const rate = computed(() => valid.value ? Math.round(Number(props.value) / Number(props.total) * 1000) / 10 : 0)
const display = computed(() => valid.value ? `${rate.value}%` : '—')
</script>

<style scoped>
.metric-arc { flex: none; position: relative; display: grid; place-items: center; width: var(--arc-size,78px); aspect-ratio: 1; text-align: center; }
.metric-arc svg { position: absolute; inset: 0; width: 100%; height: 100%; fill: none; stroke-width: 6.5; }
.metric-arc div { font-variant-numeric: tabular-nums; display: grid; gap: 2px; line-height: 1.12; position: relative; }
.metric-arc div b { font-size: 13px; font-weight: 700; color: var(--text); }
.metric-arc.is-empty { --arc-track: var(--surface3) !important; }
.metric-arc.is-long div b { font-size: 10px; }
.metric-arc div small { font-size: 11px; color: var(--text-muted); font-weight: 500; }
@media (prefers-reduced-motion:no-preference) { circle { transition: stroke-dasharray .35s ease; } }
</style>
