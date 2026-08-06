<template>
  <section class="style-workbench-native">
    <div class="page project-workbench-page">
      <div v-if="error" class="error" role="alert">{{ error }}</div>

      <section class="project-workbench-shell">
        <div class="project-workbench-flow" aria-label="项目工作流">
          <div class="project-flow-steps">
            <div class="project-flow-step" :class="projectState">
              <span class="project-flow-icon"><FolderKanban :size="15" aria-hidden="true" /></span>
              <span class="project-flow-copy"><strong>项目</strong><small>{{ projectValue }}</small></span>
              <CheckCircle2 v-if="projectState === 'done'" class="project-flow-state" :size="15" aria-hidden="true" />
              <CircleDashed v-else class="project-flow-state" :size="15" aria-hidden="true" />
            </div>
            <div class="project-flow-step" :class="projectSources.length ? 'done' : 'pending'">
              <span class="project-flow-icon"><FileText :size="15" aria-hidden="true" /></span>
              <span class="project-flow-copy"><strong>案例素材</strong><small>{{ projectSources.length ? `${projectSources.length} 份` : '待添加' }}</small></span>
              <CheckCircle2 v-if="projectSources.length" class="project-flow-state" :size="15" aria-hidden="true" />
              <CircleDashed v-else class="project-flow-state" :size="15" aria-hidden="true" />
            </div>
            <div class="project-flow-step" :class="selectedAccounts.length ? 'done' : 'neutral'">
              <span class="project-flow-icon"><UsersRound :size="15" aria-hidden="true" /></span>
              <span class="project-flow-copy"><strong>参考账号</strong><small>{{ selectedAccounts.length ? `${selectedAccounts.length} 个` : '可选' }}</small></span>
              <CheckCircle2 v-if="selectedAccounts.length" class="project-flow-state" :size="15" aria-hidden="true" />
              <CircleDashed v-else class="project-flow-state" :size="15" aria-hidden="true" />
            </div>
            <div class="project-flow-step" :class="styleState">
              <span class="project-flow-icon"><PenLine :size="15" aria-hidden="true" /></span>
              <span class="project-flow-copy"><strong>风格卡</strong><small>{{ generatingStyle ? '生成中' : styleCount ? `${styleCount} 字` : '待生成' }}</small></span>
              <CheckCircle2 v-if="styleCount" class="project-flow-state" :size="15" aria-hidden="true" />
              <CircleDashed v-else class="project-flow-state" :size="15" aria-hidden="true" />
            </div>
          </div>
          <div class="project-flow-action">
            <button class="btn primary" type="button" :disabled="flowActionDisabled" @click="handlePrimaryFlowAction">
              <component v-if="flowActionIconPosition === 'before'" :is="flowActionIcon" :size="15" aria-hidden="true" />
              {{ flowActionLabel }}
              <component v-if="flowActionIconPosition === 'after'" :is="flowActionIcon" :size="15" aria-hidden="true" />
            </button>
          </div>
        </div>

        <main class="project-workbench-canvas">
          <div class="project-workbench-grid">
            <aside class="project-workbench-section project-context-panel">
              <button class="project-context-summary project-context-summary-button" type="button" @click="focusProjectSelection">
                <span class="project-context-icon" aria-hidden="true">
                  <FolderKanban :size="15" />
                </span>
                <span class="project-context-summary-copy">
                  <span class="project-context-title-row">
                    <strong>{{ projectTitle }}</strong>
                    <span class="project-save-state" :class="selectedProject && !isDirty ? 'done' : 'pending'">{{ projectSaveLabel }}</span>
                  </span>
                  <small>{{ projectForm.description || '填写项目说明' }}</small>
                </span>
                <ChevronDown :size="15" aria-hidden="true" />
              </button>

              <div class="project-context-readiness">
                <div><strong>{{ projectSources.length }}</strong><span>案例素材</span></div>
                <div><strong>{{ selectedAccounts.length }}</strong><span>参考账号</span></div>
              </div>
              <p class="project-context-note">{{ contextSummary }}</p>

              <div class="project-context-block">
                <div class="project-context-block-head">
                  <div>
                    <h3>素材池</h3>
                    <small>{{ projectSources.length }} 份案例素材</small>
                  </div>
                  <div v-if="projectSources.length" class="project-context-actions">
                    <button class="btn compact" type="button" @click="focusSourceSelection">
                      <Plus :size="14" aria-hidden="true" />
                      加入
                    </button>
                    <button class="btn compact" type="button" @click="focusLinkInput">转写</button>
                    <button class="btn compact" type="button">管理</button>
                  </div>
                </div>
                <div v-if="projectSources.length" class="project-workbench-source-list source-pool-scroll">
                  <button
                    v-for="source in projectSources"
                    :key="source.id"
                    type="button"
                    class="project-workbench-source compact"
                    @click="previewSource(source)">
                    <span class="project-workbench-source-icon"><FileText :size="15" aria-hidden="true" /></span>
                    <span>
                      <strong>{{ source.title || '未命名素材' }}</strong>
                      <small>{{ platformLabel(source.platform) }} · {{ source.wordCount || source.textLength || 0 }} 字</small>
                    </span>
                    <span class="project-workbench-source-action">查看</span>
                  </button>
                </div>
                <div v-else class="project-empty-actions">
                  <button class="project-workbench-empty action" type="button" @click="focusSourceSelection">选已有素材</button>
                  <button class="project-workbench-empty action" type="button" @click="focusLinkInput">转写链接</button>
                </div>
              </div>

              <div class="project-context-block project-account-supplement">
                <div class="project-context-block-head">
                  <div>
                    <h3>参考账号</h3>
                    <small>{{ selectedAccounts.length ? `${selectedAccounts.length} 个已选` : '可选补充长期口吻' }}</small>
                  </div>
                  <button class="btn compact" type="button" @click="focusAccountSelection">
                    <UsersRound :size="14" aria-hidden="true" />
                    账号
                  </button>
                </div>
                <div v-if="selectedAccounts.length" class="project-account-chip-list" aria-label="已选账号">
                  <button
                    v-for="account in selectedAccounts.slice(0, 4)"
                    :key="account.id"
                    class="project-account-chip"
                    type="button"
                    title="参考账号">
                    <strong>{{ account.name }}</strong>
                    <span>{{ platformLabel(account.platform) }} · {{ account.transcriptCount || 0 }}</span>
                  </button>
                  <button v-if="selectedAccounts.length > 4" class="project-account-chip muted" type="button">+{{ selectedAccounts.length - 4 }}</button>
                </div>
                <p v-else class="microcopy">{{ emptyAccountHint }}</p>
              </div>
            </aside>

            <section class="project-workbench-section style-editor-panel">
              <div class="project-style-head">
                <div class="project-style-heading">
                  <span class="project-style-kicker">
                    <FileText :size="14" aria-hidden="true" />
                    项目资产
                  </span>
                  <h2>风格卡</h2>
                  <p class="pane-subtitle">{{ styleStatus }}</p>
                </div>
                <div class="project-style-actions">
                  <span class="status-pill" :class="selectedProject && !isDirty ? 'done' : 'pending'">{{ projectSaveLabel }}</span>
                  <button class="btn" type="button" :disabled="generatingStyle || !selectedProject" @click="generateStyle">
                    <Sparkles :size="16" aria-hidden="true" />
                    {{ generatingStyle ? '生成中' : (styleCount ? '重生成' : '生成') }}
                  </button>
                  <button v-if="canShowSave" class="btn" type="button" :disabled="!canSaveWorkspace || savingStyle" @click="saveStyle">
                    <Save :size="16" aria-hidden="true" />
                    {{ savingStyle ? '保存中' : '保存' }}
                  </button>
                  <button class="btn primary" type="button" :class="{ disabled: !canWrite }" :disabled="!canWrite" @click="goWriter">
                    写作
                    <ArrowRight :size="16" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div class="project-style-meta">
                <div><span>字数</span><strong>{{ styleCount || '0' }}</strong></div>
                <div><span>来源</span><strong>{{ selectedProject ? '当前项目' : '未绑定项目' }}</strong></div>
                <div><span>状态</span><strong>{{ generatingStyle ? '生成中' : isDirty ? '有修改' : '已同步' }}</strong></div>
              </div>

              <div class="project-style-document">
                <textarea class="project-workbench-style" v-model="styleDraft" :placeholder="emptyStylePlaceholder"></textarea>
              </div>
            </section>
          </div>
        </main>
      </section>

      <Teleport to="body">
      <div v-if="projectPickerOpen" class="modal-backdrop style-project-modal-backdrop" @click.self="projectPickerOpen = false">
        <section class="modal-panel project-picker-modal style-project-modal" role="dialog" aria-modal="true" aria-labelledby="project-picker-title">
          <div class="modal-header">
            <div>
              <span class="eyebrow">项目记录</span>
              <h2 id="project-picker-title">选择项目</h2>
              <p class="pane-subtitle">已同步 {{ projects.length }} 个旧项目</p>
            </div>
            <div class="project-context-actions">
              <button class="btn primary" type="button" @click="beginNewProject">新建项目</button>
              <button class="btn icon-btn icon-only" type="button" aria-label="关闭" @click="projectPickerOpen = false">×</button>
            </div>
          </div>
          <div class="project-picker-body">
            <div v-if="creatingProject" class="project-context-block">
              <label>项目名称<input v-model="projectForm.name" class="input" placeholder="例如：天机妹-感人" /></label>
              <div class="project-creator-preview">
                <span>创建人</span>
                <strong>{{ projectForm.createdBy || '未识别当前用户' }}</strong>
              </div>
              <label>项目用途<textarea v-model="projectForm.description" class="input" rows="3" placeholder="说明这个项目用来做什么，例如：沉淀感人向选题与写作风格"></textarea></label>
              <div class="project-context-actions">
                <button class="btn primary" type="button" :disabled="savingProject || !projectForm.name.trim()" @click="saveProject">{{ savingProject ? '保存中' : '创建项目' }}</button>
                <button class="btn" type="button" @click="creatingProject = false">取消</button>
              </div>
            </div>
            <label class="project-picker-search">
              <Search :size="15" aria-hidden="true" />
              <input v-model="projectQuery" type="search" placeholder="搜索项目名、创建人或用途" />
            </label>
            <div class="project-picker-list project-picker-project-list">
              <button
                v-for="project in filteredProjects"
                :key="project.id"
                class="project-picker-row project-picker-card"
                :class="{ active: selectedProject?.id === project.id }"
                type="button"
                @click="selectProject(project)">
                <span class="project-picker-card-head">
                  <strong>{{ project.name }}</strong>
                  <em v-if="selectedProject?.id === project.id">当前项目</em>
                </span>
                <span class="project-picker-field project-picker-creator">
                  <small>创建人</small>
                  <b>{{ project.createdBy || '未记录' }}</b>
                </span>
                <span class="project-picker-field project-picker-purpose">
                  <small>用途</small>
                  <b>{{ project.description || '未填写用途' }}</b>
                </span>
              </button>
            </div>
            <div v-if="!filteredProjects.length" class="project-picker-empty">没有找到匹配的项目</div>
          </div>
        </section>
      </div>

      <div v-if="sourcePickerOpen" class="modal-backdrop style-project-modal-backdrop" @click.self="sourcePickerOpen = false">
        <section class="modal-panel project-picker-modal style-project-modal style-project-asset-modal" role="dialog" aria-modal="true" aria-labelledby="source-picker-title">
          <div class="modal-header">
            <div><span class="eyebrow">方向素材</span><h2 id="source-picker-title">选已有素材</h2><p class="pane-subtitle">素材可多选，也可以从 BF 文档导入。</p></div>
            <button class="btn icon-btn icon-only" type="button" aria-label="关闭" @click="sourcePickerOpen = false">×</button>
          </div>
          <input v-model="sourceQuery" class="input" placeholder="搜索素材标题、平台或内容" />
          <div class="project-context-actions">
            <button class="btn" :class="{ primary: sourceTab === 'library' }" type="button" @click="sourceTab = 'library'">素材库 {{ sources.length }}</button>
            <button class="btn" :class="{ primary: sourceTab === 'wenan' }" type="button" @click="openVectorTab('wenan')">{{ vectorTabText('wenan', '文案库') }}</button>
            <button class="btn" :class="{ primary: sourceTab === 'bf' }" type="button" @click="openVectorTab('bf')">{{ vectorTabText('bf', 'BF 库') }}</button>
            <button class="btn" :class="{ primary: sourceTab === 'cases' }" type="button" @click="openVectorTab('cases')">{{ vectorTabText('cases', '案例库') }}</button>
            <button class="btn" :class="{ primary: sourceTab === 'knowledge' }" type="button" @click="openVectorTab('knowledge')">{{ vectorTabText('knowledge', '部门知识库') }}</button>
            <button class="btn" :class="{ primary: sourceTab === 'projects' }" type="button" @click="openVectorTab('projects')">{{ vectorTabText('projects', '项目沉淀') }}</button>
          </div>
          <div class="project-picker-list">
            <button v-for="source in filteredSourceOptions" :key="source.id" class="project-picker-row" :class="{ active: sourceTab === 'library' ? projectForm.sourceMaterialIds.includes(source.id) : selectedVectorIds.includes(source.id) }" type="button" @click="toggleSource(source.id)">
              <strong>{{ source.title || source.hook || source.content_direction || source.case_tags || '未命名素材' }}</strong>
              <span>{{ sourceTab === 'library' ? `${platformLabel(source.platform)} · ${source.wordCount || source.textLength || source.transcript?.length || 0} 字` : `${sourceTabLabel} · ${source.account || '通用'} · ${source.text_length || source.text?.length || 0} 字` }}</span>
            </button>
          </div>
          <div class="project-context-actions">
            <button v-if="sourceTab !== 'library'" class="btn primary" type="button" :disabled="!selectedVectorIds.length || importingVector" @click="importSelectedVectors">{{ importingVector ? '导入中' : `导入所选${sourceTabLabel}（${selectedVectorIds.length}）` }}</button>
            <button v-else class="btn primary" type="button" @click="sourcePickerOpen = false">完成选择</button>
          </div>
        </section>
      </div>

      <div v-if="linkInputOpen" class="modal-backdrop style-project-modal-backdrop" @click.self="linkInputOpen = false">
        <section class="modal-panel project-picker-modal style-project-modal style-project-form-modal" role="dialog" aria-modal="true" aria-labelledby="link-input-title">
          <div class="modal-header"><div><span class="eyebrow">链接素材</span><h2 id="link-input-title">批量转写链接</h2><p class="pane-subtitle">提交后可继续粘贴，后台同时处理最多 3 条。</p></div><button class="btn icon-btn icon-only" type="button" aria-label="关闭" @click="linkInputOpen = false">×</button></div>
          <label>视频链接（可批量）<textarea ref="linkInputRef" v-model="sourceForm.url" class="input transcription-url-input" rows="5" placeholder="每行粘贴一条链接，也可以直接粘贴包含多个链接的分享文案"></textarea></label>
          <label>标题备注（单条时可选）<input v-model="sourceForm.titleHint" class="input" placeholder="批量提交时会按各链接自动识别" /></label>
          <div class="project-context-actions transcription-submit-row">
            <span v-if="transcriptionTasks.length" class="transcription-summary">{{ activeTranscriptionCount }} 条处理中 · {{ completedTranscriptionCount }} 条完成</span>
            <button class="btn primary" type="button" :disabled="!pendingTranscriptionEntries.length" @click="transcribeSource">{{ pendingTranscriptionEntries.length > 1 ? `批量加入队列（${pendingTranscriptionEntries.length}）` : '加入转写队列' }}</button>
          </div>
          <div v-if="transcriptionTasks.length" class="transcription-task-list" aria-live="polite">
            <article v-for="task in transcriptionTasks" :key="task.id" class="transcription-task" :class="`is-${task.status}`">
              <span class="transcription-status-dot" aria-hidden="true"></span>
              <div class="transcription-task-copy">
                <strong>{{ task.titleHint || task.url }}</strong>
                <span>{{ transcriptionTaskLabel(task) }}</span>
              </div>
              <button v-if="task.status === 'failed'" class="btn transcription-task-action" type="button" @click="retryTranscription(task)">重试</button>
              <button v-if="task.status === 'completed' || task.status === 'failed'" class="btn icon-btn icon-only transcription-task-action" type="button" aria-label="移除任务" @click="removeTranscriptionTask(task.id)">×</button>
            </article>
          </div>
        </section>
      </div>

      <div v-if="accountPickerOpen" class="modal-backdrop style-project-modal-backdrop" @click.self="accountPickerOpen = false">
        <section class="modal-panel project-picker-modal style-project-modal style-project-asset-modal" role="dialog" aria-modal="true" aria-labelledby="account-picker-title">
          <div class="modal-header"><div><span class="eyebrow">表达底色</span><h2 id="account-picker-title">选择参考账号</h2><p class="pane-subtitle">可混搭多个已有账号风格卡。</p></div><button class="btn icon-btn icon-only" type="button" aria-label="关闭" @click="accountPickerOpen = false">×</button></div>
          <input v-model="accountQuery" class="input" placeholder="搜索账号" />
          <div class="project-picker-list">
            <button v-for="account in filteredAccounts" :key="account.id" class="project-picker-row" :class="{ active: projectForm.sourceAccountIds.includes(account.id) }" type="button" @click="toggleAccount(account.id)"><strong>{{ account.name }}</strong><span>{{ platformLabel(account.platform) }} · {{ account.transcriptCount || 0 }} 份转写</span></button>
          </div>
          <div class="project-context-actions"><button class="btn primary" type="button" @click="accountPickerOpen = false">完成选择</button></div>
        </section>
      </div>

      <div v-if="previewedSource" class="modal-backdrop style-project-modal-backdrop" @click.self="previewedSource = null">
        <section class="modal-panel project-picker-modal style-project-modal style-project-preview-modal" role="dialog" aria-modal="true" aria-labelledby="source-preview-title">
          <div class="modal-header source-preview-header">
            <div class="source-preview-heading">
              <span class="eyebrow"><FileText :size="13" aria-hidden="true" /> 素材全文</span>
              <h2 id="source-preview-title">{{ previewedSource.title || '未命名素材' }}</h2>
              <div class="source-preview-meta">
                <span>{{ platformLabel(previewedSource.platform) }}</span>
                <span>{{ previewText.length }} 字</span>
                <span v-if="previewedSource.source">{{ previewedSource.source === 'manual' ? '手动素材' : previewedSource.source }}</span>
              </div>
            </div>
            <div class="source-preview-actions">
              <a v-if="previewSourceUrl" class="btn" :href="previewSourceUrl" target="_blank" rel="noopener noreferrer">
                <ExternalLink :size="14" aria-hidden="true" /> 原文
              </a>
              <button class="btn" type="button" :disabled="!previewText" @click="copyPreviewText">
                <Check v-if="previewCopied" :size="14" aria-hidden="true" />
                <Copy v-else :size="14" aria-hidden="true" />
                {{ previewCopied ? '已复制' : '复制全文' }}
              </button>
              <button class="btn icon-btn icon-only" type="button" aria-label="关闭" @click="previewedSource = null">×</button>
            </div>
          </div>
          <div class="source-preview-stage">
            <article class="source-preview-paper" aria-label="素材正文">
              <div class="source-preview-paper-head">
                <span></span><span></span><span></span>
                <strong>正文内容</strong>
              </div>
              <div class="source-preview-content">{{ previewText || '暂无正文' }}</div>
            </article>
          </div>
        </section>
      </div>
      </Teleport>
    </div>
  </section>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { ArrowRight, Check, CheckCircle2, ChevronDown, CircleDashed, Copy, ExternalLink, FileText, FolderKanban, PenLine, Plus, RefreshCw, Save, Search, Sparkles, UsersRound } from 'lucide-vue-next'
