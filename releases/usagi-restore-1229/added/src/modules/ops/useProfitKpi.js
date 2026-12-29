import { computed, onActivated, onDeactivated, onMounted, onUnmounted, shallowRef, watch } from 'vue'
import { fetchProfitKpiTargets, watchProfitKpi } from '../../api/profit'
import { profitKpiForPeriod } from './profitKpi.mjs'

export function useProfitKpi(year, month, group, managing) {
  const plan = shallowRef(null)
  const goal = computed(() => profitKpiForPeriod(plan.value, year.value, month.value, group.value))
  let active = false
  let pending
  let stream
  let reconnect
  let lastNotice

  function visible() {
    return active && !managing.value && !document.hidden
  }

  function listen(period) {
    if (!visible() || stream || !plan.value?.revision) return
    const controller = new AbortController()
    stream = controller
    lastNotice = plan.value.revision
    watchProfitKpi(period, controller.signal, revision => {
      if (stream !== controller || !revision || revision === lastNotice) return
      lastNotice = revision
      if (revision !== plan.value?.revision) reload()
    }).catch(() => {}).finally(() => {
      if (stream !== controller) return
      stream = null
      // The first event after reconnect includes the current version. It
      // catches up on missed saves without periodically reloading the plan.
      reconnect = window.setTimeout(() => {
        if (visible() && period === Number(year.value)) {
          if (plan.value?.revision) listen(period)
          else reload()
        }
      }, 5000)
    })
  }

  function reload() {
    if (!visible()) return
    const period = Number(year.value)
    pending?.abort()
    const request = new AbortController()
    pending = request
    const timeout = setTimeout(() => request.abort(), 12000)
    if (goal.value.state === 'error') plan.value = null
    request.done = fetchProfitKpiTargets(period, request.signal).then(response => {
      if (pending !== request || period !== Number(year.value)) return
      plan.value = response?.year === period ? response : { year: period }
      listen(period)
    }).catch(() => {
      if (pending === request && period === Number(year.value)) plan.value = { year: period }
    }).finally(() => {
      clearTimeout(timeout)
      if (pending === request) pending = null
    })
    return request.done
  }

  async function waitForRead() {
    while (pending) await pending.done
  }

  function reset() {
    window.clearTimeout(reconnect)
    stream?.abort()
    stream = null
    pending?.abort()
    pending = null
    plan.value = null
    reload()
  }

  watch([year, managing], reset)

  function activate() {
    if (active) return
    active = true
    document.addEventListener('visibilitychange', reset)
    reload()
  }

  function deactivate() {
    if (!active) return
    active = false
    document.removeEventListener('visibilitychange', reset)
    reset()
  }

  onMounted(activate)
  onActivated(activate)
  onDeactivated(deactivate)
  onUnmounted(deactivate)
  return { goal, reload, waitForRead }
}
