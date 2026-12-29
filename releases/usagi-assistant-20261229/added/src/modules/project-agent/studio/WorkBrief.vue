<template>
  <section class="uw-stack uw-brief">
    <template v-if="p.kind==='copy'">
      <label class="uw-field"><span>选题 <small>写下你希望观众记住的事</small></span>
        <input :value="p.topic" :disabled="busy" maxlength="140" placeholder="比如，双人海岛生存挑战" aria-label="文案选题" @change="changeCopyTopic(p,$event.target.value)"/>
      </label>
      <label class="uw-field"><span>切入点</span>
        <textarea v-model="p.angle" :disabled="busy" rows="2" maxlength="900" placeholder="从谁的视角讲？留空可以一起找角度。"></textarea>
      </label>
      <div class="uw-style">
        <div class="uw-blockhead">
          <label for="uw-style-select">账号风格</label>
          <button class="uw-plain" :disabled="stylesLoading||busy" @click="emit('refresh')"><RefreshCw :class="{'uw-spin':stylesLoading}"/>刷新</button>
        </div>
        <input v-if="styles.length>8" v-model="styleQuery" type="search" placeholder="搜索账号名" aria-label="搜索账号风格"/>
        <select id="uw-style-select" v-model="p.styleId" :disabled="busy||stylesLoading">
          <option value="">{{ stylesLoading?'正在加载账号…':'通用风格 · 暂不绑定' }}</option>
          <option v-for="item in filtered" :key="item.id" :value="String(item.id)">{{ item.name }}{{ item.styleCard?.confirmed?' · 已确认':'' }}{{ item.platform==='bilibili'?' · B 站':'' }}</option>
        </select>
        <p v-if="stylesError" class="uw-error">账号风格读取失败，可以刷新或暂用通用风格。</p>
        <p v-else-if="p.styleId&&!style&&!stylesLoading" class="uw-error">已选风格不在列表中，请刷新或更换。</p>
        <details v-else-if="style" class="uw-style-card">
          <summary>{{ style.styleCard?.tone||style.styleCard?.positioning||'查看风格卡' }}</summary>
          <p>{{ style.rawStyle||style.style||[style.styleCard?.positioning,style.styleCard?.opening,style.styleCard?.structure,style.styleCard?.expressions].filter(Boolean).join('\n')||'这张卡还没有详细风格。' }}</p>
        </details>
      </div>
      <div class="uw-blockhead uw-wrap">
        <label for="uw-words">目标字数</label>
        <div class="uw-row uw-words">
          <button v-for="n of [300,500,800]" :key="n" class="uw-tag" :class="{active:p.words===n}" :disabled="busy" @click="p.words=n">{{ n }}</button>
          <input id="uw-words" v-model.number="p.words" :disabled="busy" min="50" max="8000" step="50" type="number" @change="p.words=Math.max(50,Math.min(8000,Math.round(Number(p.words)||500)))"/>
        </div>
      </div>
      <div class="uw-switch-area">
        <label class="uw-check"><input type="checkbox" v-model="p.searchFirst" :disabled="busy"/>先搜抖音同行</label>
        <p class="uw-small">只把公开选题用于搜索。选中样片后再提取口播。</p>
        <div v-if="picked" class="uw-inset uw-stack">
          <div class="uw-row"><span class="uw-label">框架参考</span><span class="uw-small">{{ picked.analysis?.spoken?'有口播依据':'仅标题与发布文案' }}</span></div>
          <button class="uw-play-pill" @click="emit('play',picked)"><Play fill="currentColor"/><span>{{ picked.title }}</span></button>
        </div>
        <div class="uw-row uw-wrap">
          <button class="uw-plain" @click="p.tab='samples'"><Link2/>{{ p.research?'查看样片':'粘贴参考链接' }}</button>
          <button v-if="p.searchFirst" class="uw-btn is-primary uw-right" :disabled="busy" @click="emit('run','search',{keyword:p.topic})"><Search/>{{ p.research?'重新搜索':'搜抖音样片' }}</button>
          <button v-else class="uw-btn is-primary uw-right" :disabled="busy" @click="emit('run','outline')"><Network/>整理框架</button>
        </div>
      </div>
    </template>
    <template v-else-if="p.kind==='plan'">
      <label class="uw-field"><span>项目主题</span><input v-model="p.topic" maxlength="150" aria-label="方案主题" placeholder="例如，夏日联动内容推广" :disabled="busy"/></label>
      <label class="uw-field"><span>目标与交付</span><textarea v-model="p.goal" :disabled="busy" rows="4" maxlength="4000" placeholder="要解决什么问题？有哪些必须交付的内容？"></textarea></label>
      <div class="uw-pair">
        <label class="uw-field"><span>受众</span><input v-model="p.audience" :disabled="busy" maxlength="220" placeholder="例如，回流玩家"/></label>
        <label class="uw-field"><span>上线日期</span><input type="date" v-model="p.date" :disabled="busy"/></label>
      </div>
      <label class="uw-field"><span>执行思路</span><textarea v-model="p.angle" :disabled="busy" rows="2" maxlength="1600" placeholder="主打卖点、渠道、资源或预算限制"></textarea></label>
      <div class="uw-row uw-wrap">
        <button class="uw-plain" @click="p.tab='library'"><Paperclip/>导入 Brief</button>
        <button class="uw-btn is-primary uw-right" :disabled="busy" @click="emit('run','outline')"><ListTree/>{{ p.sections.length?'调整大纲':'搭建大纲' }}</button>
      </div>
    </template>
    <template v-else>
      <div class="uw-blockhead"><h3>视频来源</h3>
        <div class="uw-row">
          <button v-for="(name,platform) of {douyin:'抖音',bilibili:'哔哩哔哩'}" :key="platform" :disabled="busy" class="uw-tag" :class="{active:p.platform===platform}" @click="switchPlatform(platform)">{{ name }}</button>
        </div>
      </div>
      <input :value="p.videoUrl" :disabled="busy" @input="setLink" placeholder="粘贴视频链接或分享口令" aria-label="视频链接"/>
      <div v-if="p.videoUrl" class="uw-row">
        <button class="uw-plain" :disabled="!link" @click="emit('play',{platform:p.platform,title:p.videoTitle||'评论参考原片',url:link})"><Play/>播放原片</button>
        <button class="uw-plain uw-right" :disabled="busy||!link" @click="emit('run','transcribe')"><ScrollText/>提取文案</button>
      </div>
      <label class="uw-field"><span>视频文案 <small>{{ p.videoText.length }} 字</small></span>
        <textarea v-model="p.videoText" :disabled="busy" rows="4" maxlength="24000" placeholder="已有文案可以直接粘贴。有链接时也可留空，生成前自动转写。"></textarea>
      </label>
      <div class="uw-stack">
        <h3>评论风格</h3>
        <div class="uw-row uw-wrap">
          <button v-for="voice of ['自然讨论','轻松玩梗','细节提问','观点交流','温暖鼓励']" :key="voice" class="uw-tag" :class="{active:p.voice===voice}" :disabled="busy" @click="p.voice=voice">{{ voice }}</button>
        </div>
        <input v-model="p.angle" :disabled="busy" maxlength="420" aria-label="评论要求" placeholder="补充要求，比如围绕最后一个镜头讨论"/>
      </div>
      <div class="uw-pair">
        <label class="uw-field"><span>评论条数</span><input v-model.number="p.commentCount" min="5" max="100" type="number" :disabled="busy" @change="p.commentCount=Math.min(100,Math.max(5,Math.round(Number(p.commentCount)||10)))"/></label>
        <label class="uw-field"><span>表情密度</span><select v-model="p.emoji" :disabled="busy"><option value="none">不用表情</option><option value="low">少量</option><option value="medium">适中</option><option value="high">丰富</option></select></label>
      </div>
      <div class="uw-row uw-wrap">
        <span class="uw-small">仅生成候选，不会发布</span>
        <button class="uw-btn is-primary uw-right" :disabled="busy" @click="emit('run','comments')"><MessagesSquare/>生成评论</button>
      </div>
    </template>
    <section v-if="p.sections.length" class="uw-structure">
      <div class="uw-blockhead"><h3>{{ p.kind==='plan'?'大纲骨架':'文案框架' }}</h3><button class="uw-plain" @click="p.tab='map'"><Network/>在脑图编辑</button></div>
      <button v-for="(section,i) of p.sections" :key="section.id" class="uw-structure-row" @click="p.focus=section.id;p.tab='map'">
        <span>{{ i+1 }}</span><div><strong>{{ section.title }}</strong><p>{{ section.points.join(' · ') }}</p></div><ChevronRight :size="15"/>
      </button>
    </section>
  </section>
