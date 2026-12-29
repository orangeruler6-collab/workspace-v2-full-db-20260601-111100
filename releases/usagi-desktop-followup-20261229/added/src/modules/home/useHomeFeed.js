import { onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, shallowRef, watch } from 'vue'

// The home page is kept alive. Cancel reads when the account, permissions or
// visible page change, and keep the last successful snapshot on a failed refresh.
export function useHomeFeed(identity, read) {
  const items = shallowRef(null), loading = ref(false), failed = ref(false)
  let controller, active = false, lastRequest = 0
  function stop() {
    controller?.abort()
    controller = null
    loading.value = false
  }
  async function refresh() {
    if (!active || !identity.value) return
    stop()
    const request = new AbortController()
    controller = request
    const timeout = setTimeout(() => request.abort(), 25000)
    lastRequest = Date.now()
    loading.value = true
    failed.value = false
    try {
      const result = await read(request.signal)
      if (controller !== request) return
      if (request.signal.aborted || !Array.isArray(result)) throw new Error('数据暂不可用')
      items.value = result
    } catch {
      if (controller === request) failed.value = true
    } finally {
      clearTimeout(timeout)
      if (controller === request) stop()
    }
  }
  function onVisible() {
    if (!document.hidden && !loading.value && Date.now() - lastRequest > 60000) refresh()
  }
  function start() {
    if (active) return
    active = true
    refresh()
    document.addEventListener('visibilitychange', onVisible)
  }
  function leave() {
    active = false
    stop()
    document.removeEventListener('visibilitychange', onVisible)
  }
  watch(identity, () => {
    stop()
    items.value = null
    failed.value = false
    refresh()
  }, { flush: 'sync' })
  onMounted(start)
  onActivated(start)
  onDeactivated(leave)
  onBeforeUnmount(leave)
  return { items, loading, failed, refresh }
}
