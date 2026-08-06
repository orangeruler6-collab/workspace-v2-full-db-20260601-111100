<template>
  <section class="style-workbench-native">
    <div class="page writer-page">
      <div v-if="error" class="error" role="alert">{{ error }}</div>

      <section class="writer-workbench">
        <section class="panel writer-main">
          <div class="writer-refbar">
            <div class="writer-scene-switch" role="tablist" aria-label="切换写作场景">
              <button
                class="writer-scene-tab"
                :class="{ active: form.targetType === 'account' }"
                type="button"
                role="tab"
                :aria-selected="form.targetType === 'account'"
                @click="selectTargetType('account')">
                <span class="writer-scene-icon" aria-hidden="true">人</span>
                <span><strong>账号写作</strong><small>复刻单个账号的表达</small></span>
                <i aria-hidden="true">›</i>
              </button>
              <button
                class="writer-scene-tab"
                :class="{ active: form.targetType === 'project' }"
                type="button"
                role="tab"
                :aria-selected="form.targetType === 'project'"
                :disabled="!projects.length"
                @click="selectTargetType('project')">
                <span class="writer-scene-icon project" aria-hidden="true">项</span>
                <span><strong>项目写作</strong><small>遵循项目统一口径</small></span>
                <i aria-hidden="true">›</i>
              </button>
            </div>

            <Transition name="context-swap" mode="out-in">
              <div :key="form.targetType" class="writer-context-stage" :class="`is-${form.targetType}`">
                <label class="writer-context-control">
                  <span>{{ form.targetType === 'account' ? '参考账号' : '参考项目' }}</span>
                  <span class="writer-select-shell">
                    <span class="writer-select-prefix" aria-hidden="true">{{ form.targetType === 'account' ? '人' : '项' }}</span>
                    <select v-if="form.targetType === 'account'" class="writer-ref-select" v-model="form.accountId" aria-label="选择参考账号" @change="closeStyleCard">
                      <option value="">选择参考账号</option>
                      <option v-for="account in accounts" :key="account.id" :value="account.id">{{ platformLabel(account.platform) }} / {{ account.name }}</option>
                    </select>
                    <select v-else class="writer-ref-select" v-model="form.projectId" aria-label="选择参考项目" @change="closeStyleCard">
                      <option value="">选择参考项目</option>
                      <option v-for="project in projects" :key="project.id" :value="project.id">{{ project.name }}</option>
                    </select>
                    <i aria-hidden="true">⌄</i>
                  </span>
                </label>

                <div class="writer-context-actions" aria-label="当前写作设置">
                  <span class="writer-mode-chip"><i aria-hidden="true"></i>{{ form.sourceText.trim() ? '素材改写' : '自由写作' }}</span>
                  <button class="writer-save-toggle" type="button" :class="{ active: form.save }" :aria-pressed="form.save" @click="form.save = !form.save">
                    <span class="writer-toggle-track" aria-hidden="true"><i></i></span>
                    {{ form.save ? '保存草稿' : '仅生成' }}
                  </button>
                  <button class="btn writer-style-trigger" type="button" :disabled="!canOpenStyleCard" @click="openStyleCard">
                    <span aria-hidden="true">✦</span> 风格卡
                  </button>
                </div>
              </div>
            </Transition>
          </div>

          <div class="writer-content-grid">
            <div class="writer-task">
              <div class="section-title-row">
                <div class="writer-section-heading"><span>01</span><div><h2>写作需求</h2><p>告诉 AI 这次要写什么、给谁看</p></div></div>
                <span class="status-pill" :class="hasTaskInput ? 'done' : 'pending'">{{ form.sourceText.trim() ? '素材改写' : '主题新写' }}</span>
              </div>

              <label class="writer-field">
                <span>写作目标和要求</span>
                <textarea
                  class="writer-textarea main writer-goal-input"
                  v-model="form.prompt"
                  autocomplete="off"
                  placeholder="写作主题、目标人群、核心观点和具体要求；如果只是改写素材，也可以只写“更好玩一点”“控制在 600 字”。"></textarea>
              </label>

              <section class="writer-framework" :class="{ active: form.frameworkEnabled }">
                <label class="writer-framework-toggle">
                  <input v-model="form.frameworkEnabled" type="checkbox" :disabled="writing" />
                  <span class="writer-toggle-track" aria-hidden="true"><i></i></span>
                  <span>
                    <strong>框架写作</strong>
                    <small>指定开头、转折和结尾，AI 负责把中间内容自然串起来</small>
                  </span>
                </label>
                <Transition name="framework-expand">
                  <div v-if="form.frameworkEnabled" class="writer-framework-grid">
                    <label class="writer-framework-field">
                      <span><i>起</i><strong>开头</strong><small>第一句话怎么抓人</small></span>
                      <textarea v-model="form.frameworkOpening" class="writer-textarea" autocomplete="off" placeholder="例如：先抛一个反常识结论，不要铺垫背景"></textarea>
                    </label>
                    <label class="writer-framework-field">
                      <span><i>转</i><strong>转折</strong><small>中段在哪里翻一下</small></span>
                      <textarea v-model="form.frameworkTurn" class="writer-textarea" autocomplete="off" placeholder="例如：看起来是福利，真正离谱的是后面的限制"></textarea>
                    </label>
                    <label class="writer-framework-field">
                      <span><i>收</i><strong>结尾</strong><small>最后落到什么情绪</small></span>
                      <textarea v-model="form.frameworkEnding" class="writer-textarea" autocomplete="off" placeholder="例如：用一句好玩的反问收尾，引导评论"></textarea>
                    </label>
                  </div>
                </Transition>
              </section>

              <div class="writer-input-source-head">
                <div class="writer-section-heading compact"><span>02</span><div><h3>参考素材</h3><p>可混合文本、链接和本地文档</p></div></div>
                <button class="btn compact" type="button" :disabled="writing" @click="addMaterial">＋ 添加素材</button>
              </div>

              <div class="writer-material-list">
                <article v-for="(material, index) in materialInputs" :key="index" class="writer-material-card">
                  <div class="writer-material-head">
                    <strong>素材{{ index + 1 }}</strong>
                    <span>文本 / 链接</span>
                    <button
                      class="writer-material-remove"
                      type="button"
                      :disabled="materialInputs.length === 1 || writing"
                      :aria-label="`删除素材${index + 1}`"
                      @click="removeMaterial(index)">×</button>
                  </div>
                  <textarea
                    class="writer-textarea writer-material-input"
                    v-model="materialInputs[index]"
                    autocomplete="off"
                    placeholder="粘贴原文、草稿、飞书 / 企微 / 腾讯文档或抖音 / B站链接"
                    @input="syncSourceText"></textarea>
                  <div class="writer-material-tools">
                    <label class="btn compact writer-file-button" :class="{ disabled: materialFileStates[index]?.loading }">
                      {{ materialFileStates[index]?.loading ? '解析中…' : '导入本地文档' }}
                      <input
                        type="file"
                        accept=".txt,.md,.pdf,.doc,.docx,text/plain,text/markdown,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                        :disabled="writing || materialFileStates[index]?.loading"
                        @change="handleMaterialFile(index, $event)" />
                    </label>
                    <span>PDF / Word / TXT / MD</span>
                    <span v-if="materialFileStates[index]?.name" class="writer-file-name">{{ materialFileStates[index].name }}</span>
                  </div>
                  <small :class="{ error: materialFileStates[index]?.error }">
                    {{ materialFileStates[index]?.status || `素材${index + 1}${index === 0 ? ' 默认主参考' : ' 作为补充参考'}` }}
                  </small>
                </article>
              </div>

              <div v-if="form.sourceText.trim() || sourceUrls.length" class="source-detect-row" aria-live="polite">
                <span v-if="materialCount" class="status-pill done">{{ materialCount }} 个输入源</span>
                <span v-if="videoLinkCount" class="status-pill pending">{{ videoLinkCount }} 个视频待分析</span>
                <span v-if="documentLinkCount" class="status-pill pending">{{ documentLinkCount }} 份文档待读取</span>
                <span v-if="otherLinkCount" class="status-pill neutral">{{ otherLinkCount }} 个网页链接</span>
              </div>

              <div class="writer-actionbar">
                <button class="btn icon-toggle writer-web-toggle" :class="{ active: form.useWebResearch }" type="button" :disabled="writing" :aria-pressed="form.useWebResearch" @click="form.useWebResearch = !form.useWebResearch">
                  <span aria-hidden="true">⌁</span>{{ form.useWebResearch ? '联网补充已开启' : '联网补充已关闭' }}
                </button>
                <button v-if="writing" class="btn danger-soft" type="button" @click="cancelWrite">取消</button>
                <button class="btn primary" type="button" :disabled="!canWrite || writing" @click="writeCopy">
                  <span aria-hidden="true">✦</span>{{ writing ? workingLabel : '生成文案' }}
                </button>
              </div>
            </div>

            <div class="writer-result">
              <div class="section-title-row">
                <div class="writer-section-heading"><span>03</span><div><h2>当前稿件</h2><p>生成后可继续重写和复制</p></div></div>
                <div v-if="resultText" class="button-row">
                  <button class="btn" type="button" @click="copyResult">{{ copied ? '已复制' : '复制' }}</button>
                  <button class="btn" type="button" :disabled="!canWrite || writing" @click="writeCopy">重写</button>
                </div>
                <span v-else class="status-pill pending" :data-busy="writing ? 'true' : undefined">{{ writing ? workingLabel : '待输入' }}</span>
              </div>
              <div v-if="writing" class="writer-progress-note">
                <span class="progress-spinner" aria-hidden="true"></span>
                <span>{{ workingMessage }}</span>
              </div>
              <div class="result-box" :class="{ empty: !resultText, stale: writing && resultText }">
                <template v-if="writing && !resultText">素材处理完成后会在这里生成新稿。</template>
                <template v-else-if="resultText">{{ resultText }}</template>
                <div v-else class="writer-result-empty">
                  <span aria-hidden="true">✦</span>
                  <strong>稿件会出现在这里</strong>
                  <small>左侧填好需求和素材后，点击“生成文案”</small>
                </div>
              </div>
              <div v-if="sourceResultSummary" class="source-result-summary">{{ sourceResultSummary }}</div>
            </div>
          </div>
        </section>

        <aside class="panel writer-history-panel">
          <div class="writer-history-shell">
            <div class="writer-history-header">
              <div>
                <span class="writer-history-kicker">DRAFTS</span>
                <h2>写作记录</h2>
                <p class="pane-subtitle">共 {{ drafts.length }} 个版本</p>
              </div>
              <button class="btn compact" type="button" :disabled="loading" @click="loadAll">刷新</button>
            </div>
            <div class="writer-history-body">
              <div class="writer-history-list">
                <div v-if="!drafts.length" class="writer-history-empty">
                  <span aria-hidden="true">□</span>
                  <strong>还没有写作记录</strong>
                  <small>开启“保存草稿”后，生成内容会出现在这里</small>
                </div>
                <button
                  v-for="draft in drafts"
                  :key="draft.id"
                  type="button"
                  class="list-button"
                  :class="{ active: draft.id === activeDraftId }"
                  @click="openDraft(draft)">
                  <span class="writer-history-copy">
                    <strong class="list-title">{{ draft.title || '未命名草稿' }}</strong>
                    <span class="list-meta">{{ draft.accountName || draft.projectName || draft.targetType }} · {{ timeLabel(draft.updatedAt || draft.createdAt) }}</span>
                  </span>
                  <span class="status-pill">{{ modeLabel(draft.mode) }}</span>
                </button>
              </div>
            </div>
          </div>
        </aside>
      </section>

      <div v-if="styleCardOpen" class="modal-backdrop" @click.self="closeStyleCard">
        <section class="modal-panel writer-style-modal" role="dialog" aria-modal="true" aria-labelledby="writer-style-card-title">
          <header class="modal-header writer-style-modal-header">
            <div>
              <span class="writer-style-eyebrow">{{ form.targetType === 'account' ? '账号表达风格' : '项目统一风格' }}</span>
              <h2 id="writer-style-card-title">{{ activeTitle || '当前对象' }} · 风格卡</h2>
              <p>生成文案时会自动参考这里的语言习惯、节奏和表达边界。</p>
            </div>
            <button class="writer-modal-close" type="button" aria-label="关闭风格卡" @click="closeStyleCard">×</button>
          </header>

          <div class="writer-style-modal-body">
            <div v-if="loadingStyleCard" class="writer-style-loading">
              <span class="progress-spinner" aria-hidden="true"></span> 正在读取风格卡…
            </div>
            <textarea
              v-else
              v-model="styleCardDraft"
              class="writer-style-editor"
              placeholder="还没有风格卡。可以写下常用语气、句式节奏、喜欢或避免的表达，保存后生成文案会自动参考。"></textarea>
            <p v-if="styleCardError" class="error" role="alert">{{ styleCardError }}</p>
            <p v-if="styleCardNotice" class="writer-style-notice" role="status">{{ styleCardNotice }}</p>
          </div>

          <footer class="modal-footer">
            <button class="btn" type="button" :disabled="savingStyleCard" @click="closeStyleCard">取消</button>
            <button class="btn primary" type="button" :disabled="loadingStyleCard || savingStyleCard || !canOpenStyleCard" @click="saveCurrentStyleCard">
              {{ savingStyleCard ? '保存中…' : '保存风格卡' }}
            </button>
          </footer>
        </section>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import {
  loadAccountDetail,
  loadDrafts,
  loadProjectDetail,
  loadStyleLibrary,
  loadStyleWorkbenchJob,
  cancelStyleWorkbenchJob,
  saveAccountStyle,
  saveProjectStyle,
  startStyleWriteJob
} from '../api/styleWorkbench'
import { parseWorkflowDocument } from '../api/tools'

