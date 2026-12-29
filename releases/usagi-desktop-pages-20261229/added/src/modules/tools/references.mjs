import { compactCount } from '../ideas/playback.mjs'

export function publicVideoLink(value) {
  try {
    const link = new URL(value)
    if (!['http:', 'https:'].includes(link.protocol) || link.username || link.password) return ''
    if (!/(^|\.)(douyin\.com|iesdouyin\.com|bilibili\.com|b23\.tv)$/i.test(link.hostname)) return ''
    return link.href
  } catch { return '' }
}

export function referenceStats(reference) {
  const stats = reference.stats || {}
  const keys = [
    ...(reference.platform === 'bilibili' ? [['views', '播放']] : []),
    ['likes', '点赞'], ['comments', '评论'], ['favorites', '收藏'], ['shares', '分享']
  ]
  return keys.filter(([key]) => Number.isFinite(Number(stats[key])) && Number(stats[key]) > 0)
    .map(([key, name]) => ({ key, name, value:compactCount(stats[key]) }))
}

export function availablePlays(result) {
  if (!result) return []
  return [
    { name:'综合播放', value:result.comprehensivePlayCount ?? result.comprehensive_play_count },
    { name:'自然播放', value:result.naturalPlayCount ?? result.natural_play_count }
  ].filter(row => Number.isFinite(Number(row.value)) && Number(row.value) > 0)
}