import { getCurrentAuthUser } from '../api/client'
import {
  generateProjectStyle,
  importVectorCopySources,
  loadCopySources,
  loadProjectDetail,
  loadStyleLibraryOverview,
  saveProjectStyle,
  saveStyleProject,
  transcribeCopySource
} from '../api/styleWorkbench'
import { listVectorItems } from '../api/vector'

const loading = ref(false)
const savingProject = ref(false)
const generatingStyle = ref(false)
const savingStyle = ref(false)
const error = ref('')
const library = ref(null)
const copySourceState = ref({ sources: [] })
const selectedProject = ref(null)
const projectDetail = ref(null)
const projectPickerOpen = ref(false)
const sourcePickerOpen = ref(false)
const linkInputOpen = ref(false)
const linkInputRef = ref(null)
const accountPickerOpen = ref(false)
const creatingProject = ref(false)
const importingVector = ref(false)
const sourceTab = ref('library')
const sourceQuery = ref('')
const accountQuery = ref('')
const projectQuery = ref('')
const vectorItems = reactive({ wenan: [], bf: [], cases: [], knowledge: [], projects: [] })
const vectorLoaded = reactive({ wenan: false, bf: false, cases: false, knowledge: false, projects: false })
const selectedVectorIds = ref([])
const previewedSource = ref(null)
const previewCopied = ref(false)
const styleDraft = ref('')
const projectForm = reactive({
  projectId: '',
  name: '',
  description: '',
  createdBy: '',
  sourceAccountIds: [],
  sourceMaterialIds: []
})
const sourceForm = reactive({
  url: '',
  titleHint: ''
})
const transcriptionTasks = ref([])
const transcriptionAttachLocks = new Map()
const TRANSCRIPTION_CONCURRENCY = 3

