import { computed, onMounted, onUnmounted, ref } from 'vue'
import { getCurrentAuthUser, request } from '../../api/client'
import {
  addIdea, addIdeaComment, deleteIdeaById, deleteIdeaComment,
  getIdeaWeeklyLeaderboard, getIdeaWeeklyOverview, listIdeas, recordIdeaClick,
  readIdeaWebSource, syncIdeaOwnerRoster, toggleIdeaFavorite, updateIdea
} from '../../api/ideas'
import { useConfirm } from '../../composables/useConfirm'
import { useToast } from '../../composables/useToast'

export const IDEA_TABS = [
  { key: 'all', label: '全部' },
  { key: 'favorites', label: '收藏' },
  { key: 'mine', label: '我的' },
  { key: 'douyin', label: '抖音' },
  { key: 'bilibili', label: 'B站' },
  { key: 'web', label: '网页' },
  { key: 'hot', label: '热点' },
]

function normalizeIdeaCategory(value) {
  return value === 'digital' ? 'digital' : 'game'
}

function currentLoginUser() {
  const authUser = getCurrentAuthUser()
  if (authUser) return authUser.username || authUser.display_name || '未登录用户'
  try {
    const raw = localStorage.getItem('usagi_login')
    return raw ? JSON.parse(raw).user || '未登录用户' : '未登录用户'
  } catch (e) {
    return '未登录用户'
  }
}

function normalizeVideoUrl(url) {
  let value = String(url || '').trim()
  value = value.replace(/[)\]}>'"`.,!?;:\u3002\uff0c\uff01\uff1f\uff1b\uff1a\uff09\u3011\u300b\u3001]+$/g, '')
  if (/^BV[\w]{10}$/i.test(value)) return `https://www.bilibili.com/video/${value}`
  if (value && !/^https?:\/\//i.test(value)) value = 'https://' + value
  return value
}

export function sourceIdentityKey(value) {
  const url = normalizeVideoUrl(value)
  const bvid = url.match(/\b(BV[0-9A-Za-z]{10})\b/i)?.[1]
  if (bvid) return `bilibili:${bvid.toLowerCase()}`

  try {
    const parsed = new URL(url)
    const host = parsed.hostname.toLowerCase()
    const douyinId = parsed.pathname.match(/\/video\/(\d+)/i)?.[1]
    if (host.endsWith('douyin.com') && douyinId) return `douyin:${douyinId}`
    if (host === 'b23.tv' || host === 'v.douyin.com') {
      return `${host}${parsed.pathname.replace(/\/+$/, '')}`.toLowerCase()
    }
    parsed.hash = ''
    return parsed.toString().toLowerCase()
  } catch (e) {
    return url.toLowerCase()
  }
}

function appendUniqueUrl(urls, seen, value) {
  const url = normalizeVideoUrl(value)
  const key = sourceIdentityKey(url)
  if (url && !seen.has(key)) {
    seen.add(key)
    urls.push(url)
  }
}