const loading = ref(false)
const writing = ref(false)
const error = ref('')
const library = ref(null)
const draftState = ref({ drafts: [] })
const resultText = ref('')
const copied = ref(false)
const activeDraftId = ref('')
const sourceDigest = ref(null)
const writeStage = ref('')
const writeStageMessage = ref('')
const writeProgress = ref(0)
const activeWriteJobId = ref('')
const materialInputs = ref([''])
const materialFileStates = ref([emptyMaterialFileState()])
const styleCardOpen = ref(false)
const loadingStyleCard = ref(false)
const savingStyleCard = ref(false)
const styleCardDraft = ref('')
const styleCardError = ref('')
const styleCardNotice = ref('')
let writeController = null
const form = reactive({
  targetType: 'account',
  accountId: '',
  projectId: '',
  mode: 'rewrite',
  prompt: '',
  sourceText: '',
  supportDocLinks: '',
  save: true,
  useWebResearch: true,
  frameworkEnabled: false,
  frameworkOpening: '',
  frameworkTurn: '',
  frameworkEnding: ''
})

const accounts = computed(() => library.value?.accounts || [])
const projects = computed(() => library.value?.projects || [])
const drafts = computed(() => Array.isArray(draftState.value) ? draftState.value : (draftState.value?.drafts || []))
const selectedAccount = computed(() => accounts.value.find((account) => account.id === form.accountId) || null)
const selectedProject = computed(() => projects.value.find((project) => project.id === form.projectId) || null)
const activeTitle = computed(() => {
  if (form.targetType === 'project') return selectedProject.value?.name || ''
  return selectedAccount.value?.name || ''
})
const canOpenStyleCard = computed(() => Boolean(form.targetType === 'project' ? selectedProject.value : selectedAccount.value))
const allInputText = computed(() => [form.prompt, form.sourceText, form.supportDocLinks].filter(Boolean).join('\n'))
const frameworkInputText = computed(() => form.frameworkEnabled
  ? [form.frameworkOpening, form.frameworkTurn, form.frameworkEnding].filter(Boolean).join('\n')
  : '')