const projects = computed(() => library.value?.projects || [])
const filteredProjects = computed(() => {
  const keyword = projectQuery.value.trim().toLowerCase()
  if (!keyword) return projects.value
  return projects.value.filter((project) =>
    `${project.name || ''} ${project.createdBy || ''} ${project.description || ''}`.toLowerCase().includes(keyword)
  )
})
const accounts = computed(() => library.value?.accounts || [])
const sources = computed(() => copySourceState.value?.sources || library.value?.copySources || [])
const pendingTranscriptionEntries = computed(() => parseTranscriptionEntries(sourceForm.url))
const activeTranscriptionCount = computed(() => transcriptionTasks.value.filter((task) => task.status === 'queued' || task.status === 'running').length)
const completedTranscriptionCount = computed(() => transcriptionTasks.value.filter((task) => task.status === 'completed').length)
const filteredSourceOptions = computed(() => {
  const rows = sourceTab.value === 'library' ? sources.value : vectorItems[sourceTab.value] || []
  const keyword = sourceQuery.value.trim().toLowerCase()
  if (!keyword) return rows
  return rows.filter((item) => JSON.stringify(item).toLowerCase().includes(keyword))
})
const sourceTabLabel = computed(() => ({ wenan: '文案', bf: 'BF', cases: '案例', knowledge: '部门知识', projects: '项目沉淀' }[sourceTab.value] || '素材'))
const filteredAccounts = computed(() => {
  const keyword = accountQuery.value.trim().toLowerCase()
  if (!keyword) return accounts.value
  return accounts.value.filter((account) => `${account.name} ${account.platform}`.toLowerCase().includes(keyword))
})
const styleCount = computed(() => styleDraft.value.trim().length)
const previewText = computed(() => String(previewedSource.value?.transcript || previewedSource.value?.content || '').trim())
const previewSourceUrl = computed(() => {
  const value = String(previewedSource.value?.resolvedUrl || previewedSource.value?.url || '').trim()
  return /^https?:\/\//i.test(value) ? value : ''
})
const projectSources = computed(() => {
  const selectedIds = new Set(projectForm.sourceMaterialIds || [])
  const detailSources = projectDetail.value?.sourceMaterials || projectDetail.value?.project?.sourceMaterials || []
  const poolSources = sources.value.filter((source) => selectedIds.has(source.id))
  const merged = [...detailSources, ...poolSources]
  const seen = new Set()
  return merged.filter((source) => {
    if (!source?.id || seen.has(source.id)) return false
    seen.add(source.id)
    return true
  })
})
const selectedAccounts = computed(() => {
  const selectedIds = new Set(projectForm.sourceAccountIds || [])
  const detailAccounts = projectDetail.value?.sourceAccounts || projectDetail.value?.project?.sourceAccounts || []
  const poolAccounts = accounts.value.filter((account) => selectedIds.has(account.id))
  const merged = [...detailAccounts, ...poolAccounts]
  const seen = new Set()
  return merged.filter((account) => {
    if (!account?.id || seen.has(account.id)) return false
    seen.add(account.id)
    return true
  })
})
const projectTitle = computed(() => projectForm.name.trim() || selectedProject.value?.name || '未命名项目')
const isDirty = computed(() => {
  if (!selectedProject.value) return Boolean(projectForm.name.trim() || projectForm.description.trim() || styleDraft.value.trim())
  const savedStyle = projectDetail.value?.style || ''
  return projectForm.name !== selectedProject.value.name ||
    projectForm.description !== (selectedProject.value.description || '') ||
    !sameIds(projectForm.sourceAccountIds, selectedProject.value.sourceAccountIds || []) ||
    !sameIds(projectForm.sourceMaterialIds, selectedProject.value.sourceMaterialIds || []) ||
    styleDraft.value !== savedStyle
})
const projectState = computed(() => selectedProject.value ? (isDirty.value ? 'pending' : 'done') : projectForm.name.trim() ? 'pending' : 'neutral')
const projectValue = computed(() => selectedProject.value ? (isDirty.value ? '未保存' : '已保存') : projectForm.name.trim() ? '待保存' : '未命名')
const projectSaveLabel = computed(() => selectedProject.value ? (isDirty.value ? '未保存' : '已保存') : '待保存')
const styleState = computed(() => generatingStyle.value ? 'active' : styleCount.value ? 'done' : 'pending')
const styleStatus = computed(() => {
  if (generatingStyle.value) return '正在生成项目风格卡'
  if (styleCount.value) return '可继续编辑，也可以直接进入写作'
  return '等待素材生成'
})
const contextSummary = computed(() => projectSources.value.length
  ? `${projectSources.value.length} 份案例素材将参与风格提炼`
  : '从素材池检索已有案例，或粘贴链接转写后加入。')
