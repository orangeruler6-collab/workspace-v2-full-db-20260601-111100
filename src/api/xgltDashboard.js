import { request } from './client'

export function loadXgltDashboard(query = {}) {
  return request('/api/xglt/dashboard', { method: 'POST', body: query })
}

export function syncXgltDashboard(payload = {}) {
  return request('/api/xglt/sync', { method: 'POST', body: payload })
}

export function backfillXgltDashboard(months = 12) {
  return request('/api/xglt/backfill', { method: 'POST', body: { months } })
}
