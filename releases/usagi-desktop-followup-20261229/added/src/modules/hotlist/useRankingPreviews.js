import { onActivated, onBeforeUnmount, onDeactivated, onMounted, shallowRef, watch } from 'vue'
import { mediaTarget } from '../ideas/playback.mjs'

// The ranking and its local posters are served by different endpoints. A cache
// probe never queues a download, even while the server is warming the top ten.
export function useRankingPreviews(rows, { retry = false } = {}) {
  const previews = shallowRef({})
  let active = false, controller, timer

  function stop() {
    clearTimeout(timer)
    controller?.abort()
    controller = null
  }

  async function probe(attempt = 0) {
    stop()
    if (!active || document.hidden) return
    const targets = rows().map(mediaTarget).filter(Boolean).slice(0, 30)
    const missing = targets.filter(t => !previews.value[t.key]?.coverUrl)
    if (!missing.length) return
    const request = new AbortController()
    controller = request
    try {
      const { checkVideoMediaPreviewCache } = await import('../../api/tools')
      if (request.signal.aborted) return
      const result = await checkVideoMediaPreviewCache(
        missing.map(({ platform, url }) => ({ platform, url })), 'douyin-hotlist', { signal: request.signal }
      )
      if (request.signal.aborted) return
      const next = { ...previews.value }
      for (const { key } of missing) {
        const hit = result?.items?.[key]
        if (hit?.coverUrl || hit?.mediaUrl) {
          next[key] = { ...next[key], ...hit, mediaUrl: hit.mediaUrl || next[key]?.mediaUrl }
        }
      }
      previews.value = next
    } catch { /* The title and the original link remain usable without posters. */ }
    if (request.signal.aborted) return
    controller = null
    const delay = [8000, 30000, 60000][attempt]
    if (retry && delay && missing.some(t => !previews.value[t.key]?.coverUrl)) {
      timer = setTimeout(() => probe(attempt + 1), delay)
    }
  }

  function update() {
    previews.value = {}
    void probe()
  }
  function visibilityChanged() {
    if (document.hidden) stop()
    else void probe()
  }
  function start() {
    if (active) return
    active = true
    document.addEventListener('visibilitychange', visibilityChanged)
    void probe()
  }
  function dispose() {
    active = false
    stop()
    previews.value = {}
    document.removeEventListener('visibilitychange', visibilityChanged)
  }
  watch(rows, update)
  onMounted(start)
  onActivated(start)
  onDeactivated(dispose)
  onBeforeUnmount(dispose)
  return previews
}