const emptyAccountHint = computed(() => accounts.value.length ? '未选择时，仅用素材池生成风格卡。' : '暂无账号，可只用素材池生成。')
const canSaveWorkspace = computed(() => Boolean(selectedProject.value && isDirty.value && !savingStyle.value))
const canShowSave = computed(() => Boolean(selectedProject.value))
const canWrite = computed(() => Boolean(styleCount.value))
const flowActionLabel = computed(() => {
  if (!projectForm.name.trim() && !selectedProject.value) return '选择项目'
  if (generatingStyle.value) return '生成中'
  if (isDirty.value && selectedProject.value) return '保存修改'
  if (styleCount.value) return '进入写作'
  if (!projectSources.value.length && !selectedAccounts.value.length) return '添加素材'
  return '生成风格'
})
const flowActionDisabled = computed(() => generatingStyle.value || savingProject.value || savingStyle.value)
const flowActionIcon = computed(() => {
  if (generatingStyle.value || flowActionLabel.value === '生成风格') return Sparkles
  return ArrowRight
})
const flowActionIconPosition = computed(() => flowActionIcon.value === Sparkles ? 'before' : 'after')
const emptyStylePlaceholder = `# 项目风格卡

## 一、项目定位

## 二、内容口吻

## 三、结构节奏

## 四、禁用表达`

