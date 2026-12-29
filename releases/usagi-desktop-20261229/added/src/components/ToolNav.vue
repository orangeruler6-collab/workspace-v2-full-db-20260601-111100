<template>
  <nav class="tool-nav" :aria-label="name">
    <button type="button" v-for="item in items" :key="item.id"
      :aria-pressed="modelValue === item.id" :class="{ active: modelValue === item.id }"
      @click="$emit('update:modelValue', item.id)">
      <span :style="{ '--tone': item.color || 'var(--primary)' }">
        <component :is="item.icon" :size="18" :stroke-width="2" aria-hidden="true" />
      </span>
      <strong>{{ item.label }}</strong>
      <em v-if="item.count > 0">{{ item.count }}</em>
      <i v-if="item.busy" title="处理中" aria-label="处理中"></i>
    </button>
    <div v-if="$slots.default" class="tool-nav-tail"><slot /></div>
  </nav>
</template>
<script setup>
defineProps({ modelValue: String, items: Array, name: String })
defineEmits(['update:modelValue'])
</script>
<style scoped>
.tool-nav {
  flex: none; min-width: 0; display: flex; align-items: center; flex-wrap: wrap;
  border-radius: 14px; border: 1px solid var(--border); box-shadow: var(--shadow);
  background: var(--surface); padding: 0 10px; gap: 3px; container: tool-navigation / inline-size;
}
.tool-nav button {
  display: inline-flex; gap: 9px; align-items: center; justify-content: center; min-height: 58px; padding: 0 14px;
  font: inherit; color: var(--text-dim); font-size: 14px; line-height: 1.4; border: 0; margin: 0;
  background: none; cursor: pointer; position: relative; white-space: nowrap;
}
.tool-nav em { padding:2px 6px; font-size:12px; border-radius:6px; color:currentColor; background:var(--ui-bg-surface-soft); font-style:normal; }
.tool-nav strong { font-weight: 540; color: inherit; }
.tool-nav button span {
  width: 31px; height: 31px; border-radius: 9px; display: grid; place-items: center;
  color: var(--tone); background: color-mix(in srgb,var(--tone) 10%,var(--surface));
}
.tool-nav button:hover strong,.tool-nav button.active strong { color: var(--primary); }
.tool-nav button.active strong { font-weight: 650; }
.tool-nav button.active::after {
  content: ''; position: absolute; height: 3px; background: var(--primary); border-radius: 3px;
  bottom: -1px; left: 14px; right: 14px;
}
.tool-nav button:focus-visible { outline: 2px solid var(--primary); outline-offset: -3px; border-radius: 8px; }
.tool-nav button i { width: 7px; height: 7px; border-radius: 50%; background: var(--primary); }
.tool-nav-tail { margin-left: auto; padding: 0 8px; font-size: 13px; color: var(--text-muted); display: inline-flex; gap: 8px; align-items: center; }
@container tool-navigation (max-width: 976px) {
  .tool-nav button { font-size: 13px; gap: 7px; padding-inline: 9px; }
  .tool-nav button span { width: 26px; height: 26px; border-radius: 7px; }
  .tool-nav button.active::after { left: 8px; right: 8px; }
}
</style>
