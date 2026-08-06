import { request } from './client'
export const loadDeliveryDashboard = () => request('/api/delivery/dashboard', { method: 'POST', body: {} })
export const syncDeliveryDashboard = () => request('/api/delivery/sync', { method: 'POST', body: {} })