onMounted(loadAll)

async function loadAll() {
  loading.value = true
  error.value = ''
  try {
    const [nextLibrary, nextSources] = await Promise.all([loadStyleLibraryOverview(true), loadCopySources()])
    library.value = nextLibrary
    copySourceState.value = nextSources
    if (!selectedProject.value && projects.value.length) await selectProject(projects.value[0])
  } catch (err) {
    error.value = err.message || '项目数据读取失败'
  } finally {
    loading.value = false
  }
}

async function selectProject(project) {
  projectPickerOpen.value = false
  selectedProject.value = project
  projectForm.projectId = project.id
  projectForm.name = project.name
  projectForm.description = project.description || ''
  projectForm.createdBy = project.createdBy || ''
  projectForm.sourceAccountIds = project.sourceAccountIds || project.sourceAccounts?.map((item) => item.id) || []
  projectForm.sourceMaterialIds = project.sourceMaterialIds || project.sourceMaterials?.map((item) => item.id) || []
  try {
    projectDetail.value = await loadProjectDetail(project.id, true)
    const detailProject = projectDetail.value?.project || projectDetail.value
    if (Array.isArray(detailProject?.sourceAccountIds)) projectForm.sourceAccountIds = detailProject.sourceAccountIds
    if (Array.isArray(detailProject?.sourceMaterialIds)) projectForm.sourceMaterialIds = detailProject.sourceMaterialIds
    styleDraft.value = projectDetail.value?.style || ''
  } catch (err) {
    error.value = err.message || '项目详情读取失败'
  }
}

async function saveProject() {
  if (!projectForm.name.trim()) {
    error.value = '请输入项目名'
    return
  }
  savingProject.value = true
  error.value = ''
  try {
    const saved = await saveStyleProject({ ...projectForm })
    await loadAll()
    const next = projects.value.find((item) => item.id === saved.id) || saved
    await selectProject(next)
    creatingProject.value = false
    projectPickerOpen.value = false
  } catch (err) {
    error.value = err.message || '项目保存失败'
  } finally {
    savingProject.value = false
  }
}

function transcribeSource() {
  const entries = pendingTranscriptionEntries.value
  if (!entries.length) {
    error.value = '请粘贴素材链接'
    return
  }
  const activeUrls = new Set(transcriptionTasks.value.filter((task) => task.status === 'queued' || task.status === 'running').map((task) => task.url))
  const nextEntries = entries.filter((url) => !activeUrls.has(url))
  if (!nextEntries.length) {
    error.value = '这些链接已经在转写队列里了'
    return
  }
  error.value = ''
  const batchId = Date.now()
  const tasks = nextEntries.map((url, index) => ({
      id: `transcription-${batchId}-${index}-${Math.random().toString(36).slice(2, 8)}`,
      url,
      titleHint: nextEntries.length === 1 ? sourceForm.titleHint.trim() : '',
      projectId: selectedProject.value?.id || projectForm.projectId || '',
      projectName: projectForm.name.trim() || '当前项目',
      status: 'queued',
      error: '',
      sourceId: ''
    }))
  transcriptionTasks.value.unshift(...tasks)
  sourceForm.url = ''
  sourceForm.titleHint = ''
  nextTick(() => linkInputRef.value?.focus())
  pumpTranscriptionQueue()
}

function parseTranscriptionEntries(input) {
  const text = String(input || '').trim()
  if (!text) return []
  const urls = text.match(/https?:\/\/[^\s，,；;]+/gi) || []
  const entries = urls.length > 0 ? urls : text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  return Array.from(new Set(entries.map((entry) => entry.replace(/[。！？、）)\]】]+$/g, ''))))
}

function pumpTranscriptionQueue() {
  let available = TRANSCRIPTION_CONCURRENCY - transcriptionTasks.value.filter((task) => task.status === 'running').length
  if (available <= 0) return
  for (const task of transcriptionTasks.value.filter((item) => item.status === 'queued')) {
    if (available <= 0) break
    available -= 1
    runTranscriptionTask(task)
  }
}

async function runTranscriptionTask(task) {
  task.status = 'running'
  task.error = ''
  try {
    const result = await transcribeCopySource({ url: task.url, titleHint: task.titleHint, analyzeVideo: true })
    task.sourceId = result.source.id
    await attachTranscribedSource(task, result.source.id)
    copySourceState.value = await loadCopySources()
    task.status = 'completed'
  } catch (err) {
    task.status = 'failed'
    task.error = err.message || '素材转写失败'
  } finally {
    pumpTranscriptionQueue()
  }
}

async function attachTranscribedSource(task, sourceId) {
  if (!task.projectId) {
    if (!selectedProject.value && projectForm.name.trim() === task.projectName) {
      projectForm.sourceMaterialIds = Array.from(new Set([...projectForm.sourceMaterialIds, sourceId]))
    }
    return
  }

  const previous = transcriptionAttachLocks.get(task.projectId) || Promise.resolve()
  const operation = previous.catch(() => {}).then(async () => {
    const detail = await loadProjectDetail(task.projectId, false)
    const project = detail?.project || detail
    const sourceMaterialIds = Array.from(new Set([...(project.sourceMaterialIds || []), sourceId]))
    await saveStyleProject({
      projectId: task.projectId,
      name: project.name || task.projectName,
      description: project.description || '',
      createdBy: project.createdBy || '',
      sourceAccountIds: project.sourceAccountIds || [],
      sourceMaterialIds
    })
    if (selectedProject.value?.id === task.projectId) {
      projectForm.sourceMaterialIds = Array.from(new Set([...projectForm.sourceMaterialIds, sourceId]))
    }
    library.value = await loadStyleLibraryOverview(true)
  })
  transcriptionAttachLocks.set(task.projectId, operation)
  try {
    await operation
  } finally {
    if (transcriptionAttachLocks.get(task.projectId) === operation) transcriptionAttachLocks.delete(task.projectId)
  }
}

