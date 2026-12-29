'use strict';

const { execFile } = require('node:child_process');
const path = require('node:path');
const { promisify } = require('node:util');
const execute = promisify(execFile);
const VALID_ID = /^\d{15,20}$/;
const TOKEN_FILE = '.tikhub-api-key.dpapi';

async function serverKey(root) {
  if (process.env.TIKHUB_API_KEY?.trim()) return process.env.TIKHUB_API_KEY.trim();
  if (process.platform !== 'win32') return '';
  const { stdout } = await execute('powershell.exe', [
    '-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
    'Add-Type -AssemblyName System.Security;[Console]::Write([Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($env:USAGI_TIKHUB_PATH),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)))'
  ], { windowsHide: true, timeout: 6000, encoding: 'utf8',
    env: { ...process.env, USAGI_TIKHUB_PATH: path.join(root, 'data', TOKEN_FILE) } });
  return stdout.trim();
}

function douyinURL(value, base) {
  const parsed = new URL(value, base);
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.port || parsed.username || parsed.password ||
      !/(?:^|\.)(?:douyin|iesdouyin)\.com$/i.test(parsed.hostname)) throw new Error('origin');
  parsed.protocol = 'https:';
  return parsed;
}

function extractId(url) {
  const id = url.pathname.match(/\/(?:video|note|slides)\/(\d{15,20})(?:\/|$)/i)?.[1];
  if (id) return id;
  for (const field of ['modal_id', 'aweme_id', 'item_id', 'video_id']) {
    const value = url.searchParams.get(field);
    if (value && VALID_ID.test(value)) return value;
  }
  return '';
}

async function resolveVideoId(input, request) {
  const text = String(input ?? '').trim();
  if (!text || text.length > 6000) throw new Error('input');
  if (VALID_ID.test(text)) return text;
  const links = text.match(/https?:\/\/[^\s"'<>，。！？；：、）】》」』\]\)}]+/ig);
  if (!links || new Set(links).size !== 1) throw new Error('one link only');
  let url = douyinURL(links[0].replace(/[.,;!]+$/, ''));
  const signal = AbortSignal.timeout(8000);
  for (let step = 0; step < 5; step++) {
    const id = extractId(url);
    if (id) return id;
    if (step === 4 || (step === 0 && url.hostname !== 'v.douyin.com')) break;
    // Short links never receive the vendor credential. Check every redirect.
    const response = await request(url, { redirect: 'manual', credentials: 'omit', signal });
    await response.body?.cancel();
    const to = response.headers.get('location');
    if (response.status < 300 || response.status > 399 || !to) break;
    url = douyinURL(to, url);
  }
  throw new Error('unresolved');
}

const positive = value => {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+$/.test(value))) return null;
  return Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;
};

function readMetric(kind, data, id) {
  if (kind === 'total') {
    if (data?.item_id !== id || data.exist === false || data.exist === 0) return null;
    return positive(data.watch_cnt) ?? positive(data.stats?.watch_cnt);
  }
  const entries = data?.statistics_list;
  if (!Array.isArray(entries)) return null;
  return positive(entries.find(row => row?.aweme_id === id)?.play_count);
}

function failure(code) {
  if ([401, 403].includes(code)) return 'TikHub 授权不可用，请联系管理员检查密钥和接口权限。';
  if (code === 402) return 'TikHub 额度不足，请联系管理员。';
  if (code === 429) return '查询过于频繁，请稍后再试。';
  if (code === 408) return '播放查询超时，请稍后再试。';
  if (code === 400 || code === 404 || code === 422) return '没有找到这条作品，请确认链接有效且作品公开。';
  return '播放查询服务暂时不可用，请稍后再试。';
}

