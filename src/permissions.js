export const MODULE_DEFINITIONS = [
  { id: 'importedDouyinHotlist', label: '视频热榜', icon: '📈' },
  { id: 'hotspotRadar', label: '热点雷达', icon: '📡' },
  { id: 'trafficPlan', label: '投流计划', icon: '◆' },
  {
    id: 'accountDataWorkbench',
    label: '账号数据看板',
    icon: '📈',
    children: [
      { id: 'accountDataDashboard', label: '数据看板', icon: '📉' },
      { id: 'xgltDashboard', label: '星广联投', icon: '✦' },
      { id: 'deliveryDashboard', label: '带货看板', icon: '🛍️' },
      { id: 'accountDataAccounts', label: '账号池', icon: '👥' },
      { id: 'ops', label: '流水看板', icon: '📊' }
    ]
  },
  {
    id: 'copyWorkbench',
    label: '文案工作台',
    icon: '✍️',
    children: [
      { id: 'styleLibrary', label: '账号库', icon: '📚' },
      { id: 'styleProjectWorkbench', label: '项目工作台', icon: '🗂️' },
      { id: 'styleWriter', label: '对话写作', icon: '💬' },
      { id: 'workflow', label: '文案工作流', icon: '流' },
      { id: 'tools', label: '文案工具', icon: '🧰' }
    ]
  },
  { id: 'projectAgent', label: '项目助手', icon: '◈' },
  { id: 'ideoboard', label: '创意看板', icon: '💡' },
  { id: 'schedule', label: '排期看板', icon: '📅' },
  { id: 'imagegen', label: 'AI 生图', icon: '🎨' },
  { id: 'posttools', label: '后期工具', icon: '🎬' },
  { id: 'videopublish', label: '视频发布', icon: '📡' },
  { id: 'commentReply', label: '评论回复', icon: '💬' },
  { id: 'material', label: '素材库', icon: '🗃️' },
  { id: 'smartcollect', label: '智能采片', icon: '🎞️' },
  { id: 'vector', label: '向量库', icon: '🧠' },
  { id: 'adminUsers', label: '成员管理', icon: '👥', adminOnly: true },
  { id: 'operationLogs', label: '操作日志', icon: '📜', adminOnly: true },
  { id: 'systemHealth', label: '全模块自检', icon: '◎', adminOnly: true }
]

export const HIDDEN_MODULE_DEFINITIONS = [
  { id: 'accountmonitor', label: '账号热榜', icon: '↗', hidden: true },
  { id: 'dailyhot', label: '每日热点', icon: '🔥', hidden: true },
  { id: 'trafficApply', label: '投流申请', icon: '◆', hidden: true },
  { id: 'copygen', label: '文案生成器', icon: '✍️', hidden: true },
  { id: 'accountStyle', label: '账号风格', icon: '📚', hidden: true },
  { id: 'styleCollect', label: '采集首页', icon: '📥', hidden: true },
  { id: 'styleProjects', label: '项目库', icon: '🗂️', hidden: true },
  { id: 'styleCopyTools', label: '文案素材', icon: '🧾', hidden: true },
  { id: 'styleDrafts', label: '草稿', icon: '📝', hidden: true },
  { id: 'projectDelivery', label: '项目看板', icon: '板', hidden: true },
  { id: 'workflow', label: '文案工作流', icon: '⚡', hidden: true }
]

export function flattenModuleDefinitions(items = MODULE_DEFINITIONS) {
  return items.flatMap(item => item.children ? item.children : [item])
}

export const LEAF_MODULE_DEFINITIONS = flattenModuleDefinitions(MODULE_DEFINITIONS)
export const ALL_MODULE_DEFINITIONS = LEAF_MODULE_DEFINITIONS.concat(
  HIDDEN_MODULE_DEFINITIONS.filter(item => item.id !== 'workflow')
)
export const MEMBER_MODULES = LEAF_MODULE_DEFINITIONS.filter(item => !item.adminOnly)
// 投流计划 / 投流申请属于普通模块；流水看板与评论回复属于敏感业务模块。
export const SENSITIVE_MEMBER_MODULES = ['ops', 'commentReply']

export function isAdminLike(user) {
  return Boolean(user && user.role === 'admin')
}

export function canAccessModule(user, moduleId) {
  if (!user) return false
  if (isAdminLike(user)) return true
  if (moduleId === 'accountmonitor' && Array.isArray(user.permissions) && user.permissions.includes('dailyhot')) return true

  const parentModule = MODULE_DEFINITIONS.find(item => item.id === moduleId && Array.isArray(item.children))
  if (parentModule) {
    return parentModule.children.some(child => canAccessModule(user, child.id))
  }

  if (user.role === 'member') {
    if (SENSITIVE_MEMBER_MODULES.includes(moduleId)) {
      const title = user.title || ''
      if (title === '组长' || title === '部长') return true
      return Array.isArray(user.permissions) && user.permissions.includes(moduleId)
    }
  }

  const module = ALL_MODULE_DEFINITIONS.find(item => item.id === moduleId)
  if (!module || module.adminOnly) return false
  if (user.role === 'member') return true
  return Array.isArray(user.permissions) && user.permissions.includes(moduleId)
}