function retryTranscription(task) {
  task.status = 'queued'
  task.error = ''
  pumpTranscriptionQueue()
}

function removeTranscriptionTask(taskId) {
  transcriptionTasks.value = transcriptionTasks.value.filter((task) => task.id !== taskId)
}

function transcriptionTaskLabel(task) {
  if (task.status === 'queued') return `等待转写 · 将加入 ${task.projectName}`
  if (task.status === 'running') return `正在转写 · 将加入 ${task.projectName}`
  if (task.status === 'completed') return `已转写并加入 ${task.projectName}`
  return task.error || '转写失败'
}

async function generateStyle() {
  if (!projectForm.name.trim()) {
    error.value = '请先填写项目名称'
    return
  }
  generatingStyle.value = true
  error.value = ''
  try {
    const saved = await saveStyleProject({ ...projectForm })
    selectedProject.value = saved
    projectForm.projectId = saved.id
    const result = await generateProjectStyle(saved.id)
    styleDraft.value = result.style || ''
    await loadAll()
    const next = projects.value.find((item) => item.id === saved.id) || saved
    await selectProject(next)
  } catch (err) {
    error.value = err.message || '项目风格生成失败'
  } finally {
    generatingStyle.value = false
  }
}

async function saveStyle() {
  if (!selectedProject.value) return
  savingStyle.value = true
  error.value = ''
  try {
    await saveProjectStyle({ projectId: selectedProject.value.id, content: styleDraft.value })
    await selectProject(selectedProject.value)
  } catch (err) {
    error.value = err.message || '项目风格保存失败'
  } finally {
    savingStyle.value = false
  }
}

function handlePrimaryFlowAction() {
  if (!projectForm.name.trim() && !selectedProject.value) {
    focusProjectSelection()
    return
  }
  if (isDirty.value && selectedProject.value) {
    saveProject()
    return
  }
  if (styleCount.value) {
    goWriter()
    return
  }
  if (!projectSources.value.length && !selectedAccounts.value.length) {
    focusSourceSelection()
    return
  }
  generateStyle()
}

function focusProjectSelection() {
  projectPickerOpen.value = true
}

function beginNewProject() {
  selectedProject.value = null
  projectDetail.value = null
  projectForm.projectId = ''
  projectForm.name = ''
  projectForm.description = ''
  projectForm.createdBy = currentUserName()
  projectForm.sourceAccountIds = []
  projectForm.sourceMaterialIds = []
  styleDraft.value = ''
  creatingProject.value = true
}

function currentUserName() {
  const user = getCurrentAuthUser() || {}
  return String(user.real_name || user.display_name || user.username || '').trim()
}

function focusSourceSelection() {
  sourceTab.value = 'library'
  sourcePickerOpen.value = true
}

function focusLinkInput() {
  linkInputOpen.value = true
}

function focusAccountSelection() {
  accountPickerOpen.value = true
}

function previewSource(source) {
  previewedSource.value = source
  previewCopied.value = false
}

async function copyPreviewText() {
  if (!previewText.value) return
  await navigator.clipboard.writeText(previewText.value)
  previewCopied.value = true
  window.setTimeout(() => { previewCopied.value = false }, 1600)
}

function toggleSource(sourceId) {
  if (sourceTab.value !== 'library') {
    selectedVectorIds.value = toggleId(selectedVectorIds.value, sourceId)
    return
  }
  projectForm.sourceMaterialIds = toggleId(projectForm.sourceMaterialIds, sourceId)
}

function toggleAccount(accountId) {
  projectForm.sourceAccountIds = toggleId(projectForm.sourceAccountIds, accountId)
}

async function openVectorTab(collection) {
  sourceTab.value = collection
  selectedVectorIds.value = []
  if (vectorLoaded[collection]) return
  try {
    const result = await listVectorItems(collection, { limit: 300, offset: 0 })
    vectorItems[collection] = result.items || []
    vectorLoaded[collection] = true
  } catch (err) {
    error.value = err.message || '向量素材读取失败'
  }
}

function vectorTabText(collection, label) {
  return vectorLoaded[collection] ? `${label} ${vectorItems[collection].length}` : label
}

async function importSelectedVectors() {
  if (!selectedVectorIds.value.length || sourceTab.value === 'library') return
  importingVector.value = true
  error.value = ''
  try {
    const result = await importVectorCopySources(sourceTab.value, selectedVectorIds.value)
    const imported = result.sources || result.items || []
    projectForm.sourceMaterialIds = Array.from(new Set([
      ...projectForm.sourceMaterialIds,
      ...imported.map((item) => item.id).filter(Boolean)
    ]))
    copySourceState.value = await loadCopySources()
    selectedVectorIds.value = []
    sourceTab.value = 'library'
  } catch (err) {
    error.value = err.message || '向量素材导入失败'
  } finally {
    importingVector.value = false
  }
}

function toggleId(ids, id) {
  return ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]
}

function sameIds(left, right) {
  return [...left].sort().join('|') === [...right].sort().join('|')
}

function goWriter() {
  window.dispatchEvent(new CustomEvent('usagi:navigate', { detail: { module: 'styleWriter' } }))
}

function platformLabel(platform) {
  if (platform === 'bilibili') return 'B站'
  if (platform === 'douyin') return '抖音'
  return '链接'
}
</script>

<style>
.style-project-modal-backdrop {
  position: fixed;
  z-index: 10100;
  inset: 0;
  display: grid;
  place-items: center;
  box-sizing: border-box;
  width: 100vw;
  height: 100dvh;
  padding: clamp(14px, 3vw, 32px);
  overflow: hidden;
  background: rgba(20, 27, 39, 0.52);
  backdrop-filter: blur(5px);
}

.style-project-modal {
  display: flex;
  flex-direction: column;
  width: min(760px, 100%);
  max-width: none;
  max-height: calc(100dvh - clamp(28px, 6vw, 64px));
  margin: 0;
  padding: 0;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--primary) 14%, var(--border));
  border-radius: 18px;
  color: var(--text, #1d1d1f);
  background: #17142a;
  box-shadow: 0 26px 80px rgba(14, 22, 35, 0.26);
}

:root[data-ui-style="apple"] .style-project-modal,
:root[data-ui-style="silver"] .style-project-modal {
  background: #f8fafc;
}

:root[data-ui-style="usagi"] .style-project-modal {
  background: #fffaf0;
}

