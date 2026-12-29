// Session-only playback history. Media addresses never go to persistent storage.
const positions = new Map()
const MAX_SAVED_CLIPS = 100
export const speeds = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]

export function mediaIdentity(item) {
  if (!item) return ''
  return JSON.stringify([item.id, item.localMediaUrl])
}

export function rememberPosition(key, current, duration) {
  if (!key || !Number.isFinite(duration) || duration <= 0 || !Number.isFinite(current)) return
  positions.delete(key)
  if (current < 1.5 || current >= duration - Math.min(2, duration * 0.08)) return
  positions.set(key, current)
  if (positions.size > MAX_SAVED_CLIPS) positions.delete(positions.keys().next().value)
}

export function savedPosition(key, duration) {
  const time = positions.get(key) || 0
  return time < duration ? time : 0
}

export function forgetPositions() {
  positions.clear()
}

if (typeof window !== 'undefined') window.addEventListener('usagi:session-ended', forgetPositions)

export function clockTime(seconds) {
  const t = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0
  const two = n => String(n).padStart(2, '0')
  const hours = Math.floor(t / 3600)
  const minutes = Math.floor(t / 60) % 60
  return (hours ? hours + ':' + two(minutes) : String(minutes)) + ':' + two(t % 60)
}

export function compactCount(value) {
  const n = Number(value)
  if (n < 10000) return n.toLocaleString('zh-CN')
  const billions = n >= 1e8
  return Number((n / (billions ? 1e8 : 1e4)).toFixed(1)) + (billions ? '亿' : '万')
}

export function videoStats(item) {
  const metrics = [
    ['播放', item?.sourcePlayCount],
    ['点赞', item?.sourceLikeCount],
    ['评论', item?.sourceCommentCount],
    ['收藏', item?.sourceFavoriteCount],
    ['分享', item?.sourceShareCount]
  ]
  return metrics.filter(([, v]) => v != null && v !== '' && Number.isFinite(+v) && +v >= 0)
    .map(([label, value]) => ({ label, value: compactCount(value), full: Number(value).toLocaleString('zh-CN') }))
}

export function mediaTarget(item) {
  const url = String(item?.video?.url || '').trim()
  if (!url) return null
  const raw = String(item?.account?.platform || item?.video?.platform || '').toLowerCase()
  const platform = raw === 'bilibili' || /bilibili\.com|b23\.tv/i.test(url)
    ? 'bilibili' : (raw === 'douyin' || /douyin\.com/i.test(url) ? 'douyin' : '')
  return platform ? { platform, url, key: platform + '|' + url } : null
}

export function hotlistClip(item, rank, cached) {
  const video = item.video || {}
  const stats = video.stats || {}
  const account = item.account || {}
  return {
    id: video.id || 'hotlist-' + rank,
    rank,
    localMediaUrl: cached.mediaUrl,
    coverUrl: cached.coverUrl || video.coverUrl || account.avatarUrl || '',
    video_title: video.title || '未命名视频',
    video_url: video.url || '',
    platform: account.platform || video.platform || 'douyin',
    sourceAuthorName: account.name,
    sourceAuthorAvatar: account.avatarUrl,
    sourcePublishedAt: video.publishedAt,
    sourcePlayCount: stats.views,
    sourceLikeCount: stats.likes,
    sourceCommentCount: stats.comments,
    sourceFavoriteCount: stats.favorites,
    sourceShareCount: stats.shares
  }
}
