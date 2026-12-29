<template>
  <section class="department-tasks" aria-label="部门待办">
    <div class="department-filter">
      <div class="todo-scope" role="group" aria-label="按状态筛选待办">
        <button v-for="option in options" type="button" :key="option.id" :class="option.id"
          :aria-pressed="scope === option.id" @click="scope=option.id">
          <component :is="option.icon" :size="15"/>
          {{ option.label }} <b>{{ option.count }}</b>
        </button>
      </div>
      <PlannerSearch v-model="query" label="搜索部门待办" placeholder="小组、任务或负责人"/>
    </div>
    <div class="department-scroll" ref="scroller">
      <div v-if="groups.length" class="department-grid">
        <article v-for="row in groups" :key="row.group.id" class="department-lane">
          <header>
            <div class="department-name">
              <h3>{{ row.group.label }}</h3>
              <span>{{ row.lead || '未设组长' }}</span>
            </div>
            <button type="button" class="assign-to-team" @click="$emit('assign',row.group)">
              <Plus :size="15"/>分配
            </button>
          </header>
          <div class="lane-progress">
            <div><i :style="{width:row.stats.progress+'%'}"></i></div>
            <span>已完成 {{ row.stats.done }}/{{ row.stats.total }}</span>
          </div>
          <div v-if="!row.matches.length" class="clear-lane">
            <CheckCheck :size="22"/>本周暂无待办
          </div>
          <div v-else class="lane-todos">
            <div v-for="item in row.displayed" :key="item.todo.id" class="lane-todo" :class="item.level">
              <button type="button" class="mark-todo" :aria-pressed="item.todo.status === 'done'"
                :aria-label="(item.todo.status === 'done' ? '标记未完成 ' : '标记完成 ') + item.todo.title"
                :title="item.todo.status === 'done' ? '标记未完成' : '标记完成'" @click="$emit('toggle',item.todo)">
                <Check v-if="item.todo.status==='done'" :size="13" :stroke-width="3"/>
              </button>
              <div class="task-copy">
                <button class="task-subject" type="button" @click="$emit('edit',item.todo)">
                  <Flag v-if="Number(item.todo.important)" :size="13" aria-label="重要" fill="currentColor"/>
                  {{ item.todo.title }}
                </button>
                <p v-if="item.todo.detail" class="task-description" :title="item.todo.detail">{{ item.todo.detail }}</p>
                <div class="task-when">
                  <span :title="item.due" class="time-left">
                    <Clock3 :size="12"/>{{ item.todo.due_at ? (item.level==='done' ? '已完成' : item.countdown) : item.due }}
                  </span>
                  <span v-if="item.todo.due_at">{{ item.due }}</span>
                </div>
                <div class="task-who">
                  <span :title="item.todo.created_by ? '由 ' + item.todo.created_by + ' 创建' : ''">
                    <UserRound :size="13"/> {{ item.todo.assignee || row.lead || row.group.label }}
                  </span>
                  <button v-if="item.todo.status!=='done'" type="button" title="申请延期" @click="$emit('delay',item.todo)">申请延期</button>
                </div>
              </div>
              <div class="task-changes">
                <button type="button" title="编辑待办" aria-label="编辑待办" @click="$emit('edit',item.todo)"><Pencil :size="13"/></button>
                <button type="button" title="删除待办" aria-label="删除待办" @click="$emit('remove',item.todo)"><Trash2 :size="13"/></button>
              </div>
            </div>
          </div>
          <button v-if="!filtering && row.matches.length > limit" type="button" class="more-tasks"
            :aria-expanded="expanded.has(row.group.id)" @click="toggleGroup(row.group.id)">
            {{ expanded.has(row.group.id) ? '收起' : '展开其余 ' + (row.matches.length-limit) + ' 项' }}
            <ChevronDown :size="14"/>
          </button>
        </article>
      </div>
      <div v-else class="planner-none">
        <CheckCheck :size="29"/>
        <strong>没有符合条件的待办</strong>
        <button type="button" class="btn btn-ghost" @click="scope='all';query=''">查看全部</button>
      </div>
    </div>
  </section>
</template>
<script setup>
import { computed, ref, watch } from 'vue'
import {
  Check, CheckCheck, Circle, Clock3, CircleAlert, Flag, ListTodo, ChevronDown,
  UserRound, Pencil, Trash2, Plus
} from 'lucide-vue-next'
import PlannerSearch from './PlannerSearch.vue'
import { todoMatches } from './plannerFilters.mjs'
const props = defineProps({
  lanes: { type: Array, required: true },
  stats: { type: Object, required: true }
})
defineEmits(['assign','toggle','edit','delay','remove'])
const query = ref('')
const scope = ref('all')
const scroller = ref(null)
const limit = 5
const expanded = ref(new Set())
const filtering = computed(() => scope.value !== 'all' || Boolean(query.value.trim()))
const options = computed(() => [
  { id:'all', label:'全部', icon:ListTodo, count:props.stats.total },
  { id:'open', label:'待完成', icon:Circle, count:props.stats.open },
  { id:'soon', label:'24 小时内', icon:Clock3, count:props.stats.today + props.stats.soon },
  { id:'overdue', label:'逾期', icon:CircleAlert, count:props.stats.overdue },
  { id:'important', label:'重要', icon:Flag, count:props.stats.important },
  { id:'done', label:'已完成', icon:CheckCheck, count:props.stats.done }
])
const groups = computed(() => props.lanes.map(row => {
  const matches = row.items.filter(({todo,level}) => todoMatches(todo,level,scope.value,query.value,row.group.label + ' ' + row.lead))
  return {
    ...row, matches,
    displayed: filtering.value || expanded.value.has(row.group.id) ? matches : matches.slice(0, limit)
  }
}).filter(row => !filtering.value || row.matches.length))
watch([query,scope], () => { if (scroller.value) scroller.value.scrollTop = 0 })
function toggleGroup(id) {
  if (expanded.value.has(id)) expanded.value.delete(id)
  else expanded.value.add(id)
}
</script>
