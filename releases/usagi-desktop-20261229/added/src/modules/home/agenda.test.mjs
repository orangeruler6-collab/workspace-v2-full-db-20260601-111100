import test from 'node:test'
import assert from 'node:assert/strict'
import { agendaOwner, canManageDepartment, dateKey, dueDate, dueText, homeLists, localItems } from './agenda.mjs'

test('members see only their assignments and managers see team priorities without inheriting others’ tasks', () => {
  const user = { id:8, role:'member', username:'demo', display_name:'小夏' }
  const personal = [{ id:'4', title:'周计划', status:'open', important:false }]
  const shared = [
    {id:4, title:'一稿', status:'open', important:'1', assignee:'小夏', due_at:'2026-12-29T14:00'},
    {id:5, title:'录制', status:'open', important:1, assignee:'林林', due_at:'2026-12-29T11:00'},
    {id:6, title:'检查', status:'done', important:1, assignee:'demo'},
    {id:7, title:'拍摄', status:'done', important:1, assignee:'林林'}
  ]
  const staff = homeLists(personal,shared,user)
  const lead = homeLists(personal,shared,{ ...user, title:'组长' })
  assert.equal(canManageDepartment(user), false)
  assert.deepEqual(staff.priority.map(r=>r.id),[4])
  assert.deepEqual(lead.priority.map(r=>r.id),[5,4])
  assert.deepEqual(lead.pending.map(r=>r.key),['schedule/4','local/4'])
  assert.deepEqual(lead.completed.map(r=>r.key),['schedule/6'])
  assert.equal(agendaOwner(user),'8')
})

test('invalid storage and missing due dates are tolerated, dates use the local day', () => {
  assert.deepEqual(localItems([null,{}, {id:'test',title:''}]),[])
  assert.deepEqual(localItems({}),[])
  assert.equal(dueDate({due_at:'n/a'}),null)
  assert.equal(dueText({},new Date()),'')
  const noon = new Date(2026,11,29,12,30)
  assert.equal(dateKey(noon),'2026-12-29')
  assert.equal(dueText({due_at:'2026-12-29T18:30'},noon),'今天 18:30')
})