const hasTaskInput = computed(() => Boolean([allInputText.value, frameworkInputText.value].filter(Boolean).join('\n').trim()))
const canWrite = computed(() => Boolean(form.targetType === 'account' ? form.accountId : form.projectId) && hasTaskInput.value)
const sourceUrls = computed(() => uniqueUrls(allInputText.value))
const videoLinkCount = computed(() => sourceUrls.value.filter(isVideoUrl).length)
const otherLinkCount = computed(() => sourceUrls.value.filter((url) => !isVideoUrl(url) && !isDocumentUrl(url)).length)
const documentLinkCount = computed(() => sourceUrls.value.filter(isDocumentUrl).length)
const materialCount = computed(() => materialInputs.value.filter((part) => part.trim()).length)
const workingLabel = computed(() => {
  if (writeStageMessage.value) return writeStageMessage.value.replace(/[。.!！]+$/g, '')
  if (documentLinkCount.value && videoLinkCount.value) return '读取文档并分析视频中'
  if (documentLinkCount.value) return '读取文档中'
  if (videoLinkCount.value) return '分析视频中'
  return '生成中'
})
const workingMessage = computed(() => {
  if (writeStageMessage.value) {
    const suffix = writeStage.value === 'generate'
      ? '内容会边生成边显示，可随时取消。'
      : '任务在后台继续执行，可随时取消。'
    return `${writeStageMessage.value.replace(/[。.!！]+$/g, '')}。${suffix}`
  }
  return `${workingLabel.value}。任务在后台继续执行，可随时取消。`
})
const sourceResultSummary = computed(() => {
  if (!sourceDigest.value) return ''
  const parts = []
  if (sourceDigest.value.documentLinkCount) parts.push(`已读取 ${sourceDigest.value.documentLinkCount} 份文档`)
  if (sourceDigest.value.videoLinkCount) parts.push(`已分析 ${sourceDigest.value.videoLinkCount} 个视频`)
  if (sourceDigest.value.textMaterialCount) parts.push(`${sourceDigest.value.textMaterialCount} 条有效素材`)
  return parts.length ? `本次素材：${parts.join(' · ')}` : ''
})

onMounted(loadAll)

function selectTargetType(targetType) {
  form.targetType = targetType
  closeStyleCard()
}

function closeStyleCard() {
  styleCardOpen.value = false
  styleCardError.value = ''
  styleCardNotice.value = ''
}

async function openStyleCard() {
  if (!canOpenStyleCard.value) return
  styleCardOpen.value = true
  loadingStyleCard.value = true
  styleCardError.value = ''
  styleCardNotice.value = ''
  styleCardDraft.value = ''
  try {
    if (form.targetType === 'project') {
      const detail = await loadProjectDetail(form.projectId, true)
      styleCardDraft.value = detail?.style || ''
    } else {
      const detail = await loadAccountDetail({
        platform: selectedAccount.value.platform,
        accountId: selectedAccount.value.id,
        includeStyle: true
      })
      styleCardDraft.value = detail?.style || ''
    }
  } catch (err) {
    styleCardError.value = err.message || '风格卡读取失败'
  } finally {
    loadingStyleCard.value = false
  }
}

