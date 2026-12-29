import test from 'node:test'
import assert from 'node:assert/strict'
import { filterDirectory, memberStatus } from './memberFilters.mjs'

test('employment overrides activation, pending precedes disabled and the other filters scope the counters', () => {
  const rows = [
    { id:1, display_name:'小夏', username:'DEMO', active:true, group_name:'一组', erp_linked:true },
    { id:2, display_name:'夏天', is_pending:true, active:false, group_name:'一组' },
    { id:3, is_on_job:0, is_pending:true, active:true, group_name:'一组' },
    { id:4, active:false, employee_type:'兼职' }
  ]
  assert.deepEqual(rows.map(memberStatus),['enabled','pending','left','disabled'])
  const result = filterDirectory(rows, { group:'一组', status:'pending' })
  assert.deepEqual(result.counts,{ all:3, enabled:1, pending:1, disabled:0, left:1 })
  assert.deepEqual(result.visible,[rows[1]])
  assert.deepEqual(filterDirectory(rows,{ keyword:' demo ', erp:'linked' }).visible,[rows[0]])
  assert.deepEqual(filterDirectory(rows,{ group:'__none__', type:'兼职' }).visible,[rows[3]])
})
