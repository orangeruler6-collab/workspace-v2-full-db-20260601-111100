<template>
  <label class="planner-search">
    <Search :size="15"/>
    <input type="search" v-model="term" :aria-label="label" :placeholder="placeholder" />
    <button v-if="term" type="button" aria-label="清空搜索" @click="term=''"><X :size="14"/></button>
  </label>
</template>
<script setup>
import { Search, X } from 'lucide-vue-next'
import { computed } from 'vue'
const props = defineProps({
  label: String,
  placeholder: String,
  modelValue: { type: String, default: '' }
})
const emit = defineEmits(['update:modelValue'])
const term = computed({ get: () => props.modelValue, set: value => emit('update:modelValue',value) })
</script>
