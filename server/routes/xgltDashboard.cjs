const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const createLogger = require('../lib/logger.cjs');
const createSqliteAdapter = require('../lib/sqlite.cjs');

const logger = createLogger('routes:xglt-dashboard');
const ERP_API = String(process.env.ERP_API_BASE || 'https://erp.changwankeji.com:8188/api.php').trim();
let ProxyAgent = null;
try { ProxyAgent = require('undici').ProxyAgent; } catch (e) {}
const ERP_PROXY = String(process.env.ERP_AUTH_PROXY || process.env.HTTPS_PROXY || process.env.HTTP_PROXY || '').trim();
const ERP_DISPATCHER = ERP_PROXY && ProxyAgent ? new ProxyAgent(ERP_PROXY) : undefined;
const DEFAULT_SHORTIDS = ['104117013036', '53081117235', '3606824563250156', '110441956273', '2765993596171943'];
const TECH_SHORTIDS = Array.from(new Set(['3293792719348492'].concat(String(process.env.XGLT_TECH_SHORTIDS || '').split(',').map(value => value.trim()).filter(Boolean))));
const ACCOUNT_GROUPS = [
  { id: 'content_six', label: '内容六组', shortids: DEFAULT_SHORTIDS },
  { id: 'tech', label: '技术组', shortids: TECH_SHORTIDS, accounts: ['游戏上升期'] }
];
const ALL_SHORTIDS = Array.from(new Set(DEFAULT_SHORTIDS.concat(TECH_SHORTIDS)));
const AUTO_SYNC_INTERVAL_HOURS = Math.min(24, Math.max(1, Number(process.env.XGLT_AUTO_SYNC_INTERVAL_HOURS) || 6));

