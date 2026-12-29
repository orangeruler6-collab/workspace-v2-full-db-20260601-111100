<template>
  <div class="chat-context-bar">
    <DeskMenu :chevron="false" class="chat-project-trigger" panel-class="chat-project-popup" label="引用工作项目" aria-label="引用工作项目" :disabled="!ready || busy || drawing">
      <template #trigger>
        <FolderOpen :size="15"/><strong>{{ drawing ? '图片生成' : reference?.name || '引用项目' }}</strong><ChevronDown :size="14"/>
      </template>
      <template #default="{close}">
        <p v-if="!available.length">在工作页写下选题、文案或方案后，就能在这里引用。</p>
        <template v-else>
          <label>选择项目<select v-model="chosen" aria-label="选择引用的工作项目">
            <option v-for="project in available" :key="project.id" :value="project.id">{{ project.name }}</option>
          </select></label>
          <pre>{{ picked?.text }}</pre>
          <div><small>仅发送上方摘录</small>
            <button type="button" :disabled="busy || !picked" @click="reference={...picked};close()">引用到本轮</button>
          </div>
        </template>
      </template>
    </DeskMenu>
    <button v-if="reference" type="button" class="project-clear" title="移除项目" aria-label="移除项目" @click="reference=null"><X :size="14"/></button>
    <button v-if="jump" type="button" class="chat-latest" aria-label="回到最新消息" @click="emit('latest')">
      <ArrowDown :size="13"/>回到最新<span v-if="unread">{{ unread>9?'9+':unread }}</span>
    </button>
    <span v-else class="chat-context-note" :title="note">{{ note }}</span>
    <label class="webchat-data" title="允许本轮查询当前账号有权查看的站内数据"><input type="checkbox" v-model="site" /><Database :size="14"/>站内数据</label>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { ArrowDown, ChevronDown, Database, FolderOpen, X } from 'lucide-vue-next'
import DeskMenu from '../../../components/DeskMenu.vue'
import { projectName } from './model.mjs'
import { projectExcerpt } from './chatRecords.mjs'
const emit = defineEmits(['latest'])
const props = defineProps({ jump:Boolean, unread:Number, projects:Array, drawing:Boolean, ready:Boolean, busy:Boolean, session:String })
const reference = defineModel('reference')
const site = defineModel('site')
const chosen = ref('')
const available = computed(() => props.projects.map(p=>({id:p.id,name:projectName(p),text:projectExcerpt(p),updated:p.updated})).filter(p=>p.text).sort((a,b)=>b.updated-a.updated))
const picked = computed(() => available.value.find(p=>p.id===chosen.value))
const note = computed(() => props.drawing ? '生图不带项目摘录' : reference.value ? '已选摘录，仅本轮使用' : props.session || '新对话')
watch(available, rows => {
  if (!rows.some(row=>row.id===chosen.value)) chosen.value=rows[0]?.id || ''
  if (reference.value && !rows.some(row=>row.id===reference.value.id && row.text===reference.value.text)) reference.value=null
}, {immediate:true})
</script>
