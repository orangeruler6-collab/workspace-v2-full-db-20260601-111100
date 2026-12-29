<template>
  <section class="uw-work uw-ui" aria-label="乌萨奇工作">
    <header class="uw-work-head uw-row">
      <div class="uw-work-modes" aria-label="工作类型">
        <button v-for="item in workModes" :key="item.id" :aria-pressed="p.kind===item.id" :disabled="busy" @click="changeMode(item.id)">
          <component :is="modeIcons[item.id]"/>{{ item.title }}
        </button>
      </div>
      <div class="uw-project-pick uw-row uw-right">
        <FolderOpen/>
        <select :value="p.id" :disabled="busy" aria-label="项目历史" @change="openProject(projects.find(item=>item.id===$event.target.value))">
          <option v-for="item in projects" :key="item.id" :value="item.id">{{ projectName(item) }}</option>
        </select>
        <button class="uw-icon" :disabled="busy" title="重命名项目" aria-label="重命名项目" @click="rename"><PencilLine/></button>
        <button class="uw-icon" :disabled="busy" title="删除当前项目" aria-label="删除当前项目" @click="remove"><Trash2/></button>
      </div>
      <button class="uw-btn" :disabled="busy" @click="createProject()"><Plus/>新项目</button>
    </header>
    <div class="uw-columns" :class="{wide:widePanel}">
      <main class="uw-conversation">
        <section class="uw-history" ref="history" aria-label="工作对话" @scroll="trackScroll">
          <div v-if="!p.thread.length" class="uw-start">
            <div class="uw-illustration" :style="{backgroundImage:`url(${painter})`}">
              <span><Sparkles :size="14"/> 乌萨奇 · {{ mode.title }}</span>
              <h2>{{ welcome.title }}</h2>
            </div>
            <p>{{ welcome.description }}</p>
            <div class="uw-starters">
              <button v-for="(item,i) in welcome.items" :key="i" @click="startWith(item)">
                <span class="uw-round"><component :is="item.icon"/></span>
                <span><strong>{{ item.title }}</strong><small>{{ item.description }}</small></span>
                <ArrowUpRight/>
              </button>
            </div>
          </div>
          <article v-for="(m,index) in p.thread" :key="m.id" class="uw-message" :class="[m.role,{failed:m.error}]">
            <div v-if="m.role==='assistant'" class="uw-message-head">
              <img :src="idle" alt=""/><strong>乌萨奇</strong>
              <span v-if="m.kind==='suggestion'" class="uw-label recommended">基于标题和发布文案</span>
              <span v-if="m.kind==='analysis'&&analysisFor(m)" class="uw-label">{{ analysisFor(m).spoken?'基于口播文稿':'仅标题提案' }}</span>
              <span v-if="m.error" class="uw-label">未完成</span>
              <button class="uw-icon uw-right" aria-label="复制回复" title="复制回复" @click="copy(m.text)"><Copy/></button>
              <button v-if="!m.error" class="uw-icon" aria-label="存为 Skill" title="存为 Skill" @click="emit('skills',m.text)"><BookPlus/></button>
            </div>
            <div class="uw-bubble">{{ m.text }}</div>
            <template v-if="m.kind==='suggestion'&&matchRow(m)">
              <div class="uw-suggest">
                <button class="uw-play-pill" :title="matchRow(m).title" @click="play(matchRow(m))">
                  <Play fill="currentColor"/><span>{{ matchRow(m).title }}</span>
                </button>
                <div class="uw-row uw-wrap">
                  <button class="uw-btn is-primary" :disabled="busy" @click="choose(matchRow(m))"><ScanText/>参考这条</button>
                  <button v-if="p.research.recommended===m.rowId&&p.research.rows.length>1" class="uw-plain" :disabled="busy" @click="perform('alternate')"><RefreshCw/>换条推荐</button>
                  <button class="uw-plain" @click="locateSample(m.rowId)">对比其他样片 <ArrowRight/></button>
                </div>
              </div>
            </template>
            <div v-if="m.kind==='analysis'&&analysisFor(m)" class="uw-analysis">
              <div v-for="(label,key) of stages" :key="key">
                <b>{{ label }}</b>
                <div><small v-if="analysisFor(m).quotes?.[key]">原句「{{ analysisFor(m).quotes[key] }}」</small>
                  <p>{{ analysisFor(m)[key]||'可以在脑图中补充' }}</p>
                </div>
              </div>
              <button v-if="matchRow(m)" class="uw-plain" @click="play(matchRow(m))"><Play/>回看原片</button>
            </div>
            <div v-if="index===p.thread.length-1&&!busy&&m.role==='assistant'" class="uw-follow uw-row uw-wrap">
              <template v-if="m.error&&lastError?.id===m.id">
                <button class="uw-btn" @click="perform(lastError.action,lastError)"><RefreshCw/>重试</button>
              </template>
              <template v-if="m.kind==='no-transcript'&&matchRow(m)">
                <button class="uw-btn" @click="choose(matchRow(m))">重试转写</button>
                <button v-if="!matchRow(m).manual" class="uw-btn" @click="perform('headline',{rowId:m.rowId,researchId:m.researchId})">只参考标题</button>
              </template>
              <template v-if="['outline','analysis'].includes(m.kind)&&p.sections.length">
                <button class="uw-btn is-primary" @click="confirmOutline">{{ p.kind==='plan'?'确认，逐章细化':'确认框架，写成稿' }} <ArrowRight/></button>
                <button class="uw-plain" @click="p.tab='map'"><Network/>修改脑图</button>
              </template>
              <template v-if="m.kind==='locked'&&p.locked">
                <button class="uw-btn is-primary" @click="perform('expand')">细化当前章节</button>
                <button class="uw-plain" @click="perform('expandAll')">补齐空白章节</button>
              </template>
              <button v-if="m.kind==='chapter'&&activeSection?.id===m.sectionId&&!activeSection?.confirmed" class="uw-btn" @click="confirmChapter">确认这一节</button>
              <template v-if="p.kind==='copy'&&(m.kind==='review'||['search','recommend'].includes(m.action))">
                <button class="uw-plain" @click="p.tab='samples'">换个关键词</button>
                <button class="uw-plain" @click="perform('skip')">跳过样片</button>
              </template>
              <button v-if="['draft','complete','comments'].includes(m.kind)" class="uw-plain" @click="p.tab='draft'">查看{{ mode.short }} <ArrowRight/></button>
            </div>
          </article>
          <div v-if="busy" class="uw-pending uw-row" role="status"><LoaderCircle class="uw-spin"/>{{ progress }}</div>
        </section>
        <div v-if="!nearEnd" class="uw-return"><button class="uw-btn" @click="toEnd"><ArrowDown/>最新消息</button></div>
        <footer class="uw-compose">
          <div v-if="selected.length||chosen||p.sources.some(s=>s.active)" class="uw-row uw-wrap uw-context">
            <button v-if="chosen" class="uw-tag active" @click="locateSample(chosen.id)"><Clapperboard/>已选第 {{ p.research.rows.indexOf(chosen)+1 }} 条</button>
            <button v-if="p.sources.some(s=>s.active)" class="uw-tag" @click="p.tab='library'">{{ p.sources.filter(s=>s.active).length }} 份素材</button>
            <button v-for="s in selected" :key="s.id" class="uw-tag" :disabled="busy" @click="p.skillIds=p.skillIds.filter(id=>id!==s.id)">{{ s.name }} <X/></button>
          </div>
          <textarea ref="messageBox" v-model="p.text" rows="2" maxlength="10000" :placeholder="placeholder" aria-label="给工作助手发消息" @keydown="keyDown"></textarea>
          <div class="uw-row uw-compose-tools">
            <button class="uw-plain" @click="p.tab='library'"><Paperclip/>素材</button>
            <button class="uw-plain" @click="emit('skills','')"><Blocks/>Skill</button>
            <button v-if="p.kind==='copy'" class="uw-plain" :class="{highlight:p.searchFirst}" :disabled="busy" @click="p.tab='samples'"><Search/>搜样片</button>
            <span class="uw-small uw-right">{{ p.kind==='copy'&&!p.thread.length&&p.searchFirst?'先搜抖音':'Enter 发送' }}</span>
            <button v-if="busy" class="uw-send" aria-label="停止工作" @click="stop()"><Square fill="currentColor"/></button>
            <button v-else class="uw-send" aria-label="发送工作消息" @click="send" :disabled="!p.text.trim()"><ArrowUp/></button>
          </div>
        </footer>
      </main>
      <aside class="uw-side">
        <nav class="uw-tabs" aria-label="工作侧栏">
          <button v-for="[key,label] of mode.tabs" :key="key" :aria-pressed="p.tab===key" @click="p.tab=key">{{ label }}<small v-if="key==='samples'&&p.research">{{ p.research.rows.length }}</small></button>
          <button class="uw-icon uw-right" :title="widePanel?'恢复比例':'加宽侧栏'" :aria-label="widePanel?'恢复比例':'加宽侧栏'" @click="widePanel=!widePanel"><PanelRightClose v-if="widePanel"/><PanelRightOpen v-else/></button>
        </nav>
        <div ref="side" class="uw-side-body" :key="p.id">
          <WorkBrief v-show="p.tab==='brief'" :p="p" :busy="busy" :style-card="style" :styles="styles" :styles-error="stylesError" :styles-loading="stylesLoading" :picked="chosen" @refresh="emit('load-styles',true)" @run="act" @play="play"/>
          <SampleLibrary v-if="p.kind==='copy'" ref="samples" v-show="p.tab==='samples'" :p="p" :busy="busy" @play="play" @run="act"/>
          <OutlineMap v-if="p.tab==='map'" :p="p" :busy="busy" @run="act" @confirm="confirmOutline" @download="download"/>
          <MaterialLibrary v-show="p.tab==='library'" :p="p" :busy="busy" :valid="valid" :read-file="readFile"/>
          <section v-if="p.tab==='detail'" class="uw-stack">
            <div class="uw-blockhead"><h3>内容细化</h3><span class="uw-small">{{ confirmed }} / {{ p.sections.length }} 已定稿</span></div>
            <div v-if="!p.locked" class="uw-empty">
              <ListTree/><strong>确认大纲后再细化</strong><p>先把章节顺序和要点定下来，空白章节可以批量起草。</p>
              <button class="uw-btn" @click="p.tab=p.sections.length?'map':'brief'">去看大纲</button>
            </div>
            <template v-else-if="activeSection">
              <div class="uw-chapters">
                <button v-for="(section,i) of p.sections" :key="section.id" :disabled="busy" :class="{active:p.focus===section.id}" @click="p.focus=section.id">
                  <span>{{ i+1 }}. {{ section.title }}</span><small>{{ section.confirmed?'已定稿':section.content?'待确认':'未写' }}</small>
                </button>
              </div>
              <strong>{{ activeSection.title }}</strong>
              <ul class="uw-points"><li v-for="(point,i) in activeSection.points" :key="i">{{ point }}</li></ul>
              <textarea v-model="activeSection.content" :disabled="busy||activeSection.confirmed" rows="10" placeholder="自己写，或让助手先起草这一节…" aria-label="章节正文"></textarea>
              <div class="uw-row uw-wrap">
                <button class="uw-plain" :disabled="busy" @click="p.tab='draft'">通读方案</button>
                <button v-if="activeSection.confirmed" class="uw-btn uw-right" :disabled="busy" @click="activeSection.confirmed=false"><LockOpen/>解锁修改</button>
                <template v-else>
                  <button class="uw-btn uw-right" :disabled="busy" @click="perform('expand')"><Sparkles/>{{ activeSection.content?'重写本节':'写这一节' }}</button>
                  <button class="uw-btn is-primary" :disabled="busy||!activeSection.content.trim()" @click="confirmChapter"><Check/>确认本节</button>
                </template>
              </div>
              <button v-if="p.sections.some(s=>!s.content)" class="uw-plain" :disabled="busy" @click="perform('expandAll')">补齐剩余的空白章节 <ArrowRight/></button>
            </template>
          </section>
          <section v-if="p.tab==='draft'" class="uw-stack uw-result">
            <div class="uw-blockhead uw-wrap">
              <h3>{{ mode.tabs.at(-1)[1] }}</h3>
              <span class="uw-small">{{ p.kind==='comment'?`${p.comments.length} 条 · 仅供审阅`:`${result.replace(/\s/g,'').length} 字` }}</span>
              <div class="uw-row uw-right">
                <button class="uw-plain" :disabled="!result.trim()" @click="copy(result)"><Copy/>复制</button>
                <button class="uw-plain" :disabled="!result.trim()" @click="download('txt')"><Download/>文本</button>
                <button class="uw-btn" :disabled="!result.trim()" @click="download('docx')"><FileDown/>Word</button>
              </div>
            </div>
            <template v-if="p.kind==='copy'">
              <div v-if="p.draftStale" class="uw-inset uw-row uw-wrap">
                <span class="uw-small">这是换题或换样片前的稿件，新稿默认按新框架写。</span>
                <button class="uw-plain" :disabled="busy" @click="p.draftStale=false">沿用这篇原稿</button>
              </div>
              <textarea class="uw-draft" v-model="p.draft" :disabled="busy" rows="15" placeholder="稿件会出现在这里。也可以先粘贴一篇原稿，在左侧告诉我怎么改。" aria-label="稿件正文"></textarea>
              <div class="uw-row uw-wrap">
                <button class="uw-plain" @click="p.tab='map'"><Network/>看框架</button>
                <button v-if="p.draft.trim()" class="uw-plain uw-right" @click="emit('skills',p.draft)"><BookPlus/>存为 Skill</button>
                <button class="uw-btn is-primary" :disabled="busy" @click="perform('draft')">{{ p.draftStale?'按新框架写稿':p.draft.trim()?'再写一版':'开始写稿' }}</button>
              </div>
            </template>
            <div v-else-if="p.kind==='plan'&&p.sections.length" class="uw-stack">
              <div class="uw-row uw-wrap">
                <span class="uw-small">{{ confirmed }} / {{ p.sections.length }} 已定稿 · 未写章节将导出要点</span>
                <button class="uw-plain uw-right" :disabled="busy" @click="perform('audit')"><ScanText/>交付检查</button>
              </div>
              <div v-for="(section,i) in p.sections" :key="section.id" class="uw-inset uw-stack">
                <div class="uw-row"><strong>{{ i+1 }}. {{ section.title }}</strong>
                  <button class="uw-plain uw-right" :disabled="busy" @click="p.focus=section.id;p.tab='detail'">{{ section.confirmed?'已定稿':'编辑' }} <ArrowUpRight/></button>
                </div>
                <p class="uw-prose">{{ section.content||section.points.join('\n')||'待补充' }}</p>
              </div>
            </div>
            <template v-else-if="p.comments.length">
              <div v-for="(item,i) in p.comments" :key="item.id" class="uw-comment uw-row">
                <span>{{ i+1 }}</span>
                <textarea v-model="item.text" rows="2" :disabled="busy" :aria-label="`评论${i+1}`"></textarea>
                <button class="uw-icon" aria-label="复制这条评论" @click="copy(item.text)"><Copy/></button>
                <button class="uw-icon" aria-label="移除这条评论" :disabled="busy" @click="snapshot('移除评论前');p.comments.splice(i,1)"><Trash2/></button>
              </div>
              <button class="uw-btn uw-right" :disabled="busy" @click="perform('comments')"><RefreshCw/>再来一组</button>
            </template>
            <div v-else class="uw-empty"><FilePenLine/><strong>还没有{{ mode.short }}</strong>
              <button class="uw-plain" @click="p.tab='brief'">先补充信息 <ArrowRight/></button>
            </div>
          </section>
          <details v-if="['draft','map','detail'].includes(p.tab)" class="uw-versions">
            <summary>历史版本 · {{ p.versions.length }}</summary>
            <div class="uw-row"><span class="uw-small">本机保留最近 10 版</span><button class="uw-plain uw-right" :disabled="busy||(!result&&!p.sections.length)" @click="snapshot()">存一版</button></div>
            <div v-for="item of p.versions" :key="item.id" class="uw-row">
              <span>{{ item.label }}</span><span class="uw-small">{{ new Date(item.at).toLocaleString('zh-CN') }}</span>
              <button class="uw-plain uw-right" :disabled="busy" @click="restore(item)">恢复</button>
            </div>
          </details>
        </div>
      </aside>
    </div>
    <SamplePlayer ref="player" :can-choose="p.kind==='copy'" :busy="busy" @choose="choose"/>
  </section>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import {
  ArrowDown, ArrowRight, ArrowUp, ArrowUpRight, Blocks, BookPlus, Check, Clapperboard, Copy,
  Download, FileDown, FilePenLine, FolderOpen, Link2, ListTree, LoaderCircle, LockOpen,
  MessageCircleMore, Network, PanelRightClose, PanelRightOpen, Paperclip, PencilLine,
  Play, Plus, RefreshCw, ScanText, Search, Sparkles, Square, Trash2, X
} from 'lucide-vue-next'
import idle from '../../../assets/usagi-pet-states/idle.webp'
import painter from '../../../assets/workspace/usagi-painter.webp'
import { projectName, workModes } from './model.mjs'
import { useAuthoring } from './useAuthoring'
import WorkBrief from './WorkBrief.vue'
import SampleLibrary from './SampleLibrary.vue'
import SamplePlayer from './SamplePlayer.vue'
import MaterialLibrary from './MaterialLibrary.vue'
import OutlineMap from './OutlineMap.vue'
const props=defineProps({
  state:Object,skills:Array,styles:Array,stylesLoading:Boolean,stylesError:String,styleReference:Function,
  readFile:Function,valid:Function,flush:Function,visible:Boolean
})
const emit=defineEmits(['skills','load-styles'])
const {
  mode,projects,project:p,selected,style,activeSection,chosen,busy,progress,lastError,result,
  stop,perform,changeMode,openProject,createProject,rename,remove,confirmOutline,confirmChapter,snapshot,restore,copy,download
}=useAuthoring(props)
const modeIcons={copy:FilePenLine,plan:ListTree,comment:MessageCircleMore}
const stages={opening:'开头',pivot:'转折',closing:'收尾'}
const history=ref(null),messageBox=ref(null),player=ref(null),side=ref(null),samples=ref(null),widePanel=ref(false),nearEnd=ref(true)
const confirmed=computed(()=>p.value.sections.filter(s=>s.confirmed).length)
const welcomes={
  copy:{title:'想写什么选题？',description:'先看看同行怎么拍。你挑一条喜欢的，我来拆解结构，再按你的账号风格写。',items:[
    {icon:Search,title:'先搜抖音同行',description:'对比同题作品，选一条当框架参考',tab:'samples'},
    {icon:Link2,title:'我有一条参考视频',description:'贴链接，直接拆解口播',tab:'samples',field:'手动添加抖音链接'},
    {icon:Network,title:'从我的想法开始',description:'不搜样片，一起搭框架',skip:true}
  ]},
  plan:{title:'一起拆个方案吧',description:'说说项目要达成的目标，或给我一份 Brief。我们先审大纲，再逐章确认正文。',items:[
    {icon:Paperclip,title:'从现有 Brief 开始',description:'导入文档，勾选项目资料',tab:'library'},
    {icon:ListTree,title:'搭建大纲骨架',description:'从受众、内容打法到交付排期',tab:'brief',field:'方案主题'},
    {icon:Network,title:'手动搭脑图',description:'先列节点，再一起补充细节',tab:'map'}
  ]},
  comment:{title:'评论区聊什么？',description:'贴视频或粘一段口播，我们围绕具体细节找话题。你可以逐条编辑、删选和复制。',items:[
    {icon:Link2,title:'从视频链接提取',description:'支持抖音、哔哩哔哩',tab:'brief',field:'视频链接'},
    {icon:Paperclip,title:'引用现有文案',description:'从站内素材或本地文件中选择',tab:'library'},
    {icon:Blocks,title:'调整写作习惯',description:'在 Skill 库中选用常用写法',skills:true}
  ]}
}
const welcome=computed(()=>welcomes[p.value.kind])
const placeholder=computed(()=>{
  const item=p.value
  if(item.kind==='plan')return item.sections.length?'告诉我哪一节需要细化，或让我检查交付风险…':'说说项目和目标，例如，做一份暑期联动的执行方案…'
  if(item.kind==='comment')return '贴视频链接，或告诉我这一组评论想怎么调整…'
  if(item.draft&&!item.draftStale)return '比如，第一段再短一点，保留最后的反问…'
  if(item.sections.length)return '想改哪个段落？也可以说“按这个框架写成稿”…'
  if(item.research)return '例如，用第二条做参考，或者先比较一下前两条…'
  return item.searchFirst?'输入选题，先去抖音看看同行怎么拍…':'聊聊这篇想从什么角度切入…'
})
function matchRow(m){return m.researchId===p.value.research?.id?p.value.research?.rows.find(r=>r.id===m.rowId):null}
function analysisFor(m){return m.analysis||matchRow(m)?.analysis}
async function locateSample(id){p.value.tab='samples';await nextTick();samples.value?.locate(id)}
function play(row){if(row)player.value?.open(row)}
function choose(row){
  if(!row)return
  const sample=p.value.research
  if(!sample?.rows.includes(row)){p.value.tab='samples';return}
  perform('choose',{rowId:row.id,researchId:sample.id,label:`参考第 ${sample.rows.indexOf(row)+1} 条，帮我拆解口播`})
}
function trackScroll(){
  const el=history.value
  if(el)nearEnd.value=el.scrollHeight-el.scrollTop-el.clientHeight<80
}
function toEnd(){
  const el=history.value
  if(el){el.scrollTop=el.scrollHeight;nearEnd.value=true}
}
async function startWith(item){
  if(item.skills){emit('skills','');return}
  if(item.skip){p.value.searchFirst=false;p.value.tab='brief';messageBox.value.focus();return}
  if(item.tab==='samples')p.value.searchFirst=true
  p.value.tab=item.tab
  await nextTick()
  if(item.field)side.value.querySelector(`[aria-label="${item.field}"]`)?.focus()
  else if(item.tab==='samples')side.value.querySelector('[aria-label="搜索样片关键词"]')?.focus()
}
function act(action,data={}){
  if(!p.value.topic.trim()&&!data.keyword&&['outline','search','skip'].includes(action)&&p.value.text.trim()){
    data={...data,message:p.value.text.trim()};p.value.text=''
  }
  nearEnd.value=true
  perform(action,data)
}
function keyDown(event){
  if(event.key!=='Enter'||event.shiftKey||event.isComposing||event.keyCode===229)return
  event.preventDefault();send()
}
function send(){if(busy.value||!p.value.text.trim())return;nearEnd.value=true;perform()}
watch(()=>[p.value.id,p.value.tab],()=>nextTick(()=>{if(side.value)side.value.scrollTop=0}))
watch(()=>p.value.research?.recommended,()=>nextTick(()=>{if(p.value.tab==='samples'&&side.value)side.value.scrollTop=0}))
watch(()=>[p.value.thread.at(-1)?.id,progress.value],()=>{if(nearEnd.value||p.value.thread.at(-1)?.role==='user')nextTick(toEnd)})
watch(()=>[p.value.id,props.visible],()=>{
  if(!props.visible){player.value?.close();return}
  if(p.value.kind==='copy')emit('load-styles',false)
  nextTick(toEnd)
},{immediate:true})
defineExpose({createProject,busy,project:p})
</script>
