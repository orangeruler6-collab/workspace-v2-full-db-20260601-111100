import { request } from './client'

export function listTeamReminders() {
  return request('/api/team-reminders/list', { method: 'POST', body: {} })
}

export function markTeamReminderRead(id) {
  return request('/api/team-reminders/read', { method: 'POST', body: { id } })
}

export function saveTeamReminder(payload) {
  return request('/api/team-reminders/save', { method: 'POST', body: payload })
}

export function endTeamReminder(id) {
  return request('/api/team-reminders/delete', { method: 'POST', body: { id } })
}
