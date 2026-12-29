import { ref, onActivated, onDeactivated, onMounted, onBeforeUnmount } from 'vue'
import {
  discardIncompleteRanking, loadDouyinHotlist, loadDouyinHotlistBreakouts, loadDouyinHotlistHistory,
  loadDouyinHotlistHistorySnapshot, peekDouyinHotlistCache, refreshDouyinHotlist
} from '../../api/styleWorkbench'
import { rankingIssue, readRanking, refreshFeedback } from './ranking.mjs'

/** Full and lite boards must agree on which time interval their rows represent. */
export function useRanking(selectedAccountId, selectedPlatform, selectedBoard) {
  const loading = ref(false), refreshing = ref(false)
  const error = ref(''), message = ref(''), warning = ref('')
  const snapshot = ref(peekDouyinHotlistCache({ window: '3d' }))
  const selectedWindow = ref('3d'), selectedHistoryId = ref(''), historyEntries = ref([])
  const breakoutMode = ref(false), breakoutSnapshot = ref(null), fallback = ref(false)
  let returnView = null, sequence = 0, disposed = false, active = true, lastRead = 0
  let automatic = true

  function show(view) {
    snapshot.value = view.data
    selectedWindow.value = view.range
    selectedHistoryId.value = view.history || ''
    fallback.value = Boolean(view.fallback)
    breakoutMode.value = Boolean(view.breakout)
    lastRead = Date.now()
  }

  async function loadAll(force = false, target = {}) {
    const id = ++sequence
    const history = target.history ?? selectedHistoryId.value
    const breakout = target.breakout ?? breakoutMode.value
    const range = target.range || (fallback.value ? '3d' : selectedWindow.value)
    loading.value = true
    error.value = ''
    if (!refreshing.value) message.value = ''
    try {
      let view
      if (breakout) {
        const data = await loadDouyinHotlistBreakouts(100000)
        view = { data, range: selectedWindow.value, breakout: true }
      } else if (history) {
        const data = await loadDouyinHotlistHistorySnapshot(history)
        view = { data, range, history }
      } else {
        view = await readRanking(loadDouyinHotlist, { range, force, allowFallback: automatic })
      }
      if (disposed || id !== sequence) return false
      if (!Array.isArray(view.data?.items)) throw new Error('榜单数据不完整')
      if (breakout) breakoutSnapshot.value = view.data
      if (target.resetAccount) selectedAccountId.value = 'all'
      warning.value = ''
      show(view)
      return true
    } catch (problem) {
      if (id === sequence && !disposed) {
        error.value = rankingIssue(problem) + (snapshot.value?.items?.length ? ' 当前保留上次读取的榜单。' : '')
      }
      return false
    } finally {
      if (id === sequence) loading.value = false
    }
  }

  async function preloadBreakouts() {
    try {
      const data = await loadDouyinHotlistBreakouts(100000)
      if (!disposed && !breakoutMode.value && data?.items) breakoutSnapshot.value = data
    } catch { /* Secondary data never replaces a readable live ranking. */ }
  }

  async function loadHistory() {
    try {
      const data = await loadDouyinHotlistHistory(40)
      if (!disposed) historyEntries.value = data.history || []
    } catch { /* The last loaded list is still usable. */ }
  }

  function selectWindow(range, force = false) {
    automatic = false
    return loadAll(force, { range, history: '', breakout: false, resetAccount: true })
  }

  async function changeHistory(event) {
    const select = event.target
    const history = select.value
    if (!await loadAll(false, { history, breakout: false, resetAccount: true })) select.value = selectedHistoryId.value
  }

  function toggleBreakoutMode() {
    if (loading.value || !breakoutSnapshot.value) return
    error.value = warning.value = ''
    if (!refreshing.value) message.value = ''
    selectedAccountId.value = 'all'
    if (breakoutMode.value && returnView) {
      show(returnView)
      returnView = null
      return
    }
    returnView = { data: snapshot.value, range: selectedWindow.value, history: selectedHistoryId.value, fallback: fallback.value }
    show({ data: breakoutSnapshot.value, range: selectedWindow.value, breakout: true })
  }

  async function accountsChanged(data) {
    if (disposed) return
    if (selectedHistoryId.value || breakoutMode.value || selectedWindow.value !== '3d') {
      await loadAll(true)
      return
    }
    ++sequence
    loading.value = false
    show({ data, range: '3d' })
  }

  async function refreshHotlist() {
    if (refreshing.value || loading.value) return
    refreshing.value = true
    error.value = warning.value = ''
    message.value = '正在准备采集…'
    const range = fallback.value ? '3d' : selectedWindow.value
    const origin = snapshot.value
    const started = sequence
    try {
      const result = await refreshDouyinHotlist({ window: range, limit: 40 }, task => {
        if (!disposed && task?.status === 'running') message.value = `正在采集账号 ${task.processed || 0}/${task.requested || 0}…`
      })
      if (disposed) return
      message.value = ''
      if (!Array.isArray(result?.items)) throw new Error('榜单数据不完整')
      // A refresh can take several minutes. Never replace a different view the
      // operator chose while waiting, or relabel an old snapshot as live.
      const sameView = started === sequence && origin === snapshot.value && !selectedHistoryId.value && !breakoutMode.value
      const feedback = refreshFeedback(result, selectedPlatform.value, sameView ? origin : null)
      if (feedback.keepPrevious) discardIncompleteRanking(range, result.items)
      if (sameView && !feedback.keepPrevious) show({ range, data: result })
      if (feedback.warning) {
        warning.value = feedback.keepPrevious
          ? `${feedback.text} 当前保留上次读取的榜单。`
          : feedback.text
      } else {
        message.value = sameView ? feedback.text : '采集完成，已保留当前视图。'
      }
      void loadHistory()
      void preloadBreakouts()
    } catch (problem) {
      if (disposed) return
      message.value = ''
      error.value = rankingIssue(problem, 'refresh')
      if (snapshot.value?.items?.length) error.value += ' 当前保留上次读取的榜单。'
    } finally {
      refreshing.value = false
    }
  }

  function checkWhenVisible() {
    if (document.hidden || !active || disposed || loading.value || refreshing.value) return
    if (selectedBoard.value === 'manual' || selectedHistoryId.value || breakoutMode.value) return
    if (fallback.value || !snapshot.value?.items?.length || Date.now() - lastRead > 60000) void loadAll(true)
  }
  onMounted(() => document.addEventListener('visibilitychange', checkWhenVisible))
  onActivated(() => {
    if (active) return
    active = true
    checkWhenVisible()
  })
  onDeactivated(() => { active = false })
  onBeforeUnmount(() => {
    disposed = true
    ++sequence
    document.removeEventListener('visibilitychange', checkWhenVisible)
  })
  return {
    snapshot, selectedWindow, selectedHistoryId, historyEntries, breakoutMode, breakoutSnapshot,
    loading, refreshing, message, error, warning, fallback, selectWindow, changeHistory,
    loadAll, loadHistory, preloadBreakouts, toggleBreakoutMode, refreshHotlist, accountsChanged
  }
}
