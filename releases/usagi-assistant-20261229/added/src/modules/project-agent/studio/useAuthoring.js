import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { generatePublishCopy } from '../../../api/styleWorkbench'
import { cancelCommentGenerationJob, chatMinimax, generateCommentsResilient, transcribeVideo } from '../../../api/tools'
import { useConfirm, usePrompt } from '../../../composables/useConfirm'
import { useToast } from '../../../composables/useToast'
import { createDocxBlob } from '../../../utils/docx'
import { serviceError } from './authoring.mjs'
import {
  addVersion, cleanName, clip, newProject, outlineText, projectName, restoreVersion, resultText,
  saveFile, uid, workModes
} from './model.mjs'
import { selectedSkills, skillContext } from './skills.mjs'
import { pushMessage, runWork, workIntent } from './workflow.mjs'

const api={chatMinimax,generateCommentsResilient,transcribeVideo,generatePublishCopy}
export function useAuthoring(props) {
  const {showToast}=useToast()
  const confirm=useConfirm(),prompt=usePrompt()
  const mode=computed(()=>workModes.find(m=>m.id===props.state.mode))
  const projects=computed(()=>props.state.projects.filter(p=>p.kind===mode.value.id).sort((a,b)=>b.updated-a.updated))
  const project=computed(()=>projects.value.find(p=>p.id===props.state.current[mode.value.id])||projects.value[0])
  const selected=computed(()=>selectedSkills(props.skills,project.value.skillIds))
  const style=computed(()=>props.styles.find(s=>String(s.id)===String(project.value.styleId)))
  const activeSection=computed(()=>project.value.sections.find(s=>s.id===project.value.focus)||project.value.sections[0])
  const chosen=computed(()=>project.value.research?.rows.find(s=>s.id===project.value.picked))
  const progress=ref(''),active=shallowRef(null),lastError=shallowRef(null)
  const busy=computed(()=>Boolean(active.value))
  const result=computed(()=>resultText(project.value))
  function valid(p){return props.valid()&&p===project.value}
  function stop(silent=false) {
    const run=active.value
    if(!run)return
    run.controller.abort()
    if(run.job && props.valid())cancelCommentGenerationJob(run.job).catch(()=>{})
    if(!silent&&valid(run.project))pushMessage(run.project,'assistant','已停止。之前写好的内容会保留。')
    active.value=null;progress.value=''
  }
  async function perform(action='',options={}) {
    const p=project.value
    if(active.value)return
    if(!valid(p)){showToast('登录状态已变化，请刷新页面。','warning');return}
    const message=options.message??(!action?p.text.trim():'')
    if(!action&&!message)return
    const kind=action||workIntent(p,message)
    if(p.styleId&&!style.value&&p.kind==='copy'&&!['search','manual','recommend'].includes(kind)){
      showToast('所选账号风格暂时不可用，请重新加载或更换。','warning');p.tab='brief';return
    }
    if(p.kind==='plan'&&kind==='outline'&&p.sections.some(s=>s.content.trim())){
      const ok=await confirm({title:'要调整现有方案结构吗？',message:'同名章节会保留正文，其余章节可在版本里找回。',confirmText:'调整结构'})
      if(!ok||!valid(p)||active.value)return
    }
    const run={controller:new AbortController(),project:p,job:''}
    const signal=run.controller.signal
    const guard=()=>{
      if(signal.aborted||!valid(p)||active.value!==run)throw new DOMException('操作已取消','AbortError')
    }
    if(!action)p.text=''
    const data={...options,action:kind,message}
    const state=props.state
    const skills=skillContext(selected.value,state.habitOn&&state.habit,p.preferences)
    active.value=run;progress.value='正在整理资料';lastError.value=null
    try{
      await runWork(p,data,{
        api,signal,guard,style:props.styleReference(style.value,p.topic||message),skills,
        progress:label=>{guard();progress.value=label},
        onJobStarted:job=>{
          if(signal.aborted&&props.valid()&&job?.id)cancelCommentGenerationJob(job.id).catch(()=>{})
          else run.job=job?.id
        }
      })
    }catch(error){
      if(active.value!==run||!valid(p)||signal.aborted)return
      const retry=kind==='search'&&p.research?.id&&progress.value.includes('比较')?{action:'recommend'}:data
      pushMessage(p,'assistant',serviceError(error),{error:true,action:retry.action})
      lastError.value={...retry,retry:true,id:p.thread.at(-1).id}
    }finally{
      if(active.value===run){active.value=null;progress.value=''}
      props.flush()
    }
  }
  async function changeMode(kind){
    if(!workModes.some(m=>m.id===kind)||busy.value)return
    props.state.mode=kind
  }
  function openProject(p) {
    if(!p||busy.value)return
    props.state.current[p.kind]=p.id
    props.state.mode=p.kind
  }
  function createProject(kind=mode.value.id, material='') {
    if(busy.value||!props.valid())return false
    const p=newProject(kind)
    if(material){
      p.sources=[{id:uid(),title:clip(material,32),text:clip(material,28000),kind:'对话摘录',active:true}]
      p.tab='library'
      pushMessage(p,'assistant','已把刚才的回复放入素材库。想围绕哪个选题继续？')
    }
    props.state.projects.unshift(p);openProject(p)
    return true
  }
  async function rename() {
    const p=project.value
    const name=await prompt({title:'重命名项目',inputValue:projectName(p),inputPlaceholder:'给这个项目起个名字',confirmText:'保存'})
    if(name?.trim()&&valid(p)){p.name=clip(name,52);p.updated=Date.now()}
  }
  async function remove() {
    const p=project.value
    const ok=await confirm({title:'删除当前项目？',message:`将从本机删除「${projectName(p)}」的对话、材料和历史版本。`,type:'danger',confirmText:'删除'})
    if(!ok||!valid(p)||busy.value)return
    const next=projects.value.find(item=>item!==p)||newProject(p.kind)
    if(!props.state.projects.includes(next))props.state.projects.push(next)
    openProject(next)
    props.state.projects=props.state.projects.filter(item=>item!==p)
  }
  function confirmOutline() {
    const p=project.value
    if(!p.sections.length||p.sections.some(s=>!s.title.trim())){showToast('先为每一节填上标题。','warning');return}
    p.locked=true
    if(p.kind==='plan'){
      p.focus=(p.sections.find(s=>!s.confirmed)||p.sections[0]).id;p.tab='detail'
      pushMessage(p,'assistant','大纲已确认。可以从当前章节开始写，也可以让我先补齐所有空白章节。',{kind:'locked'})
    }else perform('draft')
  }
  function confirmChapter() {
    const p=project.value,section=activeSection.value
    if(!section?.content.trim())return
    section.confirmed=true
    const next=p.sections.find(s=>!s.confirmed)
    if(next)p.focus=next.id
    else p.tab='draft'
    pushMessage(p,'assistant',next?`已确认「${section.title}」。接下来可以完善「${next.title}」。`:'所有章节都已确认。可以在完整方案里通读、检查风险和导出。',{kind:next?'locked':'complete'})
  }
  function snapshot(label='手动保存') {
    const p=project.value
    addVersion(p,label)
    props.flush()
  }
  async function restore(version) {
    const p=project.value
    const ok=await confirm({title:'恢复这个版本？',message:'恢复当时的内容和大纲，当前编辑会存为一个版本。',confirmText:'恢复'})
    if(!ok||!valid(p)||busy.value)return
    restoreVersion(p,version);p.tab=p.kind==='copy'&&!p.draft?'map':'draft'
    showToast('已恢复所选版本','success')
  }
  function download(type) {
    const p=project.value
    const text=type==='outline'?outlineText(p.sections):result.value
    if(!text.trim())return
    const name=cleanName(projectName(p))
    if(type==='docx'){
      const rows=(p.kind==='plan'?text:`# ${projectName(p)}\n\n${text}`).split(/\r?\n/).map(line=>({
        text:line.replace(/^#{1,6}\s+/,'').replace(/\*\*(.*?)\*\*/g,'$1'),bold:/^#{1,3} /.test(line),
        size:line.startsWith('# ')?34:line.startsWith('## ')?28:23,spacingAfter:120
      }))
      saveFile(`${name}.docx`,createDocxBlob(rows))
    }else saveFile(`${name}${type==='outline'?'-大纲.md':'.txt'}`,text)
  }
  async function copy(value){
    try{await navigator.clipboard.writeText(value);showToast('已复制','success')}
    catch{showToast('浏览器不允许复制，请选中文字后手动复制。','warning')}
  }
  watch(()=>project.value.id,()=>{lastError.value=null;if(active.value)stop(true)})
  onBeforeUnmount(()=>stop(true))
  return {mode,projects,project,selected,style,activeSection,chosen,busy,progress,lastError,result,
    stop,perform,changeMode,openProject,createProject,rename,remove,confirmOutline,confirmChapter,snapshot,restore,copy,download}
}
