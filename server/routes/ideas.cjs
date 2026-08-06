const fs = require('fs');
const os = require('os');
const path = require('path');
const dns = require('dns').promises;
const net = require('net');
const XLSX = require('xlsx');
const { fetch: undiciFetch, ProxyAgent } = require('undici');
const createLogger = require('../lib/logger.cjs');
const createSqliteAdapter = require('../lib/sqlite.cjs');
const { envProxyUrl } = require('../lib/proxy.cjs');
const {
  assignIdeaTiers,
  buildLeaderboard,
  parseOwnerRoster,
  weekKey
} = require('../lib/ideaWeekly.cjs');

const logger = createLogger('routes:ideas');
const ROSTER_URL = process.env.IDEA_OWNER_ROSTER_URL ||
  'https://tcnnt6cxkcat.feishu.cn/docx/LY2ldpcrEodE5bx2UnKcFm2snBd?from=from_copylink';
const ROSTER_FILE = process.env.IDEA_OWNER_ROSTER_FILE ||
  path.join(os.homedir(), 'Desktop', '【MCN事业部】账号责任编辑.xlsx');
const WEB_PROXY_URL = envProxyUrl(process.env);
const WEB_PROXY_DISPATCHER = WEB_PROXY_URL ? new ProxyAgent(WEB_PROXY_URL) : undefined;

function dbRun(db, sql, params) {
  return new Promise((resolve, reject) => db.run(sql, params || [], function(err) {
    if (err) reject(err);
    else resolve({ lastID: this.lastID, changes: this.changes });
  }));
}

function dbGet(db, sql, params) {
  return new Promise((resolve, reject) => db.get(sql, params || [], (err, row) => err ? reject(err) : resolve(row)));
}

function dbAll(db, sql, params) {
  return new Promise((resolve, reject) => db.all(sql, params || [], (err, rows) => err ? reject(err) : resolve(rows || [])));
}

function safeJson(value, fallback) {
  try { return JSON.parse(value || ''); } catch (e) { return fallback; }
}

function sourceIdentityKey(value) {
  const raw = String(value || '').trim()
    .replace(/[)\]}>'"`.,!?;:\u3002\uff0c\uff01\uff1f\uff1b\uff1a\uff09\u3011\u300b\u3001]+$/g, '');
  const bvid = raw.match(/\b(BV[0-9A-Za-z]{10})\b/i);
  if (bvid) return `bilibili:${bvid[1].toLowerCase()}`;

  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    const douyinId = parsed.pathname.match(/\/video\/(\d+)/i);
    if (host.endsWith('douyin.com') && douyinId) return `douyin:${douyinId[1]}`;
    if (host === 'b23.tv' || host === 'v.douyin.com') {
      return `${host}${parsed.pathname.replace(/\/+$/, '')}`.toLowerCase();
    }
    parsed.hash = '';
    return parsed.toString().toLowerCase();
  } catch (e) {
    return raw.toLowerCase();
  }
}

function displayName(auth) {
  return String(auth && (auth.real_name || auth.display_name || auth.username) || '').trim();
}

function isAdmin(auth) {
  return String(auth && auth.role || '').toLowerCase() === 'admin';
}

const IDEA_CATEGORIES = new Set(['game', 'digital']);

function normalizeIdeaCategory(value) {
  const category = String(value || '').trim().toLowerCase();
  if (category === 'game' || category === '\u6e38\u620f') return 'game';
  if (category === 'digital' || category === '\u6570\u7801') return 'digital';
  return 'game';
}

function inferIdeaCategory(idea) {
  const haystack = [idea && idea.video_title, idea && idea.summary, idea && idea.note]
    .concat(Array.isArray(idea && idea.tags) ? idea.tags : [])
    .join(' ')
    .toLowerCase();
  if (/(?:\u6570\u7801|\u624b\u673a|\u7535\u8111|\u7b14\u8bb0\u672c|\u663e\u5361|\u786c\u4ef6|\u8f6f\u4ef6|\u7cfb\u7edf|\u5ba2\u6237\u7aef|\u4eba\u5de5\u667a\u80fd|\u5fae\u4fe1|\u4e92\u8054\u7f51\u4ea7\u54c1|\u82af\u7247|\u5904\u7406\u5668|\u76f8\u673a|\u8033\u673a|\u5e73\u677f|\u8bc4\u6d4b|\u88c5\u673a|\u4e3b\u677f|ai\s*(?:\u5de5\u5177|\u8f6f\u4ef6|\u6a21\u578b)?|chatgpt|claude|deepseek|iphone|android|cpu|gpu|nvidia|amd)/i.test(haystack)) return 'digital';
  return 'game';
}

function isPrivateAddress(address) {
  if (!address) return true;
  if (net.isIPv4(address)) {
    const parts = address.split('.').map(Number);
    return parts[0] === 10 ||
      parts[0] === 127 ||
      (parts[0] === 169 && parts[1] === 254) ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
      (parts[0] === 192 && parts[1] === 168) ||
      parts[0] === 0;
  }
  if (net.isIPv6(address)) {
    const value = address.toLowerCase();
    return value === '::1' || value === '::' || value.startsWith('fc') ||
      value.startsWith('fd') || value.startsWith('fe8') || value.startsWith('fe9') ||
      value.startsWith('fea') || value.startsWith('feb');
  }
  return true;
}

