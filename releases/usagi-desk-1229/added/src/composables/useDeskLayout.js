import { onScopeDispose, readonly, ref } from 'vue'

// Use the same breakpoint for changing controls and their layout.
export function useDeskLayout() {
  const media = window.matchMedia('(min-width: 961px)')
  const desktop = ref(media.matches)
  const update = () => { desktop.value = media.matches }
  media.addEventListener('change', update)
  onScopeDispose(() => media.removeEventListener('change', update))
  return readonly(desktop)
}