.style-project-modal > .modal-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
  flex: 0 0 auto;
  min-height: 82px;
  padding: 18px 22px 15px;
  border-bottom: 1px solid var(--border);
  background: linear-gradient(135deg, color-mix(in srgb, var(--primary) 8%, var(--bg-card)), var(--bg-card) 68%);
}

.style-project-modal > .modal-header > div:first-child {
  min-width: 0;
}

.style-project-modal > .modal-header h2 {
  margin: 2px 0 0;
  font-size: 21px;
  line-height: 1.2;
}

.style-project-modal > .modal-header .pane-subtitle {
  margin: 5px 0 0;
}

.style-project-modal > .modal-header .icon-only {
  flex: 0 0 auto;
  width: 34px;
  height: 34px;
  min-height: 34px;
  border-radius: 10px;
}

.style-project-modal .input {
  box-sizing: border-box;
  min-height: 40px;
  padding: 9px 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  outline: none;
  background: var(--surface);
  color: var(--text);
  font: inherit;
}

.style-project-modal textarea.input {
  min-height: 82px;
  resize: vertical;
}

.style-project-modal .input:focus {
  border-color: color-mix(in srgb, var(--primary) 58%, var(--border));
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary) 12%, transparent);
}

.style-project-modal .project-context-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.style-project-modal .btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 13px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.style-project-modal .btn:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--primary) 42%, var(--border));
}

.style-project-modal .btn.primary {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
}

.style-project-modal .btn:disabled {
  cursor: not-allowed;
  opacity: 0.48;
}

.style-project-modal > .input,
.style-project-modal > label,
.style-project-modal > .project-context-actions {
  flex: 0 0 auto;
  margin-right: 20px;
  margin-left: 20px;
}

.style-project-modal > .input {
  width: calc(100% - 40px);
  margin-top: 16px;
}

.style-project-modal > label {
  display: grid;
  gap: 7px;
  margin-top: 16px;
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 700;
}

.style-project-modal > label .input {
  width: 100%;
  margin: 0;
}

.style-project-modal > .project-context-actions {
  gap: 8px;
  margin-top: 12px;
  margin-bottom: 14px;
}

.style-project-modal > .project-picker-body,
.style-project-modal > .project-picker-list {
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}

.style-project-modal > .project-picker-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: 14px;
  padding: 14px 18px 18px;
}

.style-project-modal .project-picker-project-list {
  display: grid;
  width: 100%;
  max-height: min(620px, calc(100dvh - 190px));
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  overflow-y: auto;
  padding: 2px 6px 8px 2px;
  scrollbar-gutter: stable;
}

.style-project-modal > .project-picker-list {
  display: grid;
  gap: 8px;
  margin: 12px 12px 0 20px;
  padding: 0 8px 8px 0;
}

.style-project-modal .project-picker-row {
  min-height: 58px;
  padding: 11px 14px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: color-mix(in srgb, var(--bg-card) 92%, var(--surface));
  text-align: left;
  transition: border-color 0.16s ease, background 0.16s ease, transform 0.16s ease;
}

.style-project-modal .project-picker-row:hover {
  border-color: color-mix(in srgb, var(--primary) 40%, var(--border));
  background: color-mix(in srgb, var(--primary) 5%, var(--bg-card));
  transform: translateY(-1px);
}

.style-project-modal .project-picker-row.active {
  border-color: color-mix(in srgb, var(--primary) 58%, var(--border));
  background: color-mix(in srgb, var(--primary) 10%, var(--bg-card));
  box-shadow: inset 3px 0 0 var(--primary);
}

.style-project-modal .project-picker-row strong,
.style-project-modal .project-picker-row span {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.style-project-modal .project-picker-row strong {
  color: var(--text);
  font-size: 14px;
  line-height: 1.35;
}

.style-project-modal .project-picker-row span {
  margin-top: 4px;
  color: var(--text-muted);
  font-size: 11px;
}

.style-project-modal .project-picker-card {
  display: grid;
  width: 100%;
  min-width: 0;
  min-height: 68px;
  grid-template-columns: minmax(180px, 1.15fr) minmax(120px, .65fr) minmax(240px, 1.7fr);
  align-items: center;
  gap: 18px;
  padding: 12px 16px;
  border-radius: 12px;
}

.style-project-modal .project-picker-card span {
  margin-top: 0;
}

.style-project-modal .project-picker-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  overflow: visible;
}

.style-project-modal .project-picker-card-head strong {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 15px;
}

.style-project-modal .project-picker-card-head em {
  flex: 0 0 auto;
  padding: 3px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--primary) 13%, var(--surface));
  color: var(--primary);
  font-size: 10px;
  font-style: normal;
  font-weight: 800;
}

.style-project-modal .project-picker-field {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: start;
  gap: 7px;
  overflow: visible;
  white-space: normal;
}

.style-project-modal .project-picker-field small {
  color: var(--text-muted);
  font-size: 11px;
  line-height: 1.55;
}

.style-project-modal .project-picker-field b {
  color: var(--text);
  font-size: 12px;
  font-weight: 650;
  line-height: 1.55;
  overflow-wrap: anywhere;
}

.style-project-modal .project-picker-purpose b {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.style-project-modal .project-picker-search {
  display: flex;
  align-items: center;
  gap: 9px;
  min-height: 40px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: 11px;
  background: var(--bg-card);
  color: var(--text-muted);
}

.style-project-modal .project-picker-search:focus-within {
  border-color: color-mix(in srgb, var(--primary) 56%, var(--border));
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary) 10%, transparent);
}

.style-project-modal .project-picker-search input {
  min-width: 0;
  flex: 1;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 13px;
}

.style-project-modal .project-picker-empty {
  padding: 34px 16px;
  color: var(--text-muted);
  text-align: center;
  font-size: 13px;
}

.style-project-modal .project-creator-preview {
  display: grid;
  grid-template-columns: 72px 1fr;
  gap: 10px;
  align-items: center;
  margin-top: 4px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: color-mix(in srgb, var(--surface) 70%, var(--bg-card));
}

.style-project-modal .project-creator-preview span {
  color: var(--text-muted);
  font-size: 11px;
}

.style-project-modal .project-creator-preview strong {
  color: var(--text);
  font-size: 12px;
}

.style-project-asset-modal {
  height: min(680px, calc(100dvh - clamp(28px, 6vw, 64px)));
}

.style-project-asset-modal > .project-picker-list {
  flex: 1 1 auto;
}

.style-project-form-modal {
  width: min(600px, 100%);
}

.style-project-form-modal > .project-context-actions {
  justify-content: flex-end;
  padding-top: 4px;
}