async function assertPublicWebUrl(rawUrl) {
  let url;
  try {
    url = new URL(String(rawUrl || '').trim());
  } catch (e) {
    throw new Error('网页链接格式不正确');
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('只支持 http/https 网页链接');
  const hostname = url.hostname.toLowerCase();
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.local')) throw new Error('不支持本地或内网链接');
  if (net.isIP(hostname)) {
    if (isPrivateAddress(hostname)) throw new Error('不支持本地或内网链接');
  } else {
    const addresses = await dns.lookup(hostname, { all: true });
    if (!addresses.length || addresses.some(item => isPrivateAddress(item.address))) {
      throw new Error('不支持本地或内网链接');
    }
  }
  return url;
}

function decodeHtmlEntities(text) {
  const named = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
    mdash: '—', ndash: '–', hellip: '…', middot: '·'
  };
  return String(text || '').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, entity) => {
    const key = String(entity || '').toLowerCase();
    if (key[0] !== '#') return Object.prototype.hasOwnProperty.call(named, key) ? named[key] : ' ';
    const hex = key[1] === 'x';
    const value = parseInt(key.slice(hex ? 2 : 1), hex ? 16 : 10);
    return Number.isFinite(value) ? String.fromCodePoint(value) : ' ';
  });
}

function stripHtml(html) {
  return decodeHtmlEntities(String(html || '')
    .replace(/<(script|style|noscript|svg|canvas|iframe|nav|footer|header)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|article|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/\r/g, '')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function metaContent(html, property) {
  const escaped = property.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']*)["'][^>]*>`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`, 'i')
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match) return stripHtml(match[1]);
  }
  return '';
}

function findArticleBody(value) {
  if (!value || typeof value !== 'object') return '';
  if (typeof value.articleBody === 'string' && value.articleBody.trim()) return value.articleBody;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findArticleBody(item);
      if (found) return found;
    }
    return '';
  }
  for (const item of Object.values(value)) {
    const found = findArticleBody(item);
    if (found) return found;
  }
  return '';
}

function extractWebPage(html, finalUrl) {
  const titleTag = String(html || '').match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = metaContent(html, 'og:title') || stripHtml(titleTag ? titleTag[1] : '');
  const description = metaContent(html, 'og:description') || metaContent(html, 'description');
  let articleText = '';
  const jsonLdBlocks = String(html || '').match(/<script[^>]+type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi) || [];
  for (const block of jsonLdBlocks) {
    try {
      const raw = block.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '').trim();
      articleText = stripHtml(findArticleBody(JSON.parse(raw)));
      if (articleText) break;
    } catch (e) {}
  }
  if (!articleText) {
    const article = String(html || '').match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
    const main = String(html || '').match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
    const body = String(html || '').match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
    articleText = stripHtml((article || main || body || [null, html])[1]);
  }
  return {
    url: finalUrl,
    title: String(title || '').slice(0, 240),
    description: String(description || '').slice(0, 500),
    text: String(articleText || '').slice(0, 12000)
  };
}