async function saveCurrentStyleCard() {
  if (!canOpenStyleCard.value || loadingStyleCard.value || savingStyleCard.value) return
  savingStyleCard.value = true
  styleCardError.value = ''
  styleCardNotice.value = ''
  try {
    if (form.targetType === 'project') {
      await saveProjectStyle({ projectId: selectedProject.value.id, content: styleCardDraft.value })
    } else {
      await saveAccountStyle({
        platform: selectedAccount.value.platform,
        accountId: selectedAccount.value.id,
        content: styleCardDraft.value
      })
    }
    styleCardNotice.value = '已保存，下一次生成会使用这张风格卡。'
  } catch (err) {
    styleCardError.value = err.message || '风格卡保存失败'
  } finally {
    savingStyleCard.value = false
  }
}

async function loadAll() {
  loading.value = true
  error.value = ''
  try {
    const [nextLibrary, nextDrafts] = await Promise.all([loadStyleLibrary(), loadDrafts()])
    library.value = nextLibrary
    draftState.value = nextDrafts
    if (!form.accountId && accounts.value[0]) form.accountId = accounts.value[0].id
    if (!form.projectId && projects.value[0]) form.projectId = projects.value[0].id
  } catch (err) {
    error.value = err.message || '写作数据读取失败'
  } finally {
    loading.value = false
  }
}

async function writeCopy() {
  if (writing.value) return
  const targetId = form.targetType === 'account' ? form.accountId : form.projectId
  if (!targetId) {
    error.value = '请选择写作对象'
    return
  }
  writing.value = true
  error.value = ''
  writeStage.value = 'queued'
  writeStageMessage.value = '正在创建写作任务'
  writeProgress.value = 0
  activeWriteJobId.value = ''
  try {
    const account = accounts.value.find((item) => item.id === form.accountId)
    const promptUrls = uniqueUrls(form.prompt)
    const embeddedSourceUrls = promptUrls.filter((url) => isVideoUrl(url))
    const resolvedSourceText = [form.sourceText, ...embeddedSourceUrls].filter(Boolean).join('\n\n')
    const resolvedSupportDocLinks = uniqueUrls(allInputText.value).filter(isDocumentUrl).join('\n')
    const resolvedMode = resolvedSourceText.trim()
      ? (form.mode === 'script' || form.mode === 'commentary' ? form.mode : 'rewrite')
      : 'topic'
    const payload = {
      targetType: form.targetType,
      platform: account?.platform,
      accountId: form.targetType === 'account' ? form.accountId : undefined,
      projectId: form.targetType === 'project' ? form.projectId : undefined,
      mode: resolvedMode,
      prompt: buildWritePrompt(),
      sourceText: resolvedSourceText,
      supportDocLinks: resolvedSupportDocLinks || form.supportDocLinks,
      save: form.save,
      useWebResearch: form.useWebResearch
    }
    const started = await startStyleWriteJob(payload)
    const createdJob = started.job || started
    if (!createdJob?.id) throw new Error('后台没有返回写作任务编号')
    activeWriteJobId.value = createdJob.id
    const result = await waitForWriteJob(createdJob.id)
    resultText.value = result.content || ''
    sourceDigest.value = result.sourceDigest || null
    if (result.draft) {
      activeDraftId.value = result.draft.id
      await loadAll()
    }
  } catch (err) {
    error.value = err.message || '文案生成失败'
  } finally {
    writeController = null
    activeWriteJobId.value = ''
    writeStage.value = ''
    writeStageMessage.value = ''
    writeProgress.value = 0
    writing.value = false
  }
}

async function waitForWriteJob(jobId) {
  while (true) {
    const response = await loadStyleWorkbenchJob(jobId)
    const job = response.job || response
    writeStage.value = job.stage || 'running'
    writeStageMessage.value = job.message || '正在处理写作任务'
    writeProgress.value = Math.max(0, Math.min(100, Number(job.progress || 0)))
    if (typeof job.partialText === 'string' && job.partialText.trim()) resultText.value = job.partialText
    if (job.status === 'completed') return job.result || { content: job.partialText || '' }
    if (['failed', 'cancelled', 'interrupted'].includes(job.status)) {
      throw new Error(job.error || job.message || (job.status === 'cancelled' ? '已取消本次生成。' : '文案生成失败'))
    }
    await new Promise((resolve) => window.setTimeout(resolve, 1200))
  }
}

async function cancelWrite() {
  if (activeWriteJobId.value) {
    try {
      await cancelStyleWorkbenchJob(activeWriteJobId.value)
      writeStageMessage.value = '正在取消本次生成'
    } catch (err) {
      error.value = err.message || '取消失败'
    }
    return
  }
  writeController?.abort()
}

function addMaterial() {
  materialInputs.value.push('')
  materialFileStates.value.push(emptyMaterialFileState())
}

function removeMaterial(index) {
  if (materialInputs.value.length === 1) return
  materialInputs.value.splice(index, 1)
  materialFileStates.value.splice(index, 1)
  syncSourceText()
}

function emptyMaterialFileState() {
  return { name: '', status: '', error: false, loading: false }
}

async function handleMaterialFile(index, event) {
  const file = event?.target?.files?.[0]
  if (event?.target) event.target.value = ''
  if (!file || !materialFileStates.value[index]) return
  const state = materialFileStates.value[index]
  state.name = file.name
  state.status = '正在解析本地文档…'
  state.error = false
  state.loading = true
  try {
    if (file.size > 25 * 1024 * 1024) throw new Error('文件不能超过 25MB')
    const ext = String(file.name || '').split('.').pop()?.toLowerCase()
    let text = ''
    if (ext === 'txt' || ext === 'md') {
      text = await file.text()
    } else {
      const fileData = await readFileAsBase64(file)
      const result = await parseWorkflowDocument({ filename: file.name, size: file.size, file_data: fileData })
      if (result?.error) throw new Error(result.error)
      text = String(result?.text || '')
    }
    text = text.replace(/\r\n?/g, '\n').trim()
    if (!text) throw new Error('文档里没有提取到可用文字')
    const imported = `【本地文档：${file.name}】\n${text}`
    materialInputs.value[index] = [materialInputs.value[index].trim(), imported].filter(Boolean).join('\n\n')
    syncSourceText()
    state.status = `已导入 ${file.name}`
  } catch (err) {
    state.error = true
    state.status = `导入失败：${err.message || String(err)}`
  } finally {
    state.loading = false
  }
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || '').split(',', 2)[1] || '')
    reader.onerror = () => reject(reader.error || new Error('文件读取失败'))
    reader.readAsDataURL(file)
  })
}

