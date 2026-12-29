<template>
  <label class="ranking-search">
    <Search :size="14" aria-hidden="true" />
    <input ref="field" v-model="value" type="search" placeholder="搜标题、账号" autocomplete="off" maxlength="100"
      aria-label="搜索视频标题或账号" @keydown.esc.stop="clear" />
    <button v-if="value" type="button" aria-label="清空视频搜索" @click="clear"><X :size="14" /></button>
  </label>
</template>

<script setup>
import { computed, ref } from 'vue'
import { Search, X } from 'lucide-vue-next'
const props = defineProps({ modelValue: String })
const emit = defineEmits(['update:modelValue'])
const value = computed({ get: () => props.modelValue, set: text => emit('update:modelValue', text) })
const field = ref(null)
function clear() {
  value.value = ''
  field.value?.focus()
}
</script>

<style scoped>
.ranking-search {
  display:flex; align-items:center; flex:1 1 140px; width:clamp(130px,14vw,215px); min-width:125px; max-width:250px;
  height:32px; padding:0 9px; gap:6px; border-radius:9px; border:1px solid var(--border); color:var(--text-muted);
  background:var(--bg-card); cursor:text;
}
.ranking-search:focus-within { border-color:var(--border-bright); box-shadow:0 0 0 2px var(--focus-ring); }
label.ranking-search input[type=search] {
  flex:1; min-width:0; height:100%; width:0; outline:0; background:none; border:none; padding:0; margin:0;
  border-radius:0; box-shadow:none; color:var(--text); font:inherit; font-size:13px;
}
.ranking-search input::placeholder { color:var(--text-muted); font-weight:400; }
.ranking-search input::-webkit-search-cancel-button { appearance:none; }
.ranking-search button { border:none; background:none; display:grid; place-items:center; padding:2px; color:inherit; cursor:pointer; border-radius:4px; }
.ranking-search button:hover { background:var(--surface2); color:var(--text); }
</style>