async function readPublicWebPage(rawUrl) {
  let url = await assertPublicWebUrl(rawUrl);
  for (let redirect = 0; redirect <= 4; redirect += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let response;
    try {
      response = await undiciFetch(url.toString(), {
        redirect: 'manual',
        signal: controller.signal,
        dispatcher: WEB_PROXY_DISPATCHER,
        headers: {
          'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36',
          accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1'
        }
      });
    } finally {
      clearTimeout(timer);
    }
    if (response.status >= 300 && response.status < 400 && response.headers.get('location')) {
      if (redirect === 4) throw new Error('网页跳转次数过多');
      url = await assertPublicWebUrl(new URL(response.headers.get('location'), url).toString());
      continue;
    }
    if (!response.ok) throw new Error(`网页读取失败（${response.status}）`);
    const type = String(response.headers.get('content-type') || '').toLowerCase();
    if (type && !type.includes('text/html') && !type.includes('text/plain') && !type.includes('application/xhtml')) {
      throw new Error('这个链接不是可读取的网页正文');
    }
    const reader = response.body && response.body.getReader ? response.body.getReader() : null;
    if (!reader) throw new Error('网页没有可读取的正文');
    const chunks = [];
    let total = 0;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      total += chunk.value.byteLength;
      if (total > 2 * 1024 * 1024) {
        await reader.cancel();
        throw new Error('网页内容过大，暂时无法整理');
      }
      chunks.push(Buffer.from(chunk.value));
    }
    const buffer = Buffer.concat(chunks);
    const charsetMatch = type.match(/charset=([^;\s]+)/i);
    let charset = String(charsetMatch && charsetMatch[1] || 'utf-8').replace(/["']/g, '').toLowerCase();
    if (charset === 'gb2312') charset = 'gbk';
    let html;
    try { html = new TextDecoder(charset).decode(buffer); }
    catch (e) { html = buffer.toString('utf8'); }
    return extractWebPage(html, url.toString());
  }
  throw new Error('网页读取失败');
}

module.exports = function createIdeasRoutes(deps) {
  const root = deps.root || path.join(__dirname, '..', '..');
  const runPython = deps.runPython;
  const rosterUrl = deps.rosterUrl || ROSTER_URL;
  const rosterFile = deps.rosterFile || ROSTER_FILE;
  const dataDir = path.join(root, 'data');
  const dbPath = path.join(dataDir, 'ideas.db');
  const authDbPath = path.join(dataDir, 'auth.db');
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

  const adapter = createSqliteAdapter({ dbPath, logger });
  const authAdapter = createSqliteAdapter({ dbPath: authDbPath, logger });
  const getDb = () => adapter.createDb();
  const getAuthDb = () => authAdapter.createDb();

  const ready = (async function init() {
    const db = getDb();
    try {
      await dbRun(db, `CREATE TABLE IF NOT EXISTS ideas (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_name TEXT NOT NULL,
        platform TEXT NOT NULL,
        video_url TEXT NOT NULL,
        video_title TEXT DEFAULT '',
        summary TEXT DEFAULT '',
        tags TEXT DEFAULT '[]',
        note TEXT DEFAULT '',
        category TEXT DEFAULT 'game',
        click_count INTEGER DEFAULT 0,
        created_at INTEGER DEFAULT (strftime('%s','now'))
      )`);
      await dbRun(db, `CREATE TABLE IF NOT EXISTS idea_comments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        idea_id INTEGER NOT NULL,
        user_name TEXT NOT NULL,
        text TEXT NOT NULL,
        created_at INTEGER DEFAULT (strftime('%s','now'))
      )`);
      await dbRun(db, `CREATE TABLE IF NOT EXISTS idea_favorites (
        idea_id INTEGER NOT NULL,
        user_name TEXT NOT NULL,
        created_at INTEGER DEFAULT (strftime('%s','now')),
        PRIMARY KEY (idea_id, user_name)
      )`);
      for (const sql of [
        `ALTER TABLE ideas ADD COLUMN click_count INTEGER DEFAULT 0`,
        `ALTER TABLE ideas ADD COLUMN entry_type TEXT DEFAULT 'general'`,
        `ALTER TABLE ideas ADD COLUMN week_key TEXT DEFAULT ''`,
        `ALTER TABLE ideas ADD COLUMN target_account TEXT DEFAULT ''`,
        `ALTER TABLE ideas ADD COLUMN owner_name TEXT DEFAULT ''`,
        `ALTER TABLE ideas ADD COLUMN weekly_task_id INTEGER`,
        `ALTER TABLE ideas ADD COLUMN category TEXT DEFAULT 'game'`
      ]) {
        try { await dbRun(db, sql); } catch (e) {
          if (!/duplicate column/i.test(e.message || '')) throw e;
        }
      }
      await dbRun(db, `UPDATE ideas SET entry_type='general' WHERE entry_type IS NULL OR entry_type=''`);
      const uncategorizedIdeas = await dbAll(db, `SELECT id,video_title,summary,note,tags FROM ideas
        WHERE category IS NULL OR category='' OR category='uncategorized'`);
      for (const idea of uncategorizedIdeas) {
        const category = inferIdeaCategory(Object.assign({}, idea, { tags: safeJson(idea.tags, []) }));
        await dbRun(db, 'UPDATE ideas SET category=? WHERE id=?', [category, idea.id]);
      }
      const existingGameIdeas = await dbAll(db, `SELECT id,video_title,summary,note,tags FROM ideas WHERE category<>'digital'`);
      for (const idea of existingGameIdeas) {
        if (inferIdeaCategory(Object.assign({}, idea, { tags: safeJson(idea.tags, []) })) === 'digital') {
          await dbRun(db, 'UPDATE ideas SET category=? WHERE id=?', ['digital', idea.id]);
        }
      }
      await dbRun(db, `CREATE TABLE IF NOT EXISTS idea_weekly_roster_source (
        id INTEGER PRIMARY KEY CHECK (id=1),
        source_url TEXT NOT NULL,
        roster_json TEXT NOT NULL DEFAULT '{}',
        sync_status TEXT NOT NULL DEFAULT 'never',
        sync_error TEXT DEFAULT '',
        synced_at INTEGER DEFAULT 0
      )`);
      await dbRun(db, `CREATE TABLE IF NOT EXISTS idea_weekly_tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        week_key TEXT NOT NULL,
        owner_name TEXT NOT NULL,
        auth_username TEXT DEFAULT '',
        accounts_json TEXT NOT NULL DEFAULT '[]',
        quota INTEGER NOT NULL DEFAULT 5,
        status TEXT NOT NULL DEFAULT 'active',
        submitted_count INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        locked_at INTEGER DEFAULT 0,
        UNIQUE(week_key, owner_name)
      )`);
      await dbRun(db, `CREATE TABLE IF NOT EXISTS idea_weekly_results (
        week_key TEXT NOT NULL,
        idea_id INTEGER NOT NULL,
        locked_like_count INTEGER NOT NULL,
        tier TEXT NOT NULL,
        locked_at INTEGER NOT NULL,
        PRIMARY KEY(week_key, idea_id)
      )`);
      await dbRun(db, `CREATE TABLE IF NOT EXISTS idea_weekly_leaderboard (
        week_key TEXT NOT NULL,
        owner_name TEXT NOT NULL,
        rank INTEGER NOT NULL,
        total_likes INTEGER NOT NULL,
        tier_hang INTEGER NOT NULL,
        tier_top INTEGER NOT NULL,
        tier_human INTEGER NOT NULL,
        tier_npc INTEGER NOT NULL,
        submission_count INTEGER NOT NULL,
        excellent INTEGER NOT NULL,
        locked_at INTEGER NOT NULL,
        PRIMARY KEY(week_key, owner_name)
      )`);
      await dbRun(db, `CREATE INDEX IF NOT EXISTS idx_ideas_weekly ON ideas(entry_type, week_key, owner_name)`);
    } finally {
      db.close();
    }
  })();

  async function readUsers() {
    if (!fs.existsSync(authDbPath)) return [];
    const db = getAuthDb();
    try {
      return await dbAll(db, `SELECT username,display_name,real_name,role FROM users
        WHERE active=1 AND COALESCE(is_on_job,1)=1`);
    } finally {
      db.close();
    }
  }

  function matchOwner(owner, users) {
    const target = String(owner || '').trim().toLocaleLowerCase('zh-CN');
    return users.find(user => [user.username, user.display_name, user.real_name]
      .some(value => String(value || '').trim().toLocaleLowerCase('zh-CN') === target));
  }

  async function syncRosterSource(forceStatus) {
    let parsed;
    let error;
    let sourceLabel = rosterUrl;
    try {
      if (fs.existsSync(rosterFile)) {
        const workbook = XLSX.readFile(rosterFile, { cellDates: false });
        const rows = workbook.SheetNames.flatMap(name =>
          XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, defval: '' })
        );
        const tableText = rows.map(row => row.map(cell => String(cell || '').trim()).join(' | ')).join('\n');
        parsed = parseOwnerRoster(tableText);
        sourceLabel = rosterFile;
      } else {
        const result = await runPython('feishu_reader.py', 'read', { url: rosterUrl }, 120);
        const text = String(result && (result.text || result.content) || '').trim();
        if (!result || result.error || !text) throw new Error(result && (result.error || result.message) || '飞书文档没有返回正文');
        parsed = parseOwnerRoster(text);
      }
    } catch (e) {
      error = e;
    }

    const db = getDb();
    try {
      if (parsed) {
        const now = Math.floor(Date.now() / 1000);
        await dbRun(db, `INSERT INTO idea_weekly_roster_source
          (id,source_url,roster_json,sync_status,sync_error,synced_at)
          VALUES (1,?,?,?,?,?)
          ON CONFLICT(id) DO UPDATE SET source_url=excluded.source_url,roster_json=excluded.roster_json,
          sync_status=excluded.sync_status,sync_error='',synced_at=excluded.synced_at`,
        [sourceLabel, JSON.stringify(parsed), forceStatus || 'synced', '', now]);
        return { ok: true, source_url: sourceLabel, synced_at: now, owner_count: Object.keys(parsed.owners).length };
      }
      const previous = await dbGet(db, 'SELECT * FROM idea_weekly_roster_source WHERE id=1');
      const status = previous && Object.keys(safeJson(previous.roster_json, {}).owners || {}).length ? 'stale' : 'error';
      if (previous) {
        await dbRun(db, `UPDATE idea_weekly_roster_source SET sync_status=?,sync_error=? WHERE id=1`,
          [status, error.message || String(error)]);
      } else {
        await dbRun(db, `INSERT INTO idea_weekly_roster_source
          (id,source_url,roster_json,sync_status,sync_error,synced_at) VALUES (1,?,'{}','error',?,0)`,
        [rosterUrl, error.message || String(error)]);
      }
      return { ok: false, status, error: error.message || String(error), using_snapshot: status === 'stale' };
    } finally {
      db.close();
    }
  }

  async function ideasWithLikes(db, key) {
    return dbAll(db, `SELECT i.*,COUNT(f.user_name) AS like_count
      FROM ideas i LEFT JOIN idea_favorites f ON f.idea_id=i.id
      WHERE i.entry_type='weekly' AND i.week_key=?
      GROUP BY i.id ORDER BY i.created_at ASC,i.id ASC`, [key]);
  }

  async function lockWeek(db, key) {
    const tasks = await dbAll(db, 'SELECT * FROM idea_weekly_tasks WHERE week_key=?', [key]);
    if (!tasks.length || tasks.every(task => Number(task.locked_at || 0) > 0)) return;
    const now = Math.floor(Date.now() / 1000);
    const ideas = await ideasWithLikes(db, key);
    const tiered = assignIdeaTiers(ideas);
    const leaderboard = buildLeaderboard(tiered, tasks);
    for (const idea of tiered) {
      await dbRun(db, `INSERT OR REPLACE INTO idea_weekly_results
        (week_key,idea_id,locked_like_count,tier,locked_at) VALUES (?,?,?,?,?)`,
      [key, idea.id, idea.like_count, idea.tier, now]);
    }
    for (const row of leaderboard) {
      await dbRun(db, `INSERT OR REPLACE INTO idea_weekly_leaderboard
        (week_key,owner_name,rank,total_likes,tier_hang,tier_top,tier_human,tier_npc,submission_count,excellent,locked_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [key, row.owner_name, row.rank, row.total_likes, row.tier_hang, row.tier_top, row.tier_human,
        row.tier_npc, row.submission_count, row.excellent ? 1 : 0, now]);
    }
    for (const task of tasks) {
      const count = ideas.filter(idea => idea.weekly_task_id === task.id).length;
      await dbRun(db, `UPDATE idea_weekly_tasks SET submitted_count=?,status=?,locked_at=? WHERE id=?`,
        [count, count >= Number(task.quota || 5) ? 'completed' : 'incomplete', now, task.id]);
    }
  }

  async function reconcileCurrentWeekIdeas(db, key) {
    const weekStartAt = Math.floor(new Date(`${key}T00:00:00+08:00`).getTime() / 1000);
    const tasks = await dbAll(db, `SELECT * FROM idea_weekly_tasks
      WHERE week_key=? AND COALESCE(auth_username,'')<>''`, [key]);
    for (const task of tasks) {
      await dbRun(db, `UPDATE ideas
        SET entry_type='weekly',week_key=?,owner_name=?,weekly_task_id=?
        WHERE entry_type='general' AND created_at>=? AND user_name=?`,
      [key, task.owner_name, task.id, weekStartAt, task.auth_username]);
      const count = await dbGet(db, `SELECT COUNT(*) AS count FROM ideas
        WHERE weekly_task_id=? AND entry_type='weekly'`, [task.id]);
      const submitted = Number(count && count.count || 0);
      await dbRun(db, `UPDATE idea_weekly_tasks SET submitted_count=?,status=? WHERE id=?`,
        [submitted, submitted >= Number(task.quota || 5) ? 'completed' : 'active', task.id]);
    }
  }

  async function ensureCurrentWeekOnce() {
    await ready;
    const current = weekKey();
    let db = getDb();
    try {
      const prior = await dbAll(db, `SELECT DISTINCT week_key FROM idea_weekly_tasks
        WHERE week_key<? AND COALESCE(locked_at,0)=0 ORDER BY week_key`, [current]);
      for (const row of prior) await lockWeek(db, row.week_key);
      const existing = await dbGet(db, 'SELECT id FROM idea_weekly_tasks WHERE week_key=? LIMIT 1', [current]);
      if (existing) {
        await reconcileCurrentWeekIdeas(db, current);
        return current;
      }
    } finally {
      db.close();
    }

    await syncRosterSource('synced');
    db = getDb();
    try {
      const source = await dbGet(db, 'SELECT * FROM idea_weekly_roster_source WHERE id=1');
      const roster = safeJson(source && source.roster_json, {});
      if (!roster.owners || !Object.keys(roster.owners).length) return current;
      const users = await readUsers();
      const now = Math.floor(Date.now() / 1000);
      for (const [owner, accounts] of Object.entries(roster.owners)) {
        const user = matchOwner(owner, users);
        await dbRun(db, `INSERT OR IGNORE INTO idea_weekly_tasks
          (week_key,owner_name,auth_username,accounts_json,quota,status,submitted_count,created_at)
          VALUES (?,?,?,?,5,?,0,?)`,
        [current, owner, user ? user.username : '', JSON.stringify(accounts), user ? 'active' : 'unbound', now]);
      }
      await reconcileCurrentWeekIdeas(db, current);
      return current;
    } finally {
      db.close();
    }
  }

  let ensureCurrentWeekPromise = null;
  function ensureCurrentWeek() {
    if (ensureCurrentWeekPromise) return ensureCurrentWeekPromise;
    const promise = ensureCurrentWeekOnce().finally(() => {
      if (ensureCurrentWeekPromise === promise) ensureCurrentWeekPromise = null;
    });
    ensureCurrentWeekPromise = promise;
    return promise;
  }

  async function findMyTask(db, auth, key) {
    const username = String(auth && auth.username || '').trim();
    const names = [username, auth && auth.display_name, auth && auth.real_name]
      .map(value => String(value || '').trim()).filter(Boolean);
    const tasks = await dbAll(db, 'SELECT * FROM idea_weekly_tasks WHERE week_key=?', [key]);
    return tasks.find(task => task.auth_username === username || names.includes(task.owner_name));
  }

  async function taskRowsWithCounts(db, key) {
    const rows = await dbAll(db, `SELECT t.*,
      (SELECT COUNT(*) FROM ideas i WHERE i.weekly_task_id=t.id AND i.entry_type='weekly') AS actual_count
      FROM idea_weekly_tasks t WHERE t.week_key=? ORDER BY t.owner_name`, [key]);
    return rows.map(row => {
      const count = Number(row.actual_count || 0);
      return {
        ...row,
        accounts: safeJson(row.accounts_json, []),
        submitted_count: count,
        extra_count: Math.max(0, count - Number(row.quota || 5)),
        completed: count >= Number(row.quota || 5)
      };
    });
  }

  async function getLeaderboard(db, key, current) {
    if (key !== current) {
      const locked = await dbAll(db, 'SELECT * FROM idea_weekly_leaderboard WHERE week_key=? ORDER BY rank', [key]);
      if (locked.length) return locked.map(row => ({
        ...row,
        excellent: !!row.excellent,
        completed: Number(row.submission_count || 0) >= 5,
        quota: 5,
        locked: true
      }));
    }
    const tasks = await taskRowsWithCounts(db, key);
    const ideas = await ideasWithLikes(db, key);
    return buildLeaderboard(ideas, tasks).map(row => ({ ...row, locked: false }));
  }

  async function execute(cb, operation) {
    try {
      await ready;
      cb(await operation());
    } catch (e) {
      logger.error(e);
      cb({ error: e.message || String(e), code: e.code || '' });
    }
  }

  return {
    '/api/ideas/list': function(body, cb) {
      execute(cb, async () => {
        const auth = body._auth || {};
        const currentUser = String(auth.username || '');
        const current = await ensureCurrentWeek();
        const db = getDb();
        try {
          const rows = await dbAll(db, 'SELECT * FROM ideas ORDER BY created_at DESC,id DESC');
          if (!rows.length) return { ideas: [], current_week: current };
          const ids = rows.map(row => row.id);
          const placeholders = ids.map(() => '?').join(',');
          const comments = await dbAll(db, `SELECT * FROM idea_comments WHERE idea_id IN (${placeholders}) ORDER BY created_at,id`, ids);
          const favorites = await dbAll(db, `SELECT idea_id,user_name FROM idea_favorites WHERE idea_id IN (${placeholders})`, ids);
          const results = await dbAll(db, `SELECT * FROM idea_weekly_results WHERE idea_id IN (${placeholders})`, ids);
          const commentMap = {};
          const counts = {};
          const mine = {};
          const resultMap = {};
          comments.forEach(comment => (commentMap[comment.idea_id] ||= []).push(comment));
          favorites.forEach(row => {
            counts[row.idea_id] = (counts[row.idea_id] || 0) + 1;
            if (row.user_name === currentUser) mine[row.idea_id] = true;
          });
          results.forEach(row => { resultMap[row.idea_id] = row; });
          const currentWeekly = rows.filter(row => row.entry_type === 'weekly' && row.week_key === current)
            .map(row => ({ ...row, like_count: counts[row.id] || 0 }));
          const tierMap = {};
          assignIdeaTiers(currentWeekly).forEach(row => { tierMap[row.id] = row; });
          const ideas = rows.map(source => {
            const idea = {
              ...source,
              tags: safeJson(source.tags, []),
              comments: commentMap[source.id] || [],
              favorite_count: counts[source.id] || 0,
              current_like_count: counts[source.id] || 0,
              is_favorited: !!mine[source.id],
              is_mine: source.user_name === currentUser
            };
            if (source.entry_type === 'weekly') {
              const locked = resultMap[source.id];
              idea.tier = source.week_key === current ? (tierMap[source.id] && tierMap[source.id].tier || 'NPC') : (locked && locked.tier || 'NPC');
              idea.locked_like_count = locked ? Number(locked.locked_like_count || 0) : null;
              idea.is_locked = source.week_key !== current;
              idea.display_user_name = source.owner_name || source.user_name;
            } else {
              idea.display_user_name = source.user_name;
            }
            return idea;
          });
          return { ideas, current_week: current };
        } finally {
          db.close();
        }
      });
    },

    '/api/ideas/add': function(body, cb) {
      execute(cb, async () => {
        const auth = body._auth || {};
        const userName = String(auth.username || '');
        const videoUrl = String(body.video_url || '').trim();
        if (!userName || !videoUrl) throw new Error('缺少登录身份或素材链接');
        const requestedWeekly = body.weekly_task === true || body.entry_type === 'weekly';
        const current = await ensureCurrentWeek();
        const db = getDb();
        try {
          const task = await findMyTask(db, auth, current);
          const isWeekly = Boolean(task);
          let targetAccount = '';
          if (requestedWeekly && (!task || !task.auth_username)) {
            throw new Error('本周负责人任务尚未绑定到你的登录账号，请联系管理员');
          }
          if (task) {
            targetAccount = String(body.target_account || '').trim();
            const accounts = safeJson(task.accounts_json, []);
            if (targetAccount && !accounts.includes(targetAccount)) throw new Error('不能提交到非本人负责的账号');
          }
          const entryType = isWeekly ? 'weekly' : 'general';
          const entryWeek = isWeekly ? current : '';
          const sourceKey = sourceIdentityKey(videoUrl);
          const duplicateWindowSeconds = Math.max(60, Number(process.env.IDEA_DUPLICATE_WINDOW_SECONDS || 1800));
          const recentIdeas = await dbAll(db, `SELECT id,video_url FROM ideas
            WHERE user_name=? AND entry_type=? AND week_key=? AND created_at>=?
            ORDER BY id DESC`,
          [userName, entryType, entryWeek, Math.floor(Date.now() / 1000) - duplicateWindowSeconds]);
          const duplicate = recentIdeas.find(idea => sourceIdentityKey(idea.video_url) === sourceKey);
          if (duplicate) {
            return { id: duplicate.id, entry_type: entryType, week_key: entryWeek, duplicate: true };
          }
          const result = await dbRun(db, `INSERT INTO ideas
            (user_name,platform,video_url,video_title,summary,tags,note,category,entry_type,week_key,target_account,owner_name,weekly_task_id)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          [userName, body.platform || '', videoUrl, body.video_title || '', body.summary || '',
            JSON.stringify(Array.isArray(body.tags) ? body.tags : []), body.note || '',
            Object.prototype.hasOwnProperty.call(body, 'category') ? normalizeIdeaCategory(body.category) : inferIdeaCategory(body),
            entryType, entryWeek, targetAccount,
            task ? task.owner_name : '', task ? task.id : null]);
          if (task) {
            const count = await dbGet(db, `SELECT COUNT(*) AS count FROM ideas WHERE weekly_task_id=?`, [task.id]);
            await dbRun(db, `UPDATE idea_weekly_tasks SET submitted_count=?,status=? WHERE id=?`,
              [Number(count.count || 0), Number(count.count || 0) >= 5 ? 'completed' : 'active', task.id]);
          }
          return { id: result.lastID, entry_type: entryType, week_key: entryWeek, duplicate: false };
        } finally {
          db.close();
        }
      });
    },

    '/api/ideas/update': function(body, cb) {
      execute(cb, async () => {
        const auth = body._auth || {};
        const db = getDb();
        try {
          const idea = await dbGet(db, 'SELECT * FROM ideas WHERE id=?', [Number(body.id || 0)]);
          if (!idea) throw new Error('创意不存在');
          if (!isAdmin(auth) && idea.user_name !== auth.username) throw new Error('不能修改他人的创意');
          if (!isAdmin(auth) && idea.entry_type === 'weekly' && idea.week_key !== weekKey()) throw new Error('历史周任务已锁定，不能修改');
          const category = Object.prototype.hasOwnProperty.call(body, 'category')
            ? normalizeIdeaCategory(body.category)
            : (IDEA_CATEGORIES.has(idea.category) ? idea.category : inferIdeaCategory(idea));
          const result = await dbRun(db, `UPDATE ideas SET platform=?,video_url=?,video_title=?,summary=?,tags=?,note=?,category=? WHERE id=?`,
            [body.platform || '', body.video_url || '', body.video_title || '', body.summary || '',
              JSON.stringify(Array.isArray(body.tags) ? body.tags : []), body.note || '', category, idea.id]);
          return { updated: result.changes };
        } finally { db.close(); }
      });
    },

    '/api/ideas/delete': function(body, cb) {
      execute(cb, async () => {
        const auth = body._auth || {};
        const db = getDb();
        try {
          const idea = await dbGet(db, 'SELECT * FROM ideas WHERE id=?', [Number(body.id || 0)]);
          if (!idea) return { deleted: 0 };
          if (!isAdmin(auth) && idea.user_name !== auth.username) throw new Error('不能删除他人的创意');
          if (!isAdmin(auth) && idea.entry_type === 'weekly' && idea.week_key !== weekKey()) throw new Error('历史周任务已锁定，不能删除');
          await dbRun(db, 'DELETE FROM idea_comments WHERE idea_id=?', [idea.id]);
          await dbRun(db, 'DELETE FROM idea_favorites WHERE idea_id=?', [idea.id]);
          const result = await dbRun(db, 'DELETE FROM ideas WHERE id=?', [idea.id]);
          if (idea.weekly_task_id) {
            const count = await dbGet(db, 'SELECT COUNT(*) AS count FROM ideas WHERE weekly_task_id=?', [idea.weekly_task_id]);
            await dbRun(db, `UPDATE idea_weekly_tasks SET submitted_count=?,status=? WHERE id=?`,
              [Number(count.count || 0), Number(count.count || 0) >= 5 ? 'completed' : 'active', idea.weekly_task_id]);
          }
          return { deleted: result.changes };
        } finally { db.close(); }
      });
    },

    '/api/ideas/comment/add': function(body, cb) {
      execute(cb, async () => {
        const ideaId = Number(body.idea_id || body.ideaId || 0);
        const userName = String(body._auth && body._auth.username || '');
        const text = String(body.text || '').trim().slice(0, 80);
        if (!ideaId || !userName || !text) throw new Error('缺少必要字段');
        const db = getDb();
        try {
          if (!await dbGet(db, 'SELECT id FROM ideas WHERE id=?', [ideaId])) throw new Error('创意不存在');
          const result = await dbRun(db, 'INSERT INTO idea_comments (idea_id,user_name,text) VALUES (?,?,?)', [ideaId, userName, text]);
          return { comment: await dbGet(db, 'SELECT * FROM idea_comments WHERE id=?', [result.lastID]) };
        } finally { db.close(); }
      });
    },

    '/api/ideas/comment/delete': function(body, cb) {
      execute(cb, async () => {
        const auth = body._auth || {};
        const db = getDb();
        try {
          const sql = isAdmin(auth) ? 'DELETE FROM idea_comments WHERE id=?' : 'DELETE FROM idea_comments WHERE id=? AND user_name=?';
          const args = isAdmin(auth) ? [Number(body.id || 0)] : [Number(body.id || 0), auth.username || ''];
          const result = await dbRun(db, sql, args);
          return { deleted: result.changes };
        } finally { db.close(); }
      });
    },

    '/api/ideas/favorite/toggle': function(body, cb) {
      execute(cb, async () => {
        const ideaId = Number(body.id || body.idea_id || body.ideaId || 0);
        const userName = String(body._auth && body._auth.username || '');
        const favorite = body.favorite !== false;
        if (!ideaId || !userName) throw new Error('缺少必要字段');
        const db = getDb();
        try {
          const idea = await dbGet(db, 'SELECT id,user_name,entry_type FROM ideas WHERE id=?', [ideaId]);
          if (!idea) throw new Error('创意不存在');
          if (idea.entry_type === 'weekly' && idea.user_name === userName) throw new Error('不能给自己的周任务选题点赞');
          if (favorite) {
            const existing = await dbGet(db, 'SELECT 1 AS found FROM idea_favorites WHERE idea_id=? AND user_name=?', [ideaId, userName]);
            if (existing) throw new Error('每位用户对每条选题只能点赞一次');
            await dbRun(db, 'INSERT INTO idea_favorites (idea_id,user_name) VALUES (?,?)', [ideaId, userName]);
          } else {
            await dbRun(db, 'DELETE FROM idea_favorites WHERE idea_id=? AND user_name=?', [ideaId, userName]);
          }
          const count = await dbGet(db, 'SELECT COUNT(*) AS count FROM idea_favorites WHERE idea_id=?', [ideaId]);
          return { id: ideaId, is_favorited: favorite, favorite_count: Number(count.count || 0) };
        } finally { db.close(); }
      });
    },

    '/api/ideas/click': function(body, cb) {
      execute(cb, async () => {
        const id = Number(body.id || body.idea_id || body.ideaId || 0);
        const db = getDb();
        try {
          const result = await dbRun(db, 'UPDATE ideas SET click_count=COALESCE(click_count,0)+1 WHERE id=?', [id]);
          if (!result.changes) throw new Error('创意不存在');
          const row = await dbGet(db, 'SELECT click_count FROM ideas WHERE id=?', [id]);
          return { id, click_count: Number(row.click_count || 0) };
        } finally { db.close(); }
      });
    },

    '/api/ideas/weekly/overview': function(body, cb) {
      execute(cb, async () => {
        const auth = body._auth || {};
        const current = await ensureCurrentWeek();
        const key = String(body.week_key || current);
        const db = getDb();
        try {
          const tasks = await taskRowsWithCounts(db, key);
          const mine = await findMyTask(db, auth, key);
          const myTask = mine ? tasks.find(task => task.id === mine.id) : null;
          const source = await dbGet(db, 'SELECT * FROM idea_weekly_roster_source WHERE id=1');
          const weeks = await dbAll(db, `SELECT week_key FROM idea_weekly_tasks GROUP BY week_key ORDER BY week_key DESC`);
          return {
            current_week: current,
            selected_week: key,
            locked: key !== current,
            my_task: myTask,
            tasks: tasks.map(task => isAdmin(auth) ? task : {
              owner_name: task.owner_name,
              submitted_count: task.submitted_count,
              quota: task.quota,
              extra_count: task.extra_count,
              completed: task.completed,
              status: task.status
            }),
            weeks: weeks.map(row => row.week_key),
            roster: source ? {
              source_url: source.source_url,
              sync_status: source.sync_status,
              sync_error: isAdmin(auth) ? source.sync_error : '',
              synced_at: source.synced_at
            } : { source_url: rosterUrl, sync_status: 'never', sync_error: '', synced_at: 0 },
            unmatched_owners: isAdmin(auth) ? tasks.filter(task => !task.auth_username).map(task => task.owner_name) : []
          };
        } finally { db.close(); }
      });
    },

    '/api/ideas/weekly/leaderboard': function(body, cb) {
      execute(cb, async () => {
        const current = await ensureCurrentWeek();
        const key = String(body.week_key || current);
        const db = getDb();
        try {
          const rows = await getLeaderboard(db, key, current);
          return { week_key: key, current_week: current, locked: key !== current, rankings: rows };
        } finally { db.close(); }
      });
    },

    '/api/ideas/weekly/roster/sync': function(body, cb) {
      execute(cb, async () => {
        if (!isAdmin(body._auth || {})) throw new Error('仅管理员可以同步负责人名单');
        const result = await syncRosterSource('synced');
        if (!result.ok) throw new Error(result.error || '名单同步失败');
        return { ...result, applies_from_week: 'next' };
      });
    },

    '/api/ideas/source/read': function(body, cb) {
      execute(cb, async () => {
        const page = await readPublicWebPage(body.url);
        if (!page.text && !page.description) throw new Error('网页没有提取到可整理的正文');
        return page;
      });
    },

    '/api/ideas/parse': function(body, cb) {
      const videoUrl = body.url || '';
      if (!videoUrl) { cb({ error: 'url required' }); return; }
      const script = videoUrl.includes('bilibili.com') || videoUrl.includes('b23.tv')
        ? 'transcribe_bilibili.py' : 'transcribe_douyin.py';
      runPython(script, 'parse', { url: videoUrl }, 60).then(cb).catch(e => cb({ error: e.message }));
    }
  };
};