async function getMetric(id, kind, key, request) {
  const suffix = kind === 'total'
    ? 'xingtu_v2/get_item_play_count?item_id=' + id + '&platform_source=1&need_cover_url=false'
    : 'app/v3/fetch_video_statistics?aweme_ids=' + id;
  const signal = AbortSignal.timeout(16000);
  try {
    const response = await request('https://api.tikhub.io/api/v1/douyin/' + suffix, {
      headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' },
      redirect: 'error', signal
    });
    if (!response.ok) {
      await response.body?.cancel();
      return { error: failure(response.status) };
    }
    const data = await response.json();
    if (Number(data?.code) !== 200) return { error: failure(Number(data?.code)) };
    return { value: readMetric(kind, data.data, id) };
  } catch {
    return { error: failure(signal.aborted ? 408 : 502) };
  }
}

async function lookup(id, key, request) {
  const [total, organic] = await Promise.all([
    getMetric(id, 'total', key, request), getMetric(id, 'organic', key, request)
  ]);
  if (!total.value && !organic.value && (total.error || organic.error)) {
    return { ok: false, error: total.error || organic.error };
  }
  const result = { videoId: id };
  if (total.value) result.comprehensivePlayCount = total.value;
  if (organic.value) result.naturalPlayCount = organic.value;
  if (total.value && organic.value) result.verdict = '综合播放包含投流，自然播放不含投流。';
  else if (total.value) result.verdict = '自然播放暂未返回。' + (organic.error || '');
  else if (organic.value) result.verdict = '综合播放暂未返回。' + (total.error || '');
  else result.verdict = '这条作品暂无可用播放数据。';
  return { ok: true, result };
}

function createTikHubPlayRoutes(root, options = {}) {
  const request = options.request || fetch;
  const readKey = options.readKey || (() => serverKey(root));
  const now = options.now || Date.now;
  const pending = new Map(), cache = new Map(), cooldowns = new Map();
  function prune(map) {
    for (const [key, entry] of map) if (entry.until <= now()) map.delete(key);
    while (map.size >= 512) map.delete(map.keys().next().value);
  }
  function handle(query) {
    return async function(body, cb) {
      if (!body?._auth) return cb({ ok: false, error: '请先登录' });
      if (body._method !== 'POST') return cb({ ok: false, error: '请使用播放查询按钮' });
      const user = String(body._auth.id ?? body._auth.username ?? '');
      const seconds = () => Math.max(0, Math.ceil(((cooldowns.get(user)?.until || 0) - now()) / 1000));
      if (!query) return cb({ ok: true, cooldownSeconds: seconds() });
      const input = body.input || body.url || body.video_url;
      if (typeof input !== 'string') return cb({ ok: false, error: '请粘贴一条抖音作品链接或作品 ID。' });
      let id;
      try { id = await resolveVideoId(input, request); }
      catch { return cb({ ok: false, error: '未能识别作品，请粘贴一条有效的抖音分享链接或作品 ID。' }); }
      const saved = cache.get(id);
      if (saved && saved.until > now()) return cb(saved.result);
      if (pending.has(id)) return cb(await pending.get(id));
      if (seconds() || pending.size >= 6) {
        return cb({ ok: false, reason: 'cooldown', cooldownSeconds: seconds() || 3, error: failure(429) });
      }
      prune(cooldowns);
      cooldowns.set(user, { until: now() + 3000 });
      const task = (async () => {
        let key;
        try { key = await readKey(); } catch { /* no credentials in errors */ }
        if (!key) return { ok: false, error: failure(401) };
        const result = await lookup(id, key, request);
        if (result.ok) {
          prune(cache);
          const complete = result.result.comprehensivePlayCount && result.result.naturalPlayCount;
          cache.set(id, { result, until: now() + (complete ? 180000 : 30000) });
        }
        return result;
      })().catch(() => ({ ok: false, error: failure(502) })).finally(() => pending.delete(id));
      pending.set(id, task);
      const response = await task;
      return cb({ ...response, cooldownSeconds: seconds() });
    };
  }
  return {
    '/api/douyin/play-count-status': handle(false),
    '/api/douyin/play-count': handle(true)
  };
}

module.exports = { createTikHubPlayRoutes, resolveVideoId, readMetric };