function syncSourceText() {
  form.sourceText = materialInputs.value
    .map((item) => item.trim())
    .filter(Boolean)
    .join('\n\n')
}

function restoreMaterialInputs(value) {
  const parts = String(value || '')
    .split(/\n\s*\n+/)
    .map((item) => item.trim())
    .filter(Boolean)
  materialInputs.value = parts.length ? parts : ['']
  materialFileStates.value = materialInputs.value.map(() => emptyMaterialFileState())
  syncSourceText()
}

function openDraft(draft) {
  activeDraftId.value = draft.id
  resultText.value = draft.content || ''
  sourceDigest.value = draft.sourceDigest || null
  form.mode = draft.mode || form.mode
  form.targetType = draft.targetType || form.targetType
  restoreWritePrompt(draft.prompt || '')
  form.sourceText = [draft.input, draft.supportDocLinks].filter(Boolean).join('\n\n')
  form.supportDocLinks = ''
  restoreMaterialInputs(form.sourceText)
  if (draft.accountId) form.accountId = draft.accountId
  if (draft.projectId) form.projectId = draft.projectId
}

function buildWritePrompt() {
  if (!form.frameworkEnabled) return form.prompt
  const frameworkLines = [
    form.frameworkOpening.trim() ? `开头：${form.frameworkOpening.trim()}` : '',
    form.frameworkTurn.trim() ? `转折：${form.frameworkTurn.trim()}` : '',
    form.frameworkEnding.trim() ? `结尾：${form.frameworkEnding.trim()}` : ''
  ].filter(Boolean)
  if (!frameworkLines.length) return form.prompt
  return [form.prompt.trim(), `【框架写作】\n${frameworkLines.join('\n')}`].filter(Boolean).join('\n\n')
}

function restoreWritePrompt(value) {
  const text = String(value || '')
  const match = text.match(/(?:^|\n\n)【框架写作】\n([\s\S]*)$/)
  if (!match) {
    form.prompt = text
    form.frameworkEnabled = false
    form.frameworkOpening = ''
    form.frameworkTurn = ''
    form.frameworkEnding = ''
    return
  }
  const block = match[1]
  form.prompt = text.slice(0, match.index).trim()
  form.frameworkEnabled = true
  form.frameworkOpening = block.match(/^开头：([\s\S]*?)(?=\n转折：|\n结尾：|$)/m)?.[1]?.trim() || ''
  form.frameworkTurn = block.match(/^转折：([\s\S]*?)(?=\n结尾：|$)/m)?.[1]?.trim() || ''
  form.frameworkEnding = block.match(/^结尾：([\s\S]*)$/m)?.[1]?.trim() || ''
}

async function copyResult() {
  const text = String(resultText.value || '').trim()
  if (!text) {
    error.value = '没有可复制的文案。'
    return
  }
  try {
    await copyTextToClipboard(text)
    copied.value = true
    error.value = ''
    window.setTimeout(() => { copied.value = false }, 1600)
  } catch (err) {
    error.value = '复制失败，请手动选择结果复制。'
  }
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard?.writeText && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text)
      return
    } catch {
      // Fall back for browsers that expose Clipboard but deny the write.
    }
  }

  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none;'
  document.body.appendChild(textarea)
  textarea.focus()
  textarea.select()
  const copied = document.execCommand('copy')
  textarea.remove()
  if (!copied) throw new Error('浏览器拒绝了复制操作')
}

function uniqueUrls(value) {
  const urls = String(value || '').match(/https?:\/\/[^\s<>"']+/gi) || []
  return [...new Set(urls.map((url) => url.replace(/[)\]}>，。！？、；;,.!?）】]+$/g, '')))]
}

function isVideoUrl(url) {
  return /(?:douyin\.com|iesdouyin\.com|bilibili\.com|b23\.tv)\//i.test(url)
}

function isDocumentUrl(url) {
  return /(?:feishu\.cn|larksuite\.com|feishu-boe\.cn)\/(?:docx|docs|doc|wiki)\//i.test(url) || /(?:doc\.weixin\.qq\.com|docs\.qq\.com)\//i.test(url)
}

function platformLabel(platform) {
  return platform === 'bilibili' ? 'B站' : '抖音'
}

function modeLabel(mode) {
  if (mode === 'topic') return '选题'
  if (mode === 'script') return '脚本'
  if (mode === 'commentary') return '口播'
  if (mode === 'rewrite') return '改写'
  return mode || '草稿'
}

function timeLabel(value) {
  if (!value) return ''
  return new Date(value).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}
</script>

<style scoped>
.writer-refbar {
  display: grid;
  grid-template-columns: minmax(330px, 520px) minmax(0, 1fr);
  align-items: end;
  gap: 12px;
  padding: 14px;
  background:
    radial-gradient(circle at 0 0, color-mix(in oklch, var(--accent) 11%, transparent), transparent 38%),
    color-mix(in oklch, var(--panel-raised) 94%, var(--surface-soft));
}

.writer-history-kicker {
  color: var(--accent-strong);
  font-size: 10px;
  font-weight: 800;
  letter-spacing: .14em;
}

.writer-scene-switch {
  display: grid;
  width: 100%;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  padding: 5px;
  border: 1px solid var(--line-subtle);
  border-radius: 16px;
  background: color-mix(in oklch, var(--surface-soft) 78%, transparent);
}

.writer-scene-tab {
  display: grid;
  min-width: 0;
  grid-template-columns: 34px minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  padding: 10px;
  border: 1px solid transparent;
  border-radius: 12px;
  color: var(--muted-strong);
  background: transparent;
  cursor: pointer;
  text-align: left;
  transition: transform .18s ease, border-color .18s ease, background .18s ease, box-shadow .18s ease;
}

.writer-scene-tab > span:nth-child(2) {
  display: grid;
  min-width: 0;
  gap: 2px;
}

.writer-scene-tab strong {
  color: inherit;
  font-size: 13px;
}

