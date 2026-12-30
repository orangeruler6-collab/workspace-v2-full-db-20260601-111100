'use strict';

// Persist only the fields displayed alongside a downloaded video. Never store
// a raw platform response (which may contain signed media URLs or user info).
const counts = {
  views: ['views', 'view', 'playCount', 'play_count', 'play', 'viewCount'],
  likes: ['likes', 'likeCount', 'like', 'diggCount', 'digg_count', 'like_count'],
  comments: ['comments', 'commentCount', 'comment_count', 'reply', 'comment'],
  favorites: ['favorites', 'favoriteCount', 'collectCount', 'collect_count', 'favorite'],
  shares: ['shares', 'shareCount', 'share_count', 'share'],
  followers: ['followers', 'followerCount', 'follower_count', 'fans'],
  coins: ['coins', 'coin'],
  danmaku: ['danmaku', 'danmu']
};

function sourceMeta(raw, platform) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  const meta = raw.sourceMeta || raw;
  const author = meta.author?.nickname || meta.author?.name || meta.owner?.name || meta.authorName || meta.nickname || meta.author;
  if (typeof author === 'string' && author.trim()) out.author = author.trim().slice(0, 96);
  const original = meta.originalTitle || meta.caption || meta.desc || (raw.sourceMeta && meta.title);
  if (typeof original === 'string' && original.trim()) out.originalTitle = original.trim().slice(0, 1024);
  const stamp = meta.publishedAt || meta.publishTime || meta.create_time || meta.pubdate || meta.publish_time;
  if (stamp && ['number', 'string'].includes(typeof stamp)) {
    const n = Number(stamp);
    const ms = Number.isFinite(n) ? (n < 1e11 ? n * 1000 : n) : Date.parse(stamp);
    if (ms > 0 && Number.isFinite(new Date(ms).getTime())) out.publishedAt = ms;
  }
  const stats = meta.stats || meta.statistics || meta.stat || meta.sourceStats || {};
  for (const [name, keys] of Object.entries(counts)) {
    if (platform === 'douyin' && name === 'views') continue;
    for (const key of keys) {
      const value = stats[key] ?? meta[key] ?? (name === 'followers' ? meta.author?.[key] : undefined);
      if (!['string', 'number'].includes(typeof value) || !/^\d+$/.test(String(value).trim())) continue;
      if (!Number.isSafeInteger(Number(value)) || Number(value) <= 0) continue;
      out[name] = Number(value);
      break;
    }
  }
  return out;
}

module.exports = { sourceMeta };
