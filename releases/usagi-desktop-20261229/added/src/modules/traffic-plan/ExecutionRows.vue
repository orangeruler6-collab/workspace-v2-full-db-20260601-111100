<template>
  <div ref="list" class="runs" :class="{cards:gap}" :aria-label="gap ? '播放差额速览' : '账号执行清单'">
    <div v-if="!gap" class="run-grid run-captions" aria-hidden="true">
      <span>账号 / 档期</span><span>实际播放 / 目标</span><span>播放差额</span><span>跟进状态</span><span>操作</span>
    </div>
    <article v-for="row in rows" :key="row.id" :class="['run', row.state, {opened:expanded.has(row.id)}]">
      <div class="run-grid">
        <button class="identity" type="button" :aria-expanded="expanded.has(row.id)"
          :aria-label="(expanded.has(row.id) ? '收起' : '展开') + row.name + '的执行明细'"
          :title="row.name+' · '+row.project" @click="toggle(row.id)">
          <ChevronRight :size="15" class="fold"/>
          <span><strong>{{ row.name }}</strong><small>{{ row.date }} · {{ row.group }}</small></span>
        </button>
        <div class="plays">
          <div><strong>{{ formatWan(row.actual) }} <span>/ {{ formatWan(row.target) }}</span></strong>
            <b>{{ row.target ? formatPercent(row.progress) : '—' }}</b></div>
          <span class="meter" :title="'实际 ' + formatNumber(row.actual) + ' · 申请 ' + formatNumber(row.planned) + ' · 目标 ' + formatNumber(row.target)">
            <i :style="{width:row.appliedProgress+'%'}"/><b :style="{width:row.progress+'%'}"/>
          </span>
        </div>
        <div class="deficit" :title="'播放差额 ' + formatNumber(row.gap)">
          <span v-if="gap">还差</span>
          <strong>{{ row.target ? formatWan(row.gap) : '—' }}</strong>
          <small v-if="gap && row.target">{{ formatPercent(row.gapProgress) }}</small>
        </div>
        <div class="tracking">
          <span :class="['badge',row.badge.level]" :title="row.badge.title">{{ row.badge.label }}</span>
          <small v-if="!gap && row.crm">{{ row.crm }}</small>
        </div>
        <div class="actions">
          <button type="button" class="toggle" :aria-expanded="expanded.has(row.id)" @click="toggle(row.id)">{{ expanded.has(row.id) ? '收起' : '明细' }}</button>
          <button type="button" v-if="row.gap > 0" class="fill" @click="$emit('cover',row.source)">补差额</button>
          <button type="button" class="apply" @click="$emit('apply',row.source)">申请投流</button>
        </div>
      </div>
      <div class="record" v-if="expanded.has(row.id)">
        <div class="context">
          <span>{{ row.project }}</span>
          <span>{{ row.applicationCount ? '已申请 ' + row.applicationCount + ' 期' : '待申请' }}</span>
          <span>申请播放 {{ formatWan(row.planned) }}</span>
          <span v-if="gap && row.crm">{{ row.crm }}</span>
          <span v-if="!gap && row.target">差额占比 {{ formatPercent(row.gapProgress) }}</span>
          <slot name="tracking" :execution="row.source"/>
        </div>
        <p v-if="row.badge.title" class="hint">{{ row.badge.title }}</p>
        <slot name="details" :execution="row.source"/>
      </div>
    </article>
    <slot v-if="!rows.length" name="empty"/>
  </div>
</template>

<script setup>
import { ref, watch, computed } from 'vue'
import { ChevronRight } from 'lucide-vue-next'
import { formatNumber, formatPercent, formatWan } from './formatters'

const props = defineProps({ rows: { type:Array, required:true }, gap:Boolean, projectId:[String,Number] })
defineEmits(['apply','cover'])
const expanded = ref(new Set())
const list = ref(null)
const allOpen = computed(() => props.rows.length > 0 && props.rows.every(row => expanded.value.has(row.id)))
function toggle(id) {
  if (expanded.value.has(id)) expanded.value.delete(id)
  else expanded.value.add(id)
}
function toggleAll() {
  expanded.value = new Set(allOpen.value ? [] : props.rows.map(row => row.id))
}
watch(() => props.projectId, () => expanded.value.clear())
watch([() => props.projectId, () => props.gap, () => props.rows.map(row => row.id).join('|')], () => {
  if (list.value) list.value.scrollTop = 0
})
defineExpose({toggleAll,allOpen})
</script>

<style scoped src="./styles/execution-rows.css"></style>
