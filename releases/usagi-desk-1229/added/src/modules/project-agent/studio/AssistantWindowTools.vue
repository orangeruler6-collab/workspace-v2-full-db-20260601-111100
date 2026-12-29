<template>
  <div class="assistant-window-tools">
    <DeskMenu label="界面外观" aria-label="界面外观" title="界面外观" align="end"
      class="assistant-window-button" panel-class="assistant-palette" :chevron="false">
      <template #trigger><Palette :size="18"/></template>
      <template #default="{ close }">
        <div class="appearance-menu">
          <div role="group" aria-label="选择主题">
            <button type="button" v-for="theme in themes" :key="theme.id" class="appearance-choice"
              :aria-pressed="theme.id === active" :title="theme.hint" @click="$emit('theme', theme.id); close()">
              <i :style="{ background: theme.swatch }"></i>{{ theme.label }}
              <Check v-if="theme.id === active" :size="16"/>
            </button>
          </div>
        </div>
      </template>
    </DeskMenu>
    <button v-if="supported" type="button" class="assistant-window-button" :aria-pressed="full"
      :aria-label="label" :title="label" @click="toggle"><Minimize v-if="full"/><Maximize v-else/></button>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Check, Maximize, Minimize, Palette } from 'lucide-vue-next'
import DeskMenu from '../../../components/DeskMenu.vue'
import { useToast } from '../../../composables/useToast'

defineProps({ themes: Array, active: String })
defineEmits(['theme'])
const { showToast } = useToast()
const supported = Boolean(document.fullscreenEnabled)
const full = ref(Boolean(document.fullscreenElement))
const label = computed(() => full.value ? '退出全屏' : '全屏显示')
function sync() { full.value = Boolean(document.fullscreenElement) }
async function toggle() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch { showToast('浏览器未允许全屏，请检查窗口权限。', 'warning') }
  sync()
}
onMounted(() => document.addEventListener('fullscreenchange', sync))
onBeforeUnmount(() => document.removeEventListener('fullscreenchange', sync))
</script>