</template>
<script setup>
import {computed,ref} from 'vue'
import { ChevronRight, Link2, ListTree, MessagesSquare, Network, Paperclip, Play, RefreshCw, ScrollText, Search } from 'lucide-vue-next'
import { changeCopyTopic, videoLink } from './model.mjs'
import { updateCommentLink } from './workflow.mjs'
const props=defineProps({p:Object,styles:Array,styleCard:Object,stylesLoading:Boolean,stylesError:String,busy:Boolean,picked:Object})
const emit=defineEmits(['run','refresh','play'])
const styleQuery=ref('')
const style=computed(()=>props.styleCard)
const filtered=computed(()=>props.styles.filter(s=>s===style.value||s.name.toLowerCase().includes(styleQuery.value.trim().toLowerCase())))
const link=computed(()=>videoLink(props.p.videoUrl,props.p.platform))
function setLink(event){
  const value=event.target.value
  updateCommentLink(props.p,value,videoLink(value,'bilibili')?'bilibili':videoLink(value)?'douyin':props.p.platform)
}
function switchPlatform(next){if(next!==props.p.platform)updateCommentLink(props.p,'',next)}
</script>
<style scoped>
.uw-brief.uw-stack{gap:17px}
.uw-style,.uw-switch-area{display:grid;gap:8px;min-width:0;grid-template-columns:minmax(0,1fr)}
.uw-style-card{border-radius:10px;padding:10px 12px;background:var(--uw-soft);font-size:12px;line-height:1.65}
.uw-style-card summary{cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.uw-style-card p{white-space:pre-line;max-height:170px;overflow:auto}
.uw-switch-area{border-top:1px solid var(--uw-line);padding-top:15px}
.uw-switch-area .uw-small,.uw-brief p{margin:0}
.uw-words input{width:82px}
.uw-structure{padding-top:13px;border-top:1px solid var(--uw-line)}
.uw-structure-row{display:flex;gap:10px;align-items:flex-start;width:100%;text-align:left;background:none;border:none;border-bottom:1px solid var(--uw-line);color:var(--text);padding:12px 2px;cursor:pointer;font:inherit;font-size:13px}
.uw-structure-row>span{color:var(--uw-accent);font-weight:700}
.uw-structure-row>div{flex:1;overflow-wrap:anywhere}
.uw-structure-row p{font-size:12px;color:var(--uw-dim);line-height:1.65;margin-top:5px}
.uw-structure-row:hover{color:var(--uw-accent)}
</style>
