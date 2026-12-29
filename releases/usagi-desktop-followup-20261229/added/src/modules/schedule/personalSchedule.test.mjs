import test from 'node:test'
import assert from 'node:assert/strict'
import { isMyScheduleItem, scheduleLists, scheduleNames, personalSchedule, scheduleWeekOffset } from './personalSchedule.mjs'

const user = { username: 'xia', display_name: '小夏', real_name: '夏夏', role: 'admin' }
const task = { id: 9, account: '一号', person: '小夏', date: '2026-12-29', content: '跨年视频', type: '日常' }
const other = { ...task, id: 8, person: '小夏天' }

test('only the owner and actual collaborators appear, even for an administrator', () => {
  const rows = personalSchedule([
    other, task, task, { ...task, id: 10, person: ' xia ' }, { ...task, id: 11, person: '夏夏' },
    { ...other, id: 12, participants_json: '[{"person":"林林"},{"person":"小夏","roles":["配音","后期"]}]' },
    { ...other, id: 13, participants: [{ name: '小夏' }] },
    { ...other, id: 14, participants_json: '小夏：文案；林林：后期' },
    { ...other, id: 15, parallel_person: '夏夏' },
    { ...other, id: 16, participants_json: '["小夏天"]' },
    { ...task, id: 17, schedule_hidden: 1 }, { ...task, id: 18, person: '__deleted__' },
    { ...task, id: 19, account: '部门待办' }, { ...task, id: 20, status: 'cancelled' }, null
  ], user)
  assert.deepEqual(rows.map(row => row.id), ['9','10','11','12','13','14','15'])
  assert.equal(rows[3].roles, '配音、后期')
  assert.equal(rows[4].shared, true)
  assert.deepEqual(personalSchedule([task], {}), [])
  assert.equal(isMyScheduleItem({ _parallel_items: [other, task] }, scheduleNames(user)), true)
  assert.equal(isMyScheduleItem({ ...task, todo: {} }, scheduleNames(user)), false)
  assert.equal(isMyScheduleItem(other, scheduleNames(user)), false)
})

test('dates group today first, retain unplanned tasks and respect board publishing and lock rules', () => {
  const lists = scheduleLists(personalSchedule([
    { ...task, id: 1, date: '2026-12-28' },
    { ...task, id: 2, date: '2026-12-30' },
    { ...task, id: 3, date: '2027-01-01' },
    { ...task, id: 4, date: '', status: 'done' },
    { ...task, id: 5, workflow_stage: '已发布' },
    { ...task, id: 6, date: '2026-02-30' },
    { ...task, id: 7, date: '2026-12-23', status: 'delayed', signed_schedule_id: 50, signed_status: 'locked' },
    { ...task, id: 8, signed_schedule_id: 46, signed_status: 'inquiry' },
    { ...task, id: 9, date: '2026-12-29T05:30:00' }
  ], user), '2026-12-29')
  assert.equal(lists.todayCount, 2)
  assert.deepEqual(lists.overdue.map(row => row.id), ['8','1'])
  assert.deepEqual(lists.published.map(row => row.id), ['5','4'])
  assert.deepEqual(lists.pending.map(row => row.label), ['今天','今天','明天','01/01','昨天','12/23','待定'])
  assert.equal(scheduleWeekOffset('2026-12-28', '2027-01-03'), 0)
  assert.equal(scheduleWeekOffset('2026-12-28', '2027-01-04'), 1)
  assert.equal(scheduleWeekOffset('2026-12-28', '2026-12-27'), -1)
  assert.equal(scheduleWeekOffset('2026-12-28', ''), 0)
})