function run(db, sql, params) { return new Promise((resolve, reject) => db.run(sql, params || [], function(err) { err ? reject(err) : resolve({ lastID: this.lastID || 0, changes: this.changes || 0 }); })); }
function all(db, sql, params) { return new Promise((resolve, reject) => db.all(sql, params || [], (err, rows) => err ? reject(err) : resolve(rows || []))); }
function get(db, sql, params) { return new Promise((resolve, reject) => db.get(sql, params || [], (err, row) => err ? reject(err) : resolve(row || null))); }
function now() { return Math.floor(Date.now() / 1000); }
function dateText(date) { const pad = value => String(value).padStart(2, '0'); return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`; }
function cleanDate(value) { const text = String(value || ''); return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : ''; }
function monthStart() { const date = new Date(); return dateText(new Date(date.getFullYear(), date.getMonth(), 1)); }
function number(value) { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : 0; }
function accountGroup(value) { return ACCOUNT_GROUPS.find(group => group.id === value) || ACCOUNT_GROUPS[0]; }
function placeholders(values) { return values.map(() => '?').join(','); }
function tokenCandidates(input) {
  const list = Array.isArray(input) ? input : [input];
  const result = [];
  list.forEach(item => {
    const raw = String(item || '').trim();
    if (!raw) return;
    result.push(raw);
    try { result.push(decodeURIComponent(raw)); } catch (e) {}
    try { result.push(Buffer.from(raw.replace(/!/g, '+').replace(/\./g, '/').replace(/:/g, '='), 'base64').toString('utf8').trim()); } catch (e) {}
  });
  return Array.from(new Set(result.filter(Boolean)));
}

module.exports = function createXgltDashboardRoutes(deps) {
  const root = deps.root;
  const dataDir = path.join(root, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const adapter = createSqliteAdapter({ dbPath: path.join(dataDir, 'xglt_dashboard.db'), logger });
  const keyPath = path.join(dataDir, 'xglt-token.key');
  let syncPromise = null;
  let scheduler = null;
  let schedulerRunPromise = null;

  function db() { return adapter.createDb(); }
  function encryptionKey() {
    const configured = String(process.env.XGLT_TOKEN_ENCRYPTION_KEY || '').trim();
    if (configured) return crypto.createHash('sha256').update(configured).digest();
    if (!fs.existsSync(keyPath)) fs.writeFileSync(keyPath, crypto.randomBytes(32), { flag: 'wx', mode: 0o600 });
    return crypto.createHash('sha256').update(fs.readFileSync(keyPath)).digest();
  }
  function encrypt(text) {
    const iv = crypto.randomBytes(12); const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
    const body = Buffer.concat([cipher.update(String(text), 'utf8'), cipher.final()]);
    return [iv, cipher.getAuthTag(), body].map(value => value.toString('base64')).join('.');
  }
  function decrypt(value) {
    const parts = String(value || '').split('.'); if (parts.length !== 3) return '';
    const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(parts[0], 'base64'));
    decipher.setAuthTag(Buffer.from(parts[1], 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(parts[2], 'base64')), decipher.final()]).toString('utf8');
  }

  const schema = [
    `CREATE TABLE IF NOT EXISTS xglt_settings (key TEXT PRIMARY KEY, value TEXT DEFAULT '', updated_at INTEGER DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS xglt_sync_runs (id INTEGER PRIMARY KEY AUTOINCREMENT, start_date TEXT, end_date TEXT, status TEXT, item_count INTEGER DEFAULT 0, ad_cost REAL DEFAULT 0, natural_cost REAL DEFAULT 0, total_cost REAL DEFAULT 0, settled_reward REAL DEFAULT 0, estimated_reward REAL DEFAULT 0, duration_ms INTEGER DEFAULT 0, error TEXT DEFAULT '', created_at INTEGER DEFAULT 0, completed_at INTEGER DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS xglt_videos (item_id TEXT PRIMARY KEY, title TEXT DEFAULT '', nickname TEXT DEFAULT '', shortid TEXT DEFAULT '', mid TEXT DEFAULT '', release_time TEXT DEFAULT '', link TEXT DEFAULT '', first_seen_at INTEGER DEFAULT 0, last_seen_at INTEGER DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS xglt_video_snapshots (id INTEGER PRIMARY KEY AUTOINCREMENT, run_id INTEGER NOT NULL, item_id TEXT NOT NULL, ad_cost REAL DEFAULT 0, natural_cost REAL DEFAULT 0, total_cost REAL DEFAULT 0, settled_reward REAL DEFAULT 0, estimated_reward REAL DEFAULT 0, watch_count INTEGER DEFAULT 0, like_count INTEGER DEFAULT 0, raw_json TEXT DEFAULT '{}', UNIQUE(run_id,item_id))`,
    `CREATE TABLE IF NOT EXISTS xglt_video_latest (item_id TEXT PRIMARY KEY, run_id INTEGER NOT NULL, ad_cost REAL DEFAULT 0, natural_cost REAL DEFAULT 0, total_cost REAL DEFAULT 0, settled_reward REAL DEFAULT 0, estimated_reward REAL DEFAULT 0, watch_count INTEGER DEFAULT 0, like_count INTEGER DEFAULT 0, updated_at INTEGER DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS xglt_period_video_latest (period_start TEXT NOT NULL, period_end TEXT NOT NULL, item_id TEXT NOT NULL, run_id INTEGER NOT NULL, ad_cost REAL DEFAULT 0, natural_cost REAL DEFAULT 0, total_cost REAL DEFAULT 0, settled_reward REAL DEFAULT 0, estimated_reward REAL DEFAULT 0, watch_count INTEGER DEFAULT 0, like_count INTEGER DEFAULT 0, updated_at INTEGER DEFAULT 0, PRIMARY KEY(period_start,period_end,item_id))`,
    `CREATE INDEX IF NOT EXISTS idx_xglt_runs_status_date ON xglt_sync_runs(status, completed_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_xglt_runs_period ON xglt_sync_runs(status, start_date, end_date, completed_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_xglt_snapshots_run_cost ON xglt_video_snapshots(run_id, total_cost DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_xglt_videos_nickname ON xglt_videos(nickname, shortid)`,
    `CREATE INDEX IF NOT EXISTS idx_xglt_period_cost ON xglt_period_video_latest(period_start, period_end, total_cost DESC)`
  ];
  let ready;
  function ensureSchema() {
    if (!ready) ready = (async () => {
      const conn = db();
      for (const sql of schema) await run(conn, sql);
      const migrated = await get(conn, `SELECT value FROM xglt_settings WHERE key='period_schema_migrated_v1'`);
      if (!migrated) {
        await run(conn, `INSERT OR IGNORE INTO xglt_video_latest(item_id,run_id,ad_cost,natural_cost,total_cost,settled_reward,estimated_reward,watch_count,like_count,updated_at)
          SELECT s.item_id,s.run_id,s.ad_cost,s.natural_cost,s.total_cost,s.settled_reward,s.estimated_reward,s.watch_count,s.like_count,?
          FROM xglt_video_snapshots s
          WHERE s.id=(SELECT MAX(s2.id) FROM xglt_video_snapshots s2 WHERE s2.item_id=s.item_id)`, [now()]);
        await run(conn, `INSERT OR IGNORE INTO xglt_period_video_latest(period_start,period_end,item_id,run_id,ad_cost,natural_cost,total_cost,settled_reward,estimated_reward,watch_count,like_count,updated_at)
          SELECT r.start_date,r.end_date,s.item_id,s.run_id,s.ad_cost,s.natural_cost,s.total_cost,s.settled_reward,s.estimated_reward,s.watch_count,s.like_count,?
          FROM xglt_video_snapshots s JOIN xglt_sync_runs r ON r.id=s.run_id
          WHERE r.status='success' AND s.id=(SELECT MAX(s2.id) FROM xglt_video_snapshots s2 JOIN xglt_sync_runs r2 ON r2.id=s2.run_id WHERE s2.item_id=s.item_id AND r2.start_date=r.start_date AND r2.end_date=r.end_date)`, [now()]);
        await run(conn, `INSERT INTO xglt_settings(key,value,updated_at) VALUES('period_schema_migrated_v1','1',?)`, [now()]);
      }
    })();
    return ready;
  }
  async function setting(key) { await ensureSchema(); const row = await get(db(), 'SELECT value FROM xglt_settings WHERE key=?', [key]); return row ? row.value : ''; }
  async function saveSetting(key, value) { await ensureSchema(); await run(db(), `INSERT INTO xglt_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`, [key, value, now()]); }
  async function saveToken(token, expiresAt) { await saveSetting('erp_token', encrypt(token)); await saveSetting('erp_token_expires_at', String(expiresAt || now() + 18 * 3600)); }
  async function storedToken() { const value = await setting('erp_token'); if (!value) return ''; try { return decrypt(value); } catch (e) { return ''; } }
  async function erpRequest(action, token, extra, method) {
    const url = new URL(ERP_API); url.searchParams.set('m', action === 'videoCostList' ? 'openxgltvideoself' : 'openexternapi'); url.searchParams.set('a', action); url.searchParams.set('auth_token', token);
    Object.entries(extra || {}).forEach(([key, value]) => url.searchParams.set(key, String(value)));
    const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 45000);
    try { const options = { method: method || 'POST', signal: controller.signal }; if (ERP_DISPATCHER) options.dispatcher = ERP_DISPATCHER; const response = await fetch(url, options); const payload = await response.json(); if (!response.ok) throw new Error(payload.msg || `ERP HTTP ${response.status}`); return payload; }
    finally { clearTimeout(timer); }
  }
  async function validateAndSaveToken(input) {
    let lastError = 'ERP 授权无效';
    for (const candidate of tokenCandidates(input)) {
      const payload = await erpRequest('getuserinfo', candidate, {}, 'GET').catch(error => ({ code: 500, msg: error.message }));
      if (Number(payload.code) === 200) { await saveToken(candidate, now() + 18 * 3600); return candidate; }
      lastError = payload.msg || lastError;
    }
    throw new Error(lastError);
  }
  async function refreshTokenIfNeeded(force) {
    let token = await storedToken(); if (!token) throw new Error('尚未完成 ERP 授权，请在网页点击“连接 ERP”');
    const expiresAt = Number(await setting('erp_token_expires_at')) || 0;
    if (!force && expiresAt > now() + 2 * 3600) return token;
    const retryAfter = Number(await setting('erp_refresh_retry_after')) || 0;
    if (!force && retryAfter > now()) return token;
    const payload = await erpRequest('refreshtoken', token);
    if (Number(payload.code) !== 200 || !payload.data || !payload.data.auth_token) throw new Error(payload.msg || 'ERP 授权续期失败，请重新扫码');
    try {
      const refreshed = await validateAndSaveToken(payload.data.auth_token);
      await saveToken(refreshed, now() + Math.max(300, Number(payload.data.expire_time) || 18 * 3600));
      await saveSetting('erp_refresh_error', '');
      return refreshed;
    } catch (error) {
      // ERP currently can return an unusable refreshed token. Keep the still-valid
      // original token and let the dashboard request browser-side reauthorization.
      await saveSetting('erp_refresh_error', 'ERP 续期接口返回的 token 无效，请在网页重新授权');
      await saveSetting('erp_refresh_retry_after', String(now() + 3600));
      return token;
    }
  }
  async function fetchAll(token, startDate, endDate) {
    const items = [];
    for (const shortid of ALL_SHORTIDS) {
      let page = 1; let creatorTotal = Infinity; let creatorFetched = 0;
      while (creatorFetched < creatorTotal && page <= 200) {
        const payload = await erpRequest('videoCostList', token, { startdt: startDate, enddt: endDate, shortid, page, limit: 100 });
        if (Number(payload.code) !== 200 || !payload.data) throw new Error(payload.msg || '星广联投接口返回异常');
        const list = Array.isArray(payload.data.list) ? payload.data.list : [];
        items.push(...list); creatorFetched += list.length;
        creatorTotal = number(payload.data.page_info && payload.data.page_info.total);
        if (!list.length || creatorFetched >= creatorTotal) break;
        page += 1;
      }
    }
    const unique = new Map();
    items.forEach(item => {
      const previous = unique.get(String(item.item_id || ''));
      if (!previous || number(item.diff_est_real_time_total_cost) >= number(previous.diff_est_real_time_total_cost)) unique.set(String(item.item_id || ''), item);
    });
    const uniqueItems = Array.from(unique.values()).filter(item => item.item_id);
    const calculatedSum = uniqueItems.reduce((acc, item) => {
      acc.diff_est_real_time_ad_cost += number(item.diff_est_real_time_ad_cost);
      acc.diff_est_real_time_natural_cost += number(item.diff_est_real_time_natural_cost);
      acc.diff_est_real_time_total_cost += number(item.diff_est_real_time_total_cost);
      acc.diff_provider_settled_reward += number(item.diff_provider_settled_reward);
      acc.diff_est_provider_reward += number(item.diff_est_provider_reward);
      return acc;
    }, { diff_est_real_time_ad_cost: 0, diff_est_real_time_natural_cost: 0, diff_est_real_time_total_cost: 0, diff_provider_settled_reward: 0, diff_est_provider_reward: 0 });
    return { items: uniqueItems, sum: calculatedSum, total: uniqueItems.length };
  }
  async function sync(options) {
    if (syncPromise) return syncPromise;
    syncPromise = (async () => {
      await ensureSchema(); const startMs = Date.now(); const conn = db();
      const startDate = cleanDate(options && options.startDate) || monthStart();
      const endDate = cleanDate(options && options.endDate) || dateText(new Date());
      const created = await run(conn, `INSERT INTO xglt_sync_runs(start_date,end_date,status,created_at) VALUES(?,?,'running',?)`, [startDate, endDate, now()]);
      try {
        const token = options && options.token ? await validateAndSaveToken(options.token) : await refreshTokenIfNeeded(false);
        const result = await fetchAll(token, startDate, endDate); const sum = result.sum;
        const latestPeriod = await setting('latest_period_start');
        if (latestPeriod !== startDate) {
          await run(conn, 'DELETE FROM xglt_video_latest');
          await saveSetting('latest_period_start', startDate);
        }
        await run(conn, 'BEGIN IMMEDIATE');
        try {
          for (const item of result.items) {
            await run(conn, `INSERT INTO xglt_videos(item_id,title,nickname,shortid,mid,release_time,link,first_seen_at,last_seen_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(item_id) DO UPDATE SET title=excluded.title,nickname=excluded.nickname,shortid=excluded.shortid,mid=excluded.mid,release_time=CASE WHEN excluded.release_time='' THEN xglt_videos.release_time ELSE excluded.release_time END,link=excluded.link,last_seen_at=excluded.last_seen_at`, [item.item_id, item.title || '', item.nickname || '', item.shortid || '', item.mid || '', item.release_time || '', item.link || '', now(), now()]);
            await run(conn, `INSERT OR REPLACE INTO xglt_video_snapshots(run_id,item_id,ad_cost,natural_cost,total_cost,settled_reward,estimated_reward,watch_count,like_count,raw_json) VALUES(?,?,?,?,?,?,?,?,?,?)`, [created.lastID, item.item_id, number(item.diff_est_real_time_ad_cost), number(item.diff_est_real_time_natural_cost), number(item.diff_est_real_time_total_cost), number(item.diff_provider_settled_reward), number(item.diff_est_provider_reward), number(item.diff_watch_cnt), number(item.diff_like_cnt), JSON.stringify(item)]);
            await run(conn, `INSERT INTO xglt_video_latest(item_id,run_id,ad_cost,natural_cost,total_cost,settled_reward,estimated_reward,watch_count,like_count,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(item_id) DO UPDATE SET run_id=excluded.run_id,ad_cost=excluded.ad_cost,natural_cost=excluded.natural_cost,total_cost=excluded.total_cost,settled_reward=excluded.settled_reward,estimated_reward=excluded.estimated_reward,watch_count=excluded.watch_count,like_count=excluded.like_count,updated_at=excluded.updated_at`, [item.item_id, created.lastID, number(item.diff_est_real_time_ad_cost), number(item.diff_est_real_time_natural_cost), number(item.diff_est_real_time_total_cost), number(item.diff_provider_settled_reward), number(item.diff_est_provider_reward), number(item.diff_watch_cnt), number(item.diff_like_cnt), now()]);
            await run(conn, `INSERT INTO xglt_period_video_latest(period_start,period_end,item_id,run_id,ad_cost,natural_cost,total_cost,settled_reward,estimated_reward,watch_count,like_count,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(period_start,period_end,item_id) DO UPDATE SET run_id=excluded.run_id,ad_cost=excluded.ad_cost,natural_cost=excluded.natural_cost,total_cost=excluded.total_cost,settled_reward=excluded.settled_reward,estimated_reward=excluded.estimated_reward,watch_count=excluded.watch_count,like_count=excluded.like_count,updated_at=excluded.updated_at`, [startDate, endDate, item.item_id, created.lastID, number(item.diff_est_real_time_ad_cost), number(item.diff_est_real_time_natural_cost), number(item.diff_est_real_time_total_cost), number(item.diff_provider_settled_reward), number(item.diff_est_provider_reward), number(item.diff_watch_cnt), number(item.diff_like_cnt), now()]);
          }
          await run(conn, 'COMMIT');
        } catch (error) { await run(conn, 'ROLLBACK').catch(() => {}); throw error; }
        await run(conn, `UPDATE xglt_sync_runs SET status='success',item_count=?,ad_cost=?,natural_cost=?,total_cost=?,settled_reward=?,estimated_reward=?,duration_ms=?,completed_at=? WHERE id=?`, [result.total, number(sum.diff_est_real_time_ad_cost), number(sum.diff_est_real_time_natural_cost), number(sum.diff_est_real_time_total_cost), number(sum.diff_provider_settled_reward), number(sum.diff_est_provider_reward), Date.now() - startMs, now(), created.lastID]);
        return { ok: true, run_id: created.lastID, item_count: result.total, duration_ms: Date.now() - startMs };
      } catch (error) {
        await run(conn, `UPDATE xglt_sync_runs SET status='failed',error=?,duration_ms=?,completed_at=? WHERE id=?`, [String(error.message || error).slice(0, 500), Date.now() - startMs, now(), created.lastID]);
        throw error;
      }
    })().finally(() => { syncPromise = null; });
    return syncPromise;
  }
  async function dashboard(body) {
    await ensureSchema(); const conn = db();
    const selectedStart = cleanDate(body && body.start_date) || monthStart();
    const selectedEnd = cleanDate(body && body.end_date) || dateText(new Date());
    const selectedGroup = accountGroup(String(body && body.account_group || 'content_six'));
    const groupFilter = `v.shortid IN (${placeholders(selectedGroup.shortids)})`;
    const groupParams = selectedGroup.shortids;
    const latest = await get(conn, `SELECT * FROM xglt_sync_runs WHERE status='success' AND start_date=? AND end_date=? ORDER BY completed_at DESC,id DESC LIMIT 1`, [selectedStart, selectedEnd]);
    const hasToken = Boolean(await setting('erp_token')); const expiresAt = Number(await setting('erp_token_expires_at')) || 0;
    const authorized = hasToken && expiresAt > now(); const needsReauth = !authorized || expiresAt < now() + 2 * 3600;
    const availablePeriods = await all(conn, `SELECT start_date,end_date,MAX(completed_at) completed_at FROM xglt_sync_runs WHERE status='success' GROUP BY start_date,end_date ORDER BY end_date DESC,start_date DESC LIMIT 60`);
    const comparison = await all(conn, `SELECT s.period_start start_date,s.period_end end_date,COUNT(*) item_count,SUM(s.total_cost) total_cost,SUM(s.ad_cost) ad_cost,SUM(s.natural_cost) natural_cost,SUM(s.settled_reward) settled_reward,SUM(s.estimated_reward) estimated_reward,SUM(s.watch_count) watch_count,SUM(s.like_count) like_count FROM xglt_period_video_latest s JOIN xglt_videos v ON v.item_id=s.item_id WHERE ${groupFilter} GROUP BY s.period_start,s.period_end ORDER BY s.period_start ASC,s.period_end ASC LIMIT 60`, groupParams);
    const today = dateText(new Date()); const yesterdayDate = new Date(); yesterdayDate.setDate(yesterdayDate.getDate() - 1); const yesterday = dateText(yesterdayDate);
    const yesterdayGrowth = await get(conn, `SELECT COUNT(*) item_count,SUM(CASE WHEN s.total_cost>0 OR s.watch_count<>0 OR s.like_count<>0 THEN 1 ELSE 0 END) active_video_count,SUM(CASE WHEN SUBSTR(v.release_time,1,10)=? THEN 1 ELSE 0 END) published_count,SUM(s.ad_cost) ad_cost,SUM(s.natural_cost) natural_cost,SUM(s.total_cost) total_cost,SUM(s.settled_reward) settled_reward,SUM(s.estimated_reward) estimated_reward,SUM(s.watch_count) watch_count,SUM(s.like_count) like_count,MAX(s.updated_at) updated_at FROM xglt_period_video_latest s JOIN xglt_videos v ON v.item_id=s.item_id WHERE s.period_start=? AND s.period_end=? AND ${groupFilter}`, [yesterday, yesterday, today].concat(groupParams));
    const yesterdayPayload = Object.assign({ date: yesterday, available: Boolean(yesterdayGrowth && yesterdayGrowth.updated_at) }, yesterdayGrowth || {});
    if (!latest) return { authorized, needs_reauth: needsReauth, token_expires_at: expiresAt, account_group: selectedGroup.id, account_groups: ACCOUNT_GROUPS.map(({ id, label, accounts }) => ({ id, label, accounts: accounts || [] })), selected_period: { start_date: selectedStart, end_date: selectedEnd }, available_periods: availablePeriods, comparison, yesterday_growth: yesterdayPayload, latest: null, summary: {}, ranking: [], videos: [], trend: [], creators: [], page_info: { page: 1, page_size: 50, total: 0 } };
    const page = Math.max(1, Number(body && body.page) || 1); const limit = Math.min(100, Math.max(10, Number(body && body.limit) || 50));
    const keyword = String(body && body.keyword || '').trim(); const nickname = String(body && body.nickname || '').trim();
    const activityWhere = `(s.total_cost<>0 OR s.settled_reward<>0 OR s.estimated_reward<>0 OR s.watch_count<>0 OR s.like_count<>0 OR (SUBSTR(v.release_time,1,10)>=? AND SUBSTR(v.release_time,1,10)<=?))`;
    const where = ['s.period_start=?', 's.period_end=?', activityWhere, groupFilter]; const params = [selectedStart, selectedEnd, selectedStart, selectedEnd].concat(groupParams);
    if (keyword) { where.push('(v.title LIKE ? OR v.item_id LIKE ? OR v.nickname LIKE ?)'); params.push(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`); }
    if (nickname) { where.push('v.nickname=?'); params.push(nickname); }
    const count = await get(conn, `SELECT COUNT(*) total FROM xglt_period_video_latest s JOIN xglt_videos v ON v.item_id=s.item_id WHERE ${where.join(' AND ')}`, params);
    const rows = await all(conn, `SELECT v.*,s.ad_cost,s.natural_cost,s.total_cost,s.settled_reward,s.estimated_reward,s.watch_count,s.like_count FROM xglt_period_video_latest s JOIN xglt_videos v ON v.item_id=s.item_id WHERE ${where.join(' AND ')} ORDER BY s.total_cost DESC,s.watch_count DESC LIMIT ? OFFSET ?`, params.concat([limit, (page - 1) * limit]));
    const ranking = await all(conn, `SELECT v.nickname,v.shortid,COUNT(*) video_count,SUM(s.total_cost) total_cost,SUM(s.ad_cost) ad_cost,SUM(s.natural_cost) natural_cost,SUM(s.watch_count) watch_count,SUM(s.like_count) like_count FROM xglt_period_video_latest s JOIN xglt_videos v ON v.item_id=s.item_id WHERE s.period_start=? AND s.period_end=? AND ${activityWhere} AND ${groupFilter} GROUP BY v.shortid,v.nickname ORDER BY total_cost DESC`, [selectedStart, selectedEnd, selectedStart, selectedEnd].concat(groupParams));
    const currentSummary = await get(conn, `SELECT COUNT(*) source_item_count,SUM(CASE WHEN s.total_cost<>0 OR s.settled_reward<>0 OR s.estimated_reward<>0 OR s.watch_count<>0 OR s.like_count<>0 OR (SUBSTR(v.release_time,1,10)>=? AND SUBSTR(v.release_time,1,10)<=?) THEN 1 ELSE 0 END) item_count,SUM(s.ad_cost) ad_cost,SUM(s.natural_cost) natural_cost,SUM(s.total_cost) total_cost,SUM(s.settled_reward) settled_reward,SUM(s.estimated_reward) estimated_reward,SUM(s.watch_count) watch_count,SUM(s.like_count) like_count,SUM(CASE WHEN s.total_cost>0 THEN 1 ELSE 0 END) active_video_count,MAX(s.total_cost) top_video_cost FROM xglt_period_video_latest s JOIN xglt_videos v ON v.item_id=s.item_id WHERE s.period_start=? AND s.period_end=? AND ${groupFilter}`, [selectedStart, selectedEnd, selectedStart, selectedEnd].concat(groupParams));
    const trend = await all(conn, `SELECT id,start_date,end_date,item_count,total_cost,ad_cost,natural_cost,settled_reward,estimated_reward,completed_at FROM xglt_sync_runs WHERE status='success' AND start_date=? AND end_date=? ORDER BY completed_at ASC,id ASC LIMIT 180`, [selectedStart, selectedEnd]);
    return { authorized, needs_reauth: needsReauth, token_expires_at: expiresAt, account_group: selectedGroup.id, account_groups: ACCOUNT_GROUPS.map(({ id, label, accounts }) => ({ id, label, accounts: accounts || [] })), selected_period: { start_date: selectedStart, end_date: selectedEnd }, available_periods: availablePeriods, comparison, yesterday_growth: yesterdayPayload, latest, summary: Object.assign({}, latest, currentSummary || {}), ranking, creators: ranking.map(row => row.nickname), videos: rows, trend, page_info: { page, page_size: limit, total: number(count && count.total) } };
  }

  async function backfill(body) {
    const requested = Math.min(24, Math.max(1, Number(body && body.months) || 12));
    const cursor = new Date(); const results = [];
    for (let offset = requested - 1; offset >= 0; offset -= 1) {
      const start = new Date(cursor.getFullYear(), cursor.getMonth() - offset, 1);
      const end = new Date(start.getFullYear(), start.getMonth() + 1, 0);
      if (end > cursor) end.setTime(cursor.getTime());
      const startDate = dateText(start); const endDate = dateText(end);
      const existing = await get(db(), `SELECT id FROM xglt_sync_runs WHERE status='success' AND start_date=? AND end_date=? LIMIT 1`, [startDate, endDate]);
      if (existing && !(body && body.force)) { results.push({ start_date: startDate, end_date: endDate, skipped: true }); continue; }
      try { results.push(Object.assign({ start_date: startDate, end_date: endDate }, await sync({ startDate, endDate }))); }
      catch (error) { results.push({ start_date: startDate, end_date: endDate, error: error.message }); break; }
    }
    return { ok: results.every(item => !item.error), results };
  }
  function startScheduler() {
    if (scheduler) return;
    const tick = async () => {
      const token = await setting('erp_token');
      if (!token) return;
      const date = new Date(); const todayText = dateText(date);
      const slot = Math.floor(date.getHours() / AUTO_SYNC_INTERVAL_HOURS);
      const autoSyncSlot = `${todayText}-${slot}`;
      if (schedulerRunPromise || await setting('last_auto_sync_slot') === autoSyncSlot) return;
      const yesterday = new Date(date); yesterday.setDate(date.getDate() - 1); const yesterdayText = dateText(yesterday);
      schedulerRunPromise = refreshTokenIfNeeded(false)
        .then(() => sync({}))
        .then(() => sync({ startDate: yesterdayText, endDate: todayText }))
        .then(() => saveSetting('last_auto_sync_slot', autoSyncSlot))
        .catch(error => logger.warn(`auto sync failed (every ${AUTO_SYNC_INTERVAL_HOURS}h)`, error.message))
        .finally(() => { schedulerRunPromise = null; });
    };
    tick().catch(error => logger.warn('auto sync scheduler tick failed', error.message));
    scheduler = setInterval(tick, 5 * 60 * 1000);
    if (scheduler.unref) scheduler.unref();
  }

  return {
    '/api/xglt/dashboard': (body, cb) => dashboard(body).then(cb).catch(error => cb({ error: error.message })),
    '/api/xglt/sync': (body, cb) => sync({ startDate: body.start_date, endDate: body.end_date }).then(cb).catch(error => cb({ error: error.message })),
    '/api/xglt/backfill': (body, cb) => backfill(body).then(cb).catch(error => cb({ error: error.message })),
    '/api/xglt/auth-status': (body, cb) => Promise.all([setting('erp_token'), setting('erp_token_expires_at'), setting('erp_refresh_error')]).then(([token, expires, refreshError]) => cb({ authorized: Boolean(token) && Number(expires) > now(), needs_reauth: !token || Number(expires) < now() + 2 * 3600, expires_at: Number(expires) || 0, refresh_error: refreshError || '' })).catch(error => cb({ error: error.message })),
    _captureAuthorization: input => sync({ token: input }),
    _sync: sync,
    _startScheduler: startScheduler,
    _defaultShortids: ALL_SHORTIDS
  };
};
