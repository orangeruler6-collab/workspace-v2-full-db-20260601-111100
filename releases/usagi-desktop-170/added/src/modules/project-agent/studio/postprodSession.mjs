import { formatEpCode } from './postprodDraftMeta.mjs'

// A draft ID is unique in the post-production API. Different assistant projects
// may open the same draft, but must not inherit each other's conversations.
export function postprodOwner(user) {
  const id = String(user?.id ?? '').trim()
  if (id) return 'id:' + id
  const name = String(user?.username ?? '').trim()
  return name ? 'name:' + name : ''
}

export function postprodSessionKey(owner, workspaceId, draftId) {
  if (!owner) return ''
  return 'usagi_postprod_chat_v2:' + JSON.stringify([owner, String(workspaceId ?? ''), String(draftId ?? '')])
}

export function postprodActiveKey(owner, workspaceId) {
  return owner ? 'usagi_postprod_active_v2:' + JSON.stringify([owner, String(workspaceId ?? '')]) : ''
}

export function newPostprodScope(draftId) {
  const id = String(draftId || 'unsaved').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100)
  const nonce = globalThis.crypto.randomUUID()
  return 'postprod:' + id + ':' + nonce
}

export function readPostprodSession(key) {
  if (!key) return null
  try {
    // Never attach the old account-wide transcript to an arbitrary episode.
    const data = JSON.parse(globalThis.localStorage.getItem(key))
    if (data?.key !== key || !/^postprod:[a-zA-Z0-9._-]{1,100}:[0-9a-f-]{36}$/.test(data.scope)) return null
    return {
      scope: data.scope,
      conversationId: data.conversationId ?? null,
      messages: Array.isArray(data.messages) ? data.messages.filter(m => m?.role === 'user' || m?.role === 'assistant').slice(-24) : [],
      draftInput: typeof data.draftInput === 'string' ? data.draftInput : '',
      chips: Array.isArray(data.chips) ? data.chips.filter(c => c?.id && c.label) : [],
      selection: data.selection?.link ? data.selection : null
    }
  } catch { return null }
}

export function writePostprodSession(key, data) {
  if (!key) return false
  try {
    globalThis.localStorage.setItem(key, JSON.stringify({ ...data, key }))
    return true
  } catch { return false }
}

export function removePostprodSession(key) {
  if (!key) return
  try { globalThis.localStorage.removeItem(key) } catch { /* private storage */ }
}

export function needsPostprodApproval(call, mode) {
  return call?.requireApproval === true || mode === 'confirm'
}

const compact = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
const seconds = value => Math.max(0, Number(Number(value || 0).toFixed(3)) || 0)

// Whitelist timeline fields. Raw sources may contain signed links, absolute
// paths, effect code and unpublished annotations unrelated to this request.
export function summarizePostprodDraft(project) {
  const clips = Array.isArray(project?.tracks) ? project.tracks : []
  return {
    id: compact(project?.id, 120),
    batch: compact(project?.batchName, 80),
    episode: formatEpCode(project?.epIndex),
    title: compact(project?.title, 120),
    width: Number(project?.width || 0),
    height: Number(project?.height || 0),
    fps: Number(project?.fps || 0),
    durationSec: seconds(clips.reduce((end, c) => Math.max(end, seconds(c?.startSec) + seconds(c?.durationSec)), 0)),
    clipCount: clips.length,
    omitted: Math.max(0, clips.length - 24),
    clips: clips.slice(0, 24).map(c => ({
      id: compact(c?.id, 80),
      title: compact(c?.title, 80),
      track: compact(c?.trackKind, 16),
      startSec: seconds(c?.startSec),
      durationSec: seconds(c?.durationSec),
      ...(c?.trackKind === 'audio' ? { volume: Number(c.volume ?? 1), muted: Boolean(c.muted) } : {}),
      ...(c?.playbackRate != null ? { playbackRate: Number(c.playbackRate) } : {}),
      ...(c?.locked || project?.overrides?.__nleTracksMeta?.[c?.trackId]?.locked ? { locked: true } : {}),
      ...(c?.trimStartSec != null ? { trimStartSec: seconds(c.trimStartSec) } : {})
    }))
  }
}
