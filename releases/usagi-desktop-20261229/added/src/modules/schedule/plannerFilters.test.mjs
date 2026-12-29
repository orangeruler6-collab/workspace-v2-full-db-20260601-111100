import test from 'node:test'
import assert from 'node:assert/strict'
import { plannerCellMatches, todoMatches } from './plannerFilters.mjs'

test('search sees people, comments and parallel items inside a calendar cell', () => {
  const cell = { account:'A组', _parallel_items:[{remark:'上午', participants:[{person:'小林'}], todo:{title:'复核封面'}}] }
  assert(plannerCellMatches(cell,'a组'))
  assert(plannerCellMatches(cell,'林'))
  assert(plannerCellMatches(cell,'封面'))
  assert(plannerCellMatches(cell,'上午'))
  assert(!plannerCellMatches(cell,'拍摄'))
})

test('filters distinguish completed, upcoming, overdue and assigned work without changing a row', () => {
  const row = { important:1, title:'直播预告', assignee:'Demo', status:'open' }
  assert(todoMatches(row,'today','soon','demo','一组'))
  assert(todoMatches(row,'overdue','important','一组','一组'))
  assert(!todoMatches(row,'overdue','soon','','一组'))
  assert(!todoMatches({...row,status:'done'},'done','important','','一组'))
  assert(todoMatches({...row,status:'done'},'done','done','预告','一组'))
})