.writer-scene-tab small {
  overflow: hidden;
  color: var(--muted);
  font-size: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.writer-scene-tab > i {
  color: var(--muted);
  font-size: 20px;
  font-style: normal;
}

.writer-scene-tab.active {
  border-color: color-mix(in oklch, var(--accent) 26%, var(--line));
  color: var(--text-strong);
  background: var(--panel-raised);
  box-shadow: 0 8px 20px color-mix(in oklch, var(--text-strong) 6%, transparent);
}

.writer-scene-tab:hover:not(:disabled) {
  transform: translateY(-1px);
}

.writer-scene-tab:disabled {
  cursor: not-allowed;
  opacity: .45;
}

.writer-scene-icon,
.writer-context-mark {
  display: grid;
  place-items: center;
  border-radius: 10px;
  color: var(--accent-strong);
  background: color-mix(in oklch, var(--accent-tint) 82%, var(--panel-raised));
  font-size: 11px;
  font-weight: 800;
}

.writer-scene-icon {
  width: 34px;
  height: 34px;
}

.writer-scene-icon.project,
.is-project .writer-context-mark {
  color: var(--amber-strong, #9a641d);
  background: color-mix(in oklch, var(--amber-soft) 72%, var(--panel-raised));
}

.writer-context-stage {
  display: grid;
  min-width: 0;
  grid-template-columns: minmax(210px, 1fr) auto;
  align-items: end;
  gap: 10px;
  padding: 5px;
  border: 1px solid color-mix(in oklch, var(--accent) 20%, var(--line-subtle));
  border-radius: 16px;
  background:
    linear-gradient(120deg, color-mix(in oklch, var(--accent-tint) 58%, transparent), transparent 42%),
    var(--panel-raised);
}

.writer-context-stage.is-project {
  border-color: color-mix(in oklch, var(--amber) 22%, var(--line-subtle));
  background:
    linear-gradient(120deg, color-mix(in oklch, var(--amber-soft) 52%, transparent), transparent 42%),
    var(--panel-raised);
}

.writer-context-control > span:first-child {
  color: var(--muted);
  font-size: 9px;
  font-weight: 800;
  letter-spacing: .1em;
}

.writer-context-control {
  display: grid;
  min-width: 0;
  gap: 3px;
}

.writer-context-control .writer-ref-select {
  width: 100%;
  min-height: 40px;
  padding: 0 38px 0 43px;
  border: 0;
  border-radius: 11px;
  outline: none;
  appearance: none;
  background: var(--surface-raised);
  color: var(--text-strong);
  font-weight: 650;
  cursor: pointer;
}

.writer-select-shell {
  position: relative;
  display: block;
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 11px;
  background: var(--surface-raised);
  transition: border-color .18s ease, box-shadow .18s ease;
}

.writer-select-shell:focus-within {
  border-color: color-mix(in oklch, var(--accent) 52%, var(--line));
  box-shadow: 0 0 0 3px color-mix(in oklch, var(--accent) 12%, transparent);
}

.writer-select-prefix {
  position: absolute;
  z-index: 1;
  top: 50%;
  left: 9px;
  display: grid;
  width: 25px;
  height: 25px;
  place-items: center;
  border-radius: 8px;
  transform: translateY(-50%);
  color: var(--accent-strong);
  background: color-mix(in oklch, var(--accent-tint) 76%, var(--panel-raised));
  font-size: 10px;
  font-weight: 800;
  pointer-events: none;
}

.is-project .writer-select-prefix {
  color: var(--amber-strong, #9a641d);
  background: color-mix(in oklch, var(--amber-soft) 72%, var(--panel-raised));
}

.writer-select-shell > i {
  position: absolute;
  top: 50%;
  right: 13px;
  transform: translateY(-58%);
  color: var(--muted);
  font-size: 16px;
  font-style: normal;
  pointer-events: none;
}

.writer-context-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.writer-mode-chip,
.writer-save-toggle {
  min-height: 38px;
  border: 1px solid var(--line-subtle);
  border-radius: 10px;
  color: var(--muted-strong);
  background: var(--surface-raised);
  font-size: 11px;
  font-weight: 700;
}

.writer-mode-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 12px;
}

.writer-mode-chip > i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--green);
}

.writer-save-toggle {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 0 11px;
  cursor: pointer;
  transition: border-color .18s ease, background .18s ease, color .18s ease;
}

.writer-save-toggle.active {
  border-color: color-mix(in oklch, var(--accent) 32%, var(--line));
  color: var(--accent-strong);
  background: color-mix(in oklch, var(--accent-tint) 62%, var(--surface-raised));
}

.writer-toggle-track {
  position: relative;
  width: 27px;
  height: 16px;
  border-radius: 999px;
  background: var(--line-strong);
  transition: background .18s ease;
}

.writer-toggle-track i {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--panel-raised);
  box-shadow: 0 1px 3px color-mix(in oklch, var(--text-strong) 24%, transparent);
  transition: transform .18s ease;
}

.writer-save-toggle.active .writer-toggle-track {
  background: var(--accent);
}

.writer-save-toggle.active .writer-toggle-track i {
  transform: translateX(11px);
}

.writer-style-trigger {
  display: inline-flex;
  min-width: 88px;
  min-height: 38px;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border-color: color-mix(in oklch, var(--accent) 30%, var(--line));
  color: var(--accent-strong);
  background: color-mix(in oklch, var(--accent-tint) 68%, var(--surface-raised));
  box-shadow: none;
}

.writer-style-trigger:hover:not(:disabled) {
  transform: translateY(-1px);
  background: color-mix(in oklch, var(--accent-tint) 84%, var(--surface-raised));
}

.context-swap-enter-active,
.context-swap-leave-active {
  transition: opacity .16s ease, transform .16s ease;
}

.context-swap-enter-from {
  opacity: 0;
  transform: translateY(5px);
}

.context-swap-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

.writer-style-modal {
  width: min(680px, calc(100vw - 32px));
  overflow: hidden;
}

.writer-style-modal-header {
  align-items: flex-start;
  padding: 22px 24px 18px;
  background:
    radial-gradient(circle at 0 0, color-mix(in oklch, var(--accent) 18%, transparent), transparent 52%),
    var(--panel-raised);
}

.writer-style-modal-header h2,
.writer-style-modal-header p {
  margin: 0;
}

.writer-style-modal-header h2 {
  margin-top: 5px;
  color: var(--text-strong);
  font-size: 20px;
}

.writer-style-modal-header p {
  margin-top: 7px;
  color: var(--muted);
  font-size: 12px;
}

.writer-style-eyebrow {
  color: var(--accent-strong);
  font-size: 11px;
  font-weight: 800;
  letter-spacing: .08em;
}

.writer-modal-close {
  display: grid;
  width: 32px;
  height: 32px;
  flex: 0 0 auto;
  place-items: center;
  border: 1px solid var(--line);
  border-radius: 9px;
  color: var(--muted);
  background: var(--panel-raised);
  cursor: pointer;
  font-size: 19px;
}

