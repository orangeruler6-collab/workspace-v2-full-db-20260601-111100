import { request } from './client'

export function loadHotspotRadar(viewer = {}) {
  return request('/api/hotspot-radar', { query: viewer })
}

export function refreshHotspotRadar(viewer = {}) {
  return request('/api/hotspot-radar/refresh', { method: 'POST', body: viewer })
}

export function rateHotspotRadar(payload) {
  return request('/api/hotspot-radar/feedback', { method: 'POST', body: payload })
}