export function extractSourceUrls(text) {
  const raw = String(text || '')
  const urls = []
  const seen = new Set()
  const broadMatches = raw.match(/https?:\/\/[^\s<>"']+/gi) || []
  broadMatches.forEach(match => appendUniqueUrl(urls, seen, match))

  const videoOnlyPatterns = [
    /(?:www\.)?douyin\.com\/video\/\d+[^\s"'<>\u4e00-\u9fa5]*/gi,
    /v\.douyin\.com\/[^\s"'<>\u4e00-\u9fa5]+/gi,
    /(?:www\.)?bilibili\.com\/video\/BV[\w]+[^\s"'<>\u4e00-\u9fa5]*/gi,
    /b23\.tv\/[^\s"'<>\u4e00-\u9fa5]+/gi,
    /\bBV[\w]{10}\b/g,
  ]
  videoOnlyPatterns.forEach(pattern => {
    const matches = raw.match(pattern) || []
    matches.forEach(match => appendUniqueUrl(urls, seen, match))
  })
  return urls
}

export function extractVideoUrls(text) {
  return extractSourceUrls(text).filter(url => getSourcePlatform(url) !== 'web')
}

export function extractVideoUrl(text) {
  return extractVideoUrls(text)[0] || ''
}

function getSourcePlatform(sourceUrl) {
  const url = String(sourceUrl || '').toLowerCase()
  if (url.includes('bilibili.com') || url.includes('b23.tv')) return 'bilibili'
  if (url.includes('douyin.com')) return 'douyin'
  return 'web'
}

function compactText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim()
}

function lowSignalTranscript(value) {
  const text = compactText(value)
    .replace(/\[(音乐|音樂|music|掌声|掌聲|笑声|笑聲|无声|無聲)\]/gi, '')
    .replace(/（(音乐|音樂|music|掌声|掌聲|笑声|笑聲|无声|無聲)）/gi, '')
    .trim()
  const meaningful = (text.match(/[\u3400-\u9fffA-Za-z0-9]/g) || []).length
  if (meaningful < 36) return true
  const clauses = text.split(/[。！？!?，,\n]/).map(item => item.trim()).filter(item => item.length >= 4)
  if (clauses.length >= 6 && new Set(clauses).size / clauses.length < 0.35) return true
  return false
}

function manualReviewResult(platform, pageTitle = '') {
  return {
    usable: false,
    category: 'game',
    shortTitle: compactText(pageTitle).slice(0, 36) || (platform === 'web' ? '待整理的网页素材' : '待整理的视频素材'),
    summary: '没有识别到稳定、可总结的内容，请在编辑模式中补充。',
    tags: ['待人工整理']
  }
}

export function useIdeaBoard() {
  const confirmAction = useConfirm()
  const { showToast } = useToast()
  const currentUser = ref(currentLoginUser())
  const ideas = ref([])
  const inputUrl = ref('')
  const inputNote = ref('')
  const parsing = ref(false)
  const parseError = ref('')
  const parseProgress = ref({
    total: 0,
    done: 0,
    failed: 0,
    current: ''
  })
  const activeTab = ref('all')
  const activeCategory = ref('game')
  const boardView = ref('plaza')
  const weeklyOverview = ref(null)
  const weeklyProgress = ref(null)
  const weeklyLeaderboard = ref([])
  const selectedWeek = ref('')
  const selectedProgressWeek = ref('')
  const syncingRoster = ref(false)
  const editingIdea = ref(null)
  const commentDrafts = ref({})
  const savingCommentIds = ref(new Set())
  const savingFavoriteIds = ref(new Set())
  const clickSavingIds = new Set()
  const lastClickAt = new Map()
  const commentMenu = ref({
    open: false,
    idea: null,
    x: 0,
    y: 0
  })
  const editForm = ref({
    id: '',
    platform: 'douyin',
    video_url: '',
    video_title: '',
    summary: '',
    note: '',
    category: 'game',
    tagsText: ''
  })
  const savingEdit = ref(false)
  let refreshTimer = null

  const filteredIdeas = computed(() => {
    let list = ideas.value
    if (activeTab.value === 'favorites') list = list.filter(item => item.is_favorited)
    if (activeTab.value === 'mine') list = list.filter(item => item.is_mine)
    if (activeTab.value === 'douyin') list = list.filter(item => item.platform === 'douyin')
    if (activeTab.value === 'bilibili') list = list.filter(item => item.platform === 'bilibili')
    if (activeTab.value === 'web') list = list.filter(item => item.platform === 'web')
    if (activeTab.value === 'hot') list = list.filter(item => item.platform === 'hot')
    list = list.filter(item => normalizeIdeaCategory(item.category) === activeCategory.value)
    return list
  })

  const uniqueUsers = computed(() => new Set(ideas.value.map(item => item.display_user_name || item.user_name).filter(Boolean)).size)
  const currentTask = computed(() => weeklyOverview.value?.my_task || null)
  const isAdminUser = computed(() => getCurrentAuthUser()?.role === 'admin')

  async function fetchWeeklyOverview() {
    try {
      const data = await getIdeaWeeklyOverview()
      weeklyOverview.value = data
      if (!selectedWeek.value) selectedWeek.value = data.current_week || ''
      if (!selectedProgressWeek.value) {
        selectedProgressWeek.value = data.current_week || ''
        weeklyProgress.value = data
      }
    } catch (e) {
      showToast('周任务加载失败：' + (e.message || '请稍后重试'), 'error')
    }
  }

  async function fetchWeeklyLeaderboard() {
    try {
      const data = await getIdeaWeeklyLeaderboard(selectedWeek.value)
      weeklyLeaderboard.value = data.rankings || []
    } catch (e) {
      showToast('周榜加载失败：' + (e.message || '请稍后重试'), 'error')
    }
  }

  async function changeLeaderboardWeek() {
    await fetchWeeklyLeaderboard()
  }

  async function fetchWeeklyProgress() {
    try {
      weeklyProgress.value = await getIdeaWeeklyOverview(selectedProgressWeek.value)
    } catch (e) {
      showToast('周进度加载失败：' + (e.message || '请稍后重试'), 'error')
    }
  }

  async function changeProgressWeek() {
    await fetchWeeklyProgress()
  }

  async function refreshWeekly() {
    await fetchWeeklyOverview()
    await Promise.all([fetchWeeklyLeaderboard(), fetchWeeklyProgress()])
  }

  async function syncRoster() {
    syncingRoster.value = true
    try {
      await syncIdeaOwnerRoster()
      await fetchWeeklyOverview()
      showToast('负责人名单已同步，下周任务开始使用新名单', 'success')
    } catch (e) {
      showToast('名单同步失败：' + (e.message || '已保留最近成功快照'), 'error')
    } finally {
      syncingRoster.value = false
    }
  }

  async function fetchIdeas() {
    try {
      const data = await listIdeas()
      if (data.ideas) {
        ideas.value = data.ideas.map(item => ({
          ...item,
          comments: Array.isArray(item.comments) ? item.comments : [],
          favorite_count: Number(item.favorite_count || 0),
          click_count: Number(item.click_count || 0),
          is_favorited: Boolean(item.is_favorited),
          category: normalizeIdeaCategory(item.category)
        }))
      }
    } catch(e) {
      showToast('创意加载失败：' + (e.message || '请稍后重试'), 'error')
    }
  }

  async function analyzeSourceText({ sourceUrl, platform, text, pageTitle = '', description = '' }) {
    const sourceText = compactText(text)
    if (platform !== 'web' && lowSignalTranscript(sourceText)) {
      return manualReviewResult(platform, pageTitle)
    }
    if (!sourceText && !description) return manualReviewResult(platform, pageTitle)

    try {
      const aiData = await request('/api/chat-minimax', {
        method: 'POST',
        body: {
          system: `你是创意选题编辑。请判断素材是否具备清晰、可复述的信息，再整理成创意卡片。
同时判断分类：仅当素材核心是 AI、软件、硬件、笔记本、手机、电脑、芯片、相机等数码内容时，category 输出 digital；游戏及其他所有非数码内容都输出 game。不要输出其他分类。
以下内容视为不可用：纯音乐或环境音、碎片化直播闲聊、重复口头禅、无法形成明确事件/观点的乱码转写。
不要逐字复述原文，不要把转写稿或网页正文直接复制进摘要。
只输出 JSON：
{"usable":true,"category":"game|digital","source_type":"spoken_video|article|music_or_ambient|livestream_chatter|unclear","short_title":"18字以内","summary":"30到70字的一句话摘要","tags":["标签1","标签2","标签3"],"reason":"不可用时简述原因"}
可用素材的标题要说明具体事件或观点，标签最多4个；不可用时 usable=false，摘要和标签留空。`,
          message: `素材类型：${platform === 'web' ? '网页' : '视频'}
素材链接：${sourceUrl}
页面标题：${compactText(pageTitle).slice(0, 240)}
页面描述：${compactText(description).slice(0, 500)}

待整理内容：
${sourceText.slice(0, 5000)}`
        }
      })
      const match = String(aiData.reply || '').match(/\{[\s\S]*\}/)
      if (!match) throw new Error('AI 未返回可解析结果')
      const parsed = JSON.parse(match[0])
      const usable = parsed.usable !== false && String(parsed.usable).toLowerCase() !== 'false'
      if (!usable) return manualReviewResult(platform, pageTitle)
      const shortTitle = compactText(parsed.short_title).slice(0, 36)
      const summary = compactText(parsed.summary).slice(0, 140)
      const tags = Array.isArray(parsed.tags)
        ? parsed.tags.map(tag => compactText(tag).slice(0, 16)).filter(Boolean).slice(0, 4)
        : []
      if (!shortTitle || !summary) return manualReviewResult(platform, pageTitle)
      return { usable: true, category: normalizeIdeaCategory(parsed.category), shortTitle, summary, tags }
    } catch (e) {
      if (platform === 'web' && (pageTitle || description)) {
        const summary = compactText(description).slice(0, 120)
        if (summary) {
          return {
            usable: true,
            category: normalizeIdeaCategory([pageTitle, description].join(' ')),
            shortTitle: compactText(pageTitle).slice(0, 36) || '网页素材',
            summary,
            tags: ['网页素材']
          }
        }
      }
      return manualReviewResult(platform, pageTitle)
    }
  }

  async function processAndSaveIdea(sourceUrl, note) {
    let timer = null
    try {
      const platform = getSourcePlatform(sourceUrl)
      let sourceText = ''
      let pageTitle = ''
      let description = ''

      if (platform === 'web') {
        const page = await readIdeaWebSource(sourceUrl)
        sourceText = page.text || ''
        pageTitle = page.title || ''
        description = page.description || ''
      } else {
        const isBilibili = platform === 'bilibili'
        const transcribeApi = isBilibili ? '/api/transcribe/bilibili' : '/api/transcribe/douyin'
        const timeoutMs = isBilibili ? 900000 : 300000
        const controller = new AbortController()
        timer = setTimeout(() => controller.abort(), timeoutMs)
        const data = await request(transcribeApi, {
          method: 'POST',
          body: { url: sourceUrl },
          signal: controller.signal
        })
        clearTimeout(timer)
        timer = null
        if (!data.text && data.error) throw new Error(data.error)
        sourceText = data.text || ''
        pageTitle = data.title || data.video_title || data.desc || ''
      }

      const analysis = await analyzeSourceText({
        sourceUrl,
        platform,
        text: sourceText,
        pageTitle,
        description
      })

      const createData = await addIdea({
        weekly_task: Boolean(currentTask.value),
        user_name: currentUser.value,
        platform,
        video_url: sourceUrl,
        video_title: analysis.shortTitle,
        summary: analysis.summary,
        tags: analysis.tags,
        category: analysis.category,
        note,
      })
      if (!createData.id) throw new Error(createData.error || '保存失败')
      return createData
    } catch(e) {
      if (timer) clearTimeout(timer)
      throw e
    }
  }

  async function doParse() {
    if (parsing.value) return
    const rawInput = inputUrl.value.trim()
    if (!rawInput) return

    const sourceUrls = extractSourceUrls(rawInput)
    if (!sourceUrls.length) {
      parseError.value = '未检测到素材链接，请粘贴抖音、B站或普通网页链接'
      return
    }

    const inlineNote = sourceUrls.length === 1 ? rawInput.replace(sourceUrls[0], '').trim() : ''
    const note = inputNote.value.trim() || inlineNote
    parsing.value = true
    parseError.value = ''
    parseProgress.value = {
      total: sourceUrls.length,
      done: 0,
      failed: 0,
      current: ''
    }

    const failures = []
    try {
      for (const sourceUrl of sourceUrls) {
        parseProgress.value = {
          ...parseProgress.value,
          current: sourceUrl
        }
        try {
          await processAndSaveIdea(sourceUrl, note)
        } catch (e) {
          failures.push({ url: sourceUrl, message: e.name === 'AbortError' ? '请求超时' : e.message || '处理失败' })
          parseProgress.value = {
            ...parseProgress.value,
            failed: failures.length
          }
        } finally {
          parseProgress.value = {
            ...parseProgress.value,
            done: parseProgress.value.done + 1
          }
        }
      }

      await Promise.all([fetchIdeas(), refreshWeekly()])
      const successCount = sourceUrls.length - failures.length
      if (successCount > 0) {
        inputUrl.value = ''
        inputNote.value = ''
        showToast(`已保存 ${successCount} 条创意${failures.length ? `，${failures.length} 条失败` : ''}`, failures.length ? 'info' : 'success')
      }
      if (failures.length) {
        parseError.value = `有 ${failures.length} 条没有处理成功：` + failures.map(item => item.message).join('；')
      }
    } catch(e) {
      parseError.value = e.name === 'AbortError' ? '请求超时' : '网络错误：' + e.message
    } finally {
      parsing.value = false
      parseProgress.value = {
        ...parseProgress.value,
        current: ''
      }
    }
  }

  async function deleteIdea(id) {
    const ok = await confirmAction({
      title: '删除创意',
      message: '确认删除这条创意？删除后团队创意墙里将不再显示。',
      confirmText: '删除',
      type: 'danger'
    })
    if (!ok) return
    try {
      const authUser = getCurrentAuthUser()
      await deleteIdeaById(id, authUser?.role === 'admin' ? '' : currentUser.value)
      await fetchIdeas()
    } catch(e) {
      showToast('删除失败：' + (e.message || '请稍后重试'), 'error')
    }
  }

  function canEditIdea(idea) {
    const authUser = getCurrentAuthUser()
    return !!idea && (idea.user_name === currentUser.value || authUser?.role === 'admin')
  }

  function canDeleteComment(comment) {
    const authUser = getCurrentAuthUser()
    return !!comment && (comment.user_name === currentUser.value || authUser?.role === 'admin')
  }

  function commentBubbleStyle(index) {
    const positions = [
      { transform: 'rotate(-2deg)', marginLeft: '2px' },
      { transform: 'rotate(2.4deg)', marginLeft: '18px' },
      { transform: 'rotate(-1.2deg)', marginLeft: '9px' },
      { transform: 'rotate(1.5deg)', marginLeft: '28px' }
    ]
    return positions[index % positions.length]
  }

  function openCommentMenu(idea, event) {
    if (!idea || !event) return
    event.preventDefault()
    commentMenu.value = {
      open: true,
      idea,
      x: Math.min(event.clientX || 0, Math.max(16, window.innerWidth - 340)),
      y: Math.min(event.clientY || 0, Math.max(16, window.innerHeight - 190))
    }
  }

  function closeCommentMenu() {
    commentMenu.value = {
      open: false,
      idea: null,
      x: 0,
      y: 0
    }
  }

  async function submitIdeaComment(idea) {
    if (!idea?.id) return
    const text = String(commentDrafts.value[idea.id] || '').trim()
    if (!text) return
    if (text.length > 80) {
      showToast('评价控制在 80 字以内会更像便签', 'error')
      return
    }
    const nextSaving = new Set(savingCommentIds.value)
    nextSaving.add(idea.id)
    savingCommentIds.value = nextSaving
    try {
      const data = await addIdeaComment({
        idea_id: idea.id,
        user_name: currentUser.value,
        text
      })
      if (data.error || !data.comment) {
        showToast(data.error || '评价失败', 'error')
        return
      }
      const target = ideas.value.find(item => item.id === idea.id)
      if (target) {
        target.comments = Array.isArray(target.comments) ? target.comments.concat(data.comment) : [data.comment]
      }
      commentDrafts.value = { ...commentDrafts.value, [idea.id]: '' }
      closeCommentMenu()
      showToast('评价已贴到创意旁边', 'success')
    } catch(e) {
      showToast('评价失败：' + (e.message || '网络异常'), 'error')
    } finally {
      const doneSaving = new Set(savingCommentIds.value)
      doneSaving.delete(idea.id)
      savingCommentIds.value = doneSaving
    }
  }

  async function removeIdeaComment(comment) {
    if (!comment?.id) return
    try {
      const authUser = getCurrentAuthUser()
      const data = await deleteIdeaComment(comment.id, authUser?.role === 'admin' ? '' : currentUser.value)
      if (data.error || data.deleted === 0) {
        showToast(data.error || '删除评价失败', 'error')
        return
      }
      ideas.value = ideas.value.map(idea => ({
        ...idea,
        comments: (idea.comments || []).filter(item => item.id !== comment.id)
      }))
    } catch(e) {
      showToast('删除评价失败：' + (e.message || '网络异常'), 'error')
    }
  }

  function isSavingComment(ideaId) {
    return savingCommentIds.value.has(ideaId)
  }

  function isSavingFavorite(ideaId) {
    return savingFavoriteIds.value.has(ideaId)
  }

  async function recordClick(idea) {
    if (!idea?.id) return
    const now = Date.now()
    const last = lastClickAt.get(idea.id) || 0
    if (now - last < 800 || clickSavingIds.has(idea.id)) return
    lastClickAt.set(idea.id, now)
    clickSavingIds.add(idea.id)
    const previousCount = Number(idea.click_count || 0)
    idea.click_count = previousCount + 1
    try {
      const data = await recordIdeaClick(idea.id)
      if (data.error) throw new Error(data.error)
      idea.click_count = Number(data.click_count || idea.click_count || 0)
    } catch (e) {
      idea.click_count = previousCount
    } finally {
      clickSavingIds.delete(idea.id)
    }
  }

  async function toggleFavorite(idea) {
    if (!idea?.id || isSavingFavorite(idea.id)) return
    const previousFavorited = Boolean(idea.is_favorited)
    const previousCount = Number(idea.favorite_count || 0)
    const nextSaving = new Set(savingFavoriteIds.value)
    nextSaving.add(idea.id)
    savingFavoriteIds.value = nextSaving
    idea.is_favorited = !previousFavorited
    idea.favorite_count = Math.max(0, previousCount + (idea.is_favorited ? 1 : -1))
    try {
      const data = await toggleIdeaFavorite(idea.id, idea.is_favorited)
      if (data.error) throw new Error(data.error)
      idea.is_favorited = Boolean(data.is_favorited)
      idea.favorite_count = Number(data.favorite_count || 0)
    } catch (e) {
      idea.is_favorited = previousFavorited
      idea.favorite_count = previousCount
      showToast('收藏失败：' + (e.message || '请稍后重试'), 'error')
    } finally {
      const doneSaving = new Set(savingFavoriteIds.value)
      doneSaving.delete(idea.id)
      savingFavoriteIds.value = doneSaving
    }
  }

  function openEditIdea(idea) {
    editingIdea.value = idea
    const requiresManualReview = (Array.isArray(idea.tags) && idea.tags.includes('待人工整理')) ||
      compactText(idea.summary).length > 140
    editForm.value = {
      id: idea.id,
      platform: idea.platform || 'douyin',
      video_url: idea.video_url || '',
      video_title: idea.video_title || '',
      summary: requiresManualReview ? '' : (idea.summary || ''),
        note: idea.note || '',
        category: normalizeIdeaCategory(idea.category),
        tagsText: Array.isArray(idea.tags)
        ? idea.tags.filter(tag => tag !== '待人工整理').join(', ')
        : ''
    }
  }

  function closeEditIdea() {
    editingIdea.value = null
    savingEdit.value = false
  }

  async function saveIdeaEdit() {
    const form = editForm.value
    if (!form.video_url.trim()) {
      showToast('请填写素材链接', 'error')
      return
    }
    savingEdit.value = true
    try {
      const nextCategory = normalizeIdeaCategory(form.category)
      const tags = form.tagsText
        .split(/[,，\n]/)
        .map(tag => tag.trim())
        .filter(Boolean)
        .slice(0, 8)
      const data = await updateIdea({
        id: form.id,
        platform: form.platform,
        video_url: form.video_url.trim(),
        video_title: form.video_title.trim(),
        summary: form.summary.trim(),
        note: form.note.trim(),
        category: nextCategory,
        tags
      })
      if (data.error || data.updated === 0) {
        showToast(data.error || '没有更新权限或记录不存在', 'error')
        return
      }
      // Keep a manually reclassified card visible instead of leaving the
      // board on its former category and making it appear to disappear.
      activeCategory.value = nextCategory
      closeEditIdea()
      await fetchIdeas()
      showToast('创意已更新', 'success')
    } catch(e) {
      showToast('保存失败：' + (e.message || '未知错误'), 'error')
    } finally {
      savingEdit.value = false
    }
  }

  function getAvatar(name) {
    name = String(name || '用户')
    const emojis = ['🐰', '🌸', '🌙', '⭐', '🔥', '💎', '🎮', '🎯']
    let hash = 0
    for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash)
    return emojis[Math.abs(hash) % emojis.length]
  }

  function platformLabel(platform) {
    if (platform === 'bilibili') return '📺 B站'
    if (platform === 'web') return '🌐 网页'
    if (platform === 'hot') return '热点'
    return '🎵 抖音'
  }

  function needsManualReview(idea) {
    const tags = Array.isArray(idea && idea.tags) ? idea.tags : []
    return tags.includes('待人工整理') || compactText(idea && idea.summary).length > 140
  }

  function cardSummaryText(idea) {
    if (!idea || !idea.summary) return ''
    if (needsManualReview(idea)) return '这条素材没有形成可靠摘要，请进入编辑模式补充。'
    return compactText(idea.summary)
  }

  function formatTime(ts) {
    if (!ts) return ''
    const d = new Date(ts * 1000)
    const now = Date.now()
    const diff = now - d.getTime()
    if (diff < 60000) return '刚刚'
    if (diff < 3600000) return Math.floor(diff / 60000) + '分钟前'
    if (diff < 86400000) return Math.floor(diff / 3600000) + '小时前'
    return d.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' })
  }

  onMounted(() => {
    Promise.all([fetchIdeas(), fetchWeeklyOverview()]).then(() => Promise.all([fetchWeeklyLeaderboard(), fetchWeeklyProgress()]))
    refreshTimer = setInterval(() => {
      fetchIdeas()
      refreshWeekly()
    }, 30000)
  })

  onUnmounted(() => {
    if (refreshTimer) clearInterval(refreshTimer)
  })

  return {
    activeTab,
    activeCategory,
    boardView,
    canEditIdea,
    canDeleteComment,
    closeEditIdea,
    commentBubbleStyle,
    commentDrafts,
    commentMenu,
    currentUser,
    currentTask,
    changeLeaderboardWeek,
    changeProgressWeek,
    deleteIdea,
    doParse,
    editForm,
    editingIdea,
    filteredIdeas,
    formatTime,
    getAvatar,
    platformLabel,
    ideas,
    isAdminUser,
    inputNote,
    inputUrl,
    selectedWeek,
    selectedProgressWeek,
    parseError,
    parseProgress,
    parsing,
    removeIdeaComment,
    saveIdeaEdit,
    savingEdit,
    syncRoster,
    syncingRoster,
    submitIdeaComment,
    isSavingComment,
    isSavingFavorite,
    cardSummaryText,
    needsManualReview,
    openEditIdea,
    openCommentMenu,
    recordClick,
    toggleFavorite,
    closeCommentMenu,
    tabs: IDEA_TABS,
    uniqueUsers,
    weeklyLeaderboard,
    weeklyOverview,
    weeklyProgress
  }
}