.writer-style-modal-body {
  padding: 18px 24px 20px;
}

.writer-style-editor {
  width: 100%;
  min-height: 300px;
  resize: vertical;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 14px;
  outline: none;
  color: var(--text-strong);
  background: color-mix(in oklch, var(--panel-raised) 96%, var(--accent-tint));
  font: inherit;
  font-size: 13px;
  line-height: 1.75;
  box-sizing: border-box;
}

.writer-style-editor:focus {
  border-color: color-mix(in oklch, var(--accent) 62%, transparent);
  box-shadow: 0 0 0 3px color-mix(in oklch, var(--accent) 12%, transparent);
}

.writer-style-loading {
  display: flex;
  min-height: 300px;
  align-items: center;
  justify-content: center;
  gap: 9px;
  color: var(--muted);
}

.writer-style-notice {
  margin: 10px 0 0;
  color: #21805b;
  font-size: 12px;
}

.source-result-summary {
  color: var(--muted);
  font-size: 12px;
}

.writer-field-help {
  color: var(--muted);
  font-size: 12px;
  font-weight: 400;
  line-height: 1.5;
}

.writer-goal-input {
  min-height: 160px;
}

.writer-framework {
  overflow: hidden;
  border: 1px solid var(--line-subtle);
  border-radius: 14px;
  background: color-mix(in oklch, var(--surface-soft) 64%, var(--panel-raised));
  transition: border-color .18s ease, background .18s ease, box-shadow .18s ease;
}

.writer-framework.active {
  min-height: max-content;
  border-color: color-mix(in oklch, var(--accent) 30%, var(--line));
  background: color-mix(in oklch, var(--accent-tint) 28%, var(--panel-raised));
  box-shadow: 0 9px 24px color-mix(in oklch, var(--accent) 7%, transparent);
}

.writer-framework-toggle {
  display: flex;
  min-height: 58px;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  cursor: pointer;
}

.writer-framework-toggle > input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}

.writer-framework-toggle > span:last-child {
  display: grid;
  min-width: 0;
  gap: 2px;
}

.writer-framework-toggle strong {
  color: var(--text-strong);
  font-size: 12px;
}

.writer-framework-toggle small {
  color: var(--muted);
  font-size: 10px;
  line-height: 1.4;
}

.writer-framework.active .writer-toggle-track {
  background: var(--accent);
}

.writer-framework.active .writer-toggle-track i {
  transform: translateX(11px);
}

.writer-framework-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  padding: 0 10px 10px;
}

.writer-framework-field {
  display: grid;
  min-width: 0;
  gap: 7px;
  padding: 10px;
  border: 1px solid color-mix(in oklch, var(--accent) 14%, var(--line-subtle));
  border-radius: 11px;
  background: color-mix(in oklch, var(--panel-raised) 94%, transparent);
}

.writer-framework-field > span {
  display: grid;
  grid-template-columns: 25px auto;
  align-items: center;
  column-gap: 7px;
}

.writer-framework-field > span i {
  grid-row: 1 / 3;
  display: grid;
  width: 25px;
  height: 25px;
  place-items: center;
  border-radius: 8px;
  color: var(--accent-strong);
  background: color-mix(in oklch, var(--accent-tint) 76%, var(--panel-raised));
  font-size: 10px;
  font-style: normal;
  font-weight: 800;
}

.writer-framework-field > span strong {
  color: var(--text-strong);
  font-size: 11px;
}

.writer-framework-field > span small {
  color: var(--muted);
  font-size: 9px;
}

.writer-framework-field textarea {
  min-height: 90px;
  resize: vertical;
  font-size: 11px;
}

.framework-expand-enter-active,
.framework-expand-leave-active {
  transition: opacity .16s ease, transform .16s ease;
}

.framework-expand-enter-from,
.framework-expand-leave-to {
  opacity: 0;
  transform: translateY(-5px);
}

.writer-workbench {
  gap: 18px;
}

.writer-page .writer-task {
  grid-auto-rows: max-content;
  align-content: start;
}

.writer-main,
.writer-history-panel {
  overflow: hidden;
  border-radius: 18px;
  box-shadow: 0 14px 38px color-mix(in oklch, var(--text-strong) 5%, transparent);
}

.writer-content-grid {
  background: var(--panel-raised);
}

.writer-task,
.writer-result {
  gap: 18px;
  padding: 22px;
}

.writer-result {
  background:
    radial-gradient(circle at 100% 0, color-mix(in oklch, var(--accent) 6%, transparent), transparent 35%),
    var(--panel-raised);
}

.writer-section-heading {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 10px;
}

.writer-section-heading > span {
  display: grid;
  width: 30px;
  height: 30px;
  flex: 0 0 auto;
  place-items: center;
  border: 1px solid color-mix(in oklch, var(--accent) 20%, var(--line));
  border-radius: 9px;
  color: var(--accent-strong);
  background: color-mix(in oklch, var(--accent-tint) 66%, var(--panel-raised));
  font-size: 10px;
  font-weight: 800;
}

.writer-section-heading > div {
  display: grid;
  min-width: 0;
  gap: 2px;
}

.writer-section-heading h2,
.writer-section-heading h3,
.writer-section-heading p {
  margin: 0;
}

.writer-section-heading h2,
.writer-section-heading h3 {
  color: var(--text-strong);
  line-height: 1.2;
}

.writer-section-heading h2 {
  font-size: 15px;
}

.writer-section-heading h3 {
  font-size: 13px;
}

.writer-section-heading p {
  color: var(--muted);
  font-size: 10px;
}

.writer-section-heading.compact > span {
  width: 28px;
  height: 28px;
}

.writer-field > span {
  padding-left: 2px;
  color: var(--muted-strong);
  font-size: 11px;
  font-weight: 750;
}

.writer-textarea {
  padding: 13px 14px;
  border-radius: 13px;
  line-height: 1.65;
}

.writer-input-source-head,
.writer-material-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.writer-material-list {
  display: grid;
  gap: 10px;
}

.writer-material-card {
  display: grid;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--line-subtle);
  border-radius: 14px;
  background: color-mix(in oklch, var(--panel-raised) 94%, var(--surface-soft));
  transition: border-color .18s ease, box-shadow .18s ease, transform .18s ease;
}

.writer-material-card:focus-within {
  border-color: color-mix(in oklch, var(--accent) 34%, var(--line));
  box-shadow: 0 10px 24px color-mix(in oklch, var(--text-strong) 5%, transparent);
}