.style-project-form-modal .transcription-url-input {
  min-height: 112px;
  line-height: 1.55;
}

.style-project-form-modal .transcription-submit-row {
  justify-content: space-between;
}

.transcription-summary {
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 700;
}

.transcription-task-list {
  display: grid;
  gap: 8px;
  min-height: 0;
  max-height: 250px;
  margin: 0 20px 18px;
  padding: 2px 4px 2px 0;
  overflow-y: auto;
}

.transcription-task {
  display: grid;
  grid-template-columns: 10px minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 10px;
  min-height: 54px;
  padding: 9px 10px;
  border: 1px solid var(--border);
  border-radius: 11px;
  background: color-mix(in srgb, var(--surface) 78%, var(--bg-card));
}

.transcription-status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #b4bcc8;
}

.transcription-task.is-running .transcription-status-dot {
  background: var(--primary);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--primary) 14%, transparent);
  animation: transcription-pulse 1.2s ease-in-out infinite;
}

.transcription-task.is-completed .transcription-status-dot {
  background: #22a06b;
}

.transcription-task.is-failed .transcription-status-dot {
  background: #d64545;
}

.transcription-task-copy {
  display: grid;
  min-width: 0;
  gap: 3px;
}

.transcription-task-copy strong,
.transcription-task-copy span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.transcription-task-copy strong {
  color: var(--text);
  font-size: 12px;
}

.transcription-task-copy span {
  color: var(--text-muted);
  font-size: 11px;
}

.transcription-task.is-failed .transcription-task-copy span {
  color: #c23b3b;
}

.style-project-modal .transcription-task-action {
  min-height: 30px;
}

@keyframes transcription-pulse {
  50% { opacity: 0.45; }
}

.style-project-preview-modal {
  width: min(880px, 100%);
  height: min(760px, calc(100dvh - clamp(28px, 6vw, 64px)));
  background:
    radial-gradient(circle at 85% 0%, color-mix(in srgb, var(--primary) 8%, transparent), transparent 34%),
    var(--bg-card);
}

.style-project-preview-modal .source-preview-header {
  align-items: flex-start;
  padding: 18px 20px 16px;
}

.style-project-preview-modal .source-preview-heading {
  min-width: 0;
}

.style-project-preview-modal .source-preview-heading .eyebrow {
  display: flex;
  align-items: center;
  gap: 5px;
}

.style-project-preview-modal .source-preview-heading h2 {
  max-width: 620px;
  margin-top: 5px;
  overflow: hidden;
  color: var(--text);
  font-size: 19px;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.style-project-preview-modal .source-preview-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 9px;
}

.style-project-preview-modal .source-preview-meta span {
  padding: 4px 8px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: color-mix(in srgb, var(--surface) 78%, var(--bg-card));
  color: var(--text-muted);
  font-size: 10px;
  font-weight: 700;
}

.style-project-preview-modal .source-preview-actions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 8px;
}

.style-project-preview-modal .source-preview-actions .btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  text-decoration: none;
}

.style-project-preview-modal .source-preview-stage {
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
  padding: 18px 22px 22px;
  background:
    linear-gradient(90deg, color-mix(in srgb, var(--border) 35%, transparent) 1px, transparent 1px),
    linear-gradient(color-mix(in srgb, var(--border) 25%, transparent) 1px, transparent 1px);
  background-size: 24px 24px;
}

.style-project-preview-modal .source-preview-paper {
  height: 100%;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--border) 86%, var(--primary));
  border-radius: 15px;
  background: color-mix(in srgb, var(--bg-card) 96%, var(--surface));
  box-shadow: 0 18px 44px color-mix(in srgb, var(--text) 9%, transparent);
}

.style-project-preview-modal .source-preview-paper-head {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 39px;
  padding: 0 14px;
  border-bottom: 1px solid var(--border);
  background: color-mix(in srgb, var(--surface) 76%, var(--bg-card));
}

.style-project-preview-modal .source-preview-paper-head > span {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--text-muted) 34%, transparent);
}

.style-project-preview-modal .source-preview-paper-head > span:first-child {
  background: color-mix(in srgb, #ff8b76 72%, var(--surface));
}

.style-project-preview-modal .source-preview-paper-head > span:nth-child(2) {
  background: color-mix(in srgb, #f7c95f 76%, var(--surface));
}

.style-project-preview-modal .source-preview-paper-head > span:nth-child(3) {
  background: color-mix(in srgb, #63c88b 76%, var(--surface));
}

.style-project-preview-modal .source-preview-paper-head strong {
  margin-left: 5px;
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 750;
}

.style-project-preview-modal .source-preview-content {
  height: calc(100% - 39px);
  overflow-y: auto;
  padding: clamp(22px, 4vw, 38px) clamp(22px, 5vw, 50px) 54px;
  color: var(--text);
  font-size: 14px;
  line-height: 1.95;
  overflow-wrap: anywhere;
  scrollbar-color: color-mix(in srgb, var(--primary) 35%, var(--border)) transparent;
  white-space: pre-wrap;
  user-select: text;
}

@media (max-width: 640px) {
  .style-project-modal-backdrop {
    place-items: end center;
    padding: 10px;
  }

  .style-project-modal {
    width: 100%;
    max-height: calc(100dvh - 20px);
    border-radius: 16px;
  }

  .style-project-asset-modal,
  .style-project-preview-modal {
    height: calc(100dvh - 20px);
  }

  .style-project-preview-modal .source-preview-header {
    flex-direction: column;
    gap: 12px;
  }

  .style-project-preview-modal .source-preview-heading h2 {
    max-width: calc(100vw - 62px);
  }

  .style-project-preview-modal .source-preview-actions {
    width: 100%;
  }

  .style-project-preview-modal .source-preview-actions .btn:not(.icon-only) {
    flex: 1 1 auto;
    justify-content: center;
  }

  .style-project-preview-modal .source-preview-stage {
    padding: 10px;
  }

  .style-project-preview-modal .source-preview-content {
    padding: 20px 18px 40px;
    font-size: 13px;
  }

  .style-project-modal > .modal-header {
    min-height: 74px;
    padding: 15px 16px 13px;
  }

  .style-project-modal > .input,
  .style-project-modal > label,
  .style-project-modal > .project-context-actions {
    margin-right: 14px;
    margin-left: 14px;
  }

  .style-project-modal > .input {
    width: calc(100% - 28px);
  }

  .style-project-modal > .project-picker-list {
    margin-left: 14px;
  }

  .style-project-modal .project-picker-project-list {
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
    padding-right: 2px;
  }

  .style-project-modal .project-picker-card {
    min-height: 0;
    grid-template-columns: minmax(0, 1fr);
    gap: 7px;
    padding: 13px 14px;
  }
}
</style>
