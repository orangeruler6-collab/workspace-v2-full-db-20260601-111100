<template>
  <slot v-if="inline" :close="close" />
  <button v-else ref="anchor" type="button" class="desk-trigger" v-bind="$attrs"
    aria-haspopup="dialog" :aria-expanded="open" :aria-controls="open ? id : undefined"
    @click="toggle" @keydown.down.prevent="show">
    <slot name="trigger" />
    <ChevronDown v-if="chevron" class="desk-chevron" :size="14" aria-hidden="true" />
  </button>
  <Teleport to="body">
    <section v-if="open" ref="panel" :id="id" role="dialog" :aria-label="label"
      class="desk-flyout" :class="panelClass" :style="position" tabindex="-1"
      @keydown.esc.prevent.stop="close()" @keydown.tab="handleTab">
      <header class="desk-flyout-title">
        <strong>{{ label }}</strong>
        <button type="button" :aria-label="'关闭' + label" @click="close()"><X :size="15" /></button>
      </header>
      <slot :close="close" />
    </section>
  </Teleport>
</template>

<script setup>
import { nextTick, onBeforeUnmount, onDeactivated, ref, useId, watch } from 'vue'
import { ChevronDown, X } from 'lucide-vue-next'

defineOptions({ inheritAttrs: false })
const props = defineProps({
  label: { type: String, required: true },
  inline: Boolean,
  panelClass: String,
  chevron: { type: Boolean, default: true },
  align: { type: String, default: 'start' }
})
const id = useId()
const anchor = ref(null)
const panel = ref(null)
const open = ref(false)
const position = ref({})
let resizeObserver

function place() {
  if (!panel.value || !anchor.value || !open.value) return
  const box = anchor.value.getBoundingClientRect()
  if (!box.width || box.bottom < 0 || box.top > window.innerHeight) return close(false)
  const { width, height } = panel.value.getBoundingClientRect()
  const x = props.align === 'end' ? box.right - width : box.left
  const y = box.bottom + height + 16 > window.innerHeight && box.top > height + 16
    ? box.top - height - 7 : box.bottom + 7
  position.value = {
    left: Math.max(10, Math.min(x, window.innerWidth - width - 10)) + 'px',
    top: Math.max(10, Math.min(y, window.innerHeight - height - 10)) + 'px'
  }
}
function outside(event) {
  if (!panel.value?.contains(event.target) && !anchor.value?.contains(event.target)) close(false)
}
function focusables() {
  return [...panel.value.querySelectorAll('button:enabled, input:enabled, select:enabled, a[href], [tabindex="0"]')]
    .filter(el => el.getClientRects().length)
}
function handleTab(event) {
  const items = focusables()
  const edge = event.shiftKey ? items[0] : items.at(-1)
  if (event.target !== edge) return
  // A portal sits at the end of body. Continue from the trigger in document order.
  anchor.value?.focus({ preventScroll: true })
  close(false)
}
async function show() {
  if (open.value) return
  position.value = { visibility: 'hidden' }
  open.value = true
  await nextTick()
  if (!open.value || !panel.value) return
  place()
  resizeObserver = new ResizeObserver(place)
  resizeObserver.observe(panel.value)
  document.addEventListener('pointerdown', outside, true)
  document.addEventListener('focusin', outside)
  window.addEventListener('scroll', place, true)
  window.addEventListener('resize', place)
  await nextTick()
  if (!open.value || !panel.value) return
  const items = focusables()
  const current = items.find(el => el.matches('[aria-pressed="true"], .active'))
  const target = current || items[1] || items[0] || panel.value
  target.focus({ preventScroll: true })
}
function close(restore = true) {
  if (!open.value) return
  open.value = false
  resizeObserver?.disconnect()
  document.removeEventListener('pointerdown', outside, true)
  document.removeEventListener('focusin', outside)
  window.removeEventListener('scroll', place, true)
  window.removeEventListener('resize', place)
  if (restore) anchor.value?.focus({ preventScroll: true })
}
function toggle() { if (open.value) close(); else show() }
watch(() => props.inline, () => close(false))
onDeactivated(() => close(false))
onBeforeUnmount(() => close(false))
defineExpose({ show, close })
</script>