.writer-material-head strong {
  color: var(--text-strong);
  font-size: 12px;
}

.writer-material-head > span,
.writer-material-card > small {
  color: var(--muted);
  font-size: 11px;
}

.writer-material-head > span {
  margin-left: auto;
}

.writer-material-remove {
  display: inline-grid;
  width: 24px;
  height: 24px;
  place-items: center;
  border: 1px solid transparent;
  border-radius: 7px;
  color: var(--muted);
  background: transparent;
  cursor: pointer;
  font-size: 17px;
}

.writer-material-remove:hover:not(:disabled) {
  color: #b64141;
  background: color-mix(in srgb, #e86868 10%, transparent);
}

.writer-material-remove:disabled {
  cursor: default;
  opacity: .32;
}

.writer-textarea.writer-material-input {
  min-height: 118px;
  max-height: 240px;
  background: var(--surface-raised);
}

.writer-material-tools {
  display: flex;
  min-width: 0;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  color: var(--muted);
  font-size: 11px;
}

.writer-file-button {
  position: relative;
  overflow: hidden;
  cursor: pointer;
}

.writer-file-button.disabled {
  cursor: wait;
  opacity: .62;
}

.writer-file-button input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}

.writer-file-name {
  min-width: 0;
  max-width: 180px;
  overflow: hidden;
  color: var(--muted-strong);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.writer-material-card > small.error {
  color: #b64141;
}

.writer-field small {
  margin-left: 6px;
  color: var(--muted);
  font-weight: 400;
}

.status-pill.neutral {
  opacity: .78;
}

.danger-soft {
  color: #b64141;
  border-color: color-mix(in srgb, #d84b4b 40%, transparent);
}

.writer-progress-note {
  display: flex;
  align-items: center;
  gap: 9px;
  margin: 0 0 10px;
  padding: 10px 12px;
  border-radius: 10px;
  background: color-mix(in oklch, var(--accent-tint) 72%, var(--panel-raised));
  color: var(--muted-strong);
  font-size: 13px;
}

.progress-spinner {
  width: 14px;
  height: 14px;
  border: 2px solid color-mix(in oklch, var(--accent) 25%, transparent);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: writer-spin .8s linear infinite;
}

.result-box.stale {
  opacity: .58;
}

.source-result-summary {
  margin-top: 10px;
}

.writer-actionbar {
  margin: 2px -4px -4px;
  padding: 14px 4px 4px;
  border-top: 1px solid var(--line-subtle);
}

.writer-web-toggle {
  gap: 6px;
}

.writer-web-toggle.active {
  border-color: color-mix(in oklch, var(--green) 28%, var(--line));
  color: var(--green-strong, #25795a);
  background: color-mix(in oklch, var(--green-soft) 58%, var(--panel-raised));
}

.writer-actionbar .btn.primary {
  min-width: 132px;
  gap: 7px;
  box-shadow: 0 10px 22px color-mix(in oklch, var(--accent) 20%, transparent);
}

.writer-page .result-box {
  min-height: 500px;
  padding: 22px;
  border-radius: 15px;
  background: color-mix(in oklch, var(--panel-raised) 94%, var(--surface-soft));
  box-shadow: inset 0 1px 0 color-mix(in oklch, white 45%, transparent);
}

.writer-result-empty {
  display: grid;
  justify-items: center;
  gap: 7px;
}

.writer-result-empty > span {
  display: grid;
  width: 48px;
  height: 48px;
  place-items: center;
  margin-bottom: 4px;
  border: 1px solid color-mix(in oklch, var(--accent) 22%, var(--line));
  border-radius: 15px;
  color: var(--accent-strong);
  background: color-mix(in oklch, var(--accent-tint) 64%, var(--panel-raised));
  font-size: 19px;
}

.writer-result-empty strong {
  color: var(--text-strong);
  font-size: 14px;
}

.writer-result-empty small {
  color: var(--muted);
  font-size: 11px;
}

.writer-history-header {
  min-height: 86px;
  padding: 18px 16px;
  background:
    radial-gradient(circle at 100% 0, color-mix(in oklch, var(--amber) 13%, transparent), transparent 44%),
    linear-gradient(180deg, color-mix(in oklch, var(--amber-soft) 32%, var(--panel-raised)), var(--panel-raised));
}

.writer-history-header > div:first-child {
  display: grid;
  gap: 3px;
}

.writer-history-header h2,
.writer-history-header p {
  margin: 0;
}

.writer-history-body {
  padding: 14px;
}

.writer-history-list {
  gap: 8px;
}

.writer-history-list .list-button {
  padding: 11px;
  border-radius: 12px;
  background: color-mix(in oklch, var(--panel-raised) 94%, var(--surface-soft));
}

.writer-history-empty {
  display: grid;
  min-height: 240px;
  place-content: center;
  justify-items: center;
  gap: 7px;
  padding: 18px;
  color: var(--muted);
  text-align: center;
}

.writer-history-empty > span {
  display: grid;
  width: 42px;
  height: 42px;
  place-items: center;
  margin-bottom: 3px;
  border: 1px dashed var(--line-strong);
  border-radius: 13px;
  font-size: 17px;
}

.writer-history-empty strong {
  color: var(--muted-strong);
  font-size: 12px;
}

.writer-history-empty small {
  max-width: 190px;
  font-size: 10px;
  line-height: 1.55;
}

@keyframes writer-spin { to { transform: rotate(360deg); } }

@media (max-width: 900px) {
  .writer-refbar {
    grid-template-columns: 1fr;
  }

  .writer-context-stage {
    grid-template-columns: 1fr;
  }

  .writer-context-actions {
    flex-wrap: wrap;
  }

  .writer-style-trigger {
    width: auto;
  }

  .writer-input-source-head { align-items: flex-start; }
  .writer-input-source-head .btn { flex: 0 0 auto; }

  .writer-framework-grid {
    grid-template-columns: 1fr;
  }

  .writer-framework.active {
    min-height: max-content;
  }
}

@media (max-width: 620px) {
  .writer-refbar,
  .writer-task,
  .writer-result {
    padding: 16px;
  }

  .writer-scene-switch {
    grid-template-columns: 1fr;
  }

  .writer-context-actions {
    align-items: stretch;
    flex-direction: column;
  }

  .writer-mode-chip,
  .writer-save-toggle,
  .writer-style-trigger {
    width: 100%;
    justify-content: center;
  }

  .writer-page .result-box {
    min-height: 360px;
  }
}
</style>
