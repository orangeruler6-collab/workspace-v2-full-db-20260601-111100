'use strict';

const path = require('node:path');
const sqlite3 = require('sqlite3');
const { randomUUID } = require('node:crypto');

// One channel per performance database and year. It only carries a change
// token, never amounts, plan contents, or a user's identity.
const channels = new Map();
function channelFor(root, year) {
  const key = path.resolve(root) + ':' + year;
  if (!channels.has(key)) channels.set(key, { revision: randomUUID(), clients: new Set() });
  return channels.get(key);
}

function notifyKpiSaved(root, month) {
  const channel = channelFor(root, month.slice(0, 4));
  channel.revision = randomUUID();
  for (const client of channel.clients) client();
}

function subscribe(channel, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store, no-transform',
    'X-Accel-Buffering': 'no'
  });
  function close() {
    clearInterval(timer);
    channel.clients.delete(send);
  }
  function write(text) {
    if (res.destroyed || res.writableEnded) return close();
    try { res.write(text); } catch { close(); }
  }
  function send() { write('data: ' + channel.revision + '\n\n'); }
  const timer = setInterval(() => write(': keepalive\n\n'), 20000);
  timer.unref();
  res.once('close', close);
  res.once('error', close);
  channel.clients.add(send);
  // A save could have occurred between the initial read and subscription.
  send();
}

// Only saved plans count. In particular, do not construct the performance
// editor's example plan for a month with no record.
const marginFields = [
  'contentShortVideo', 'contentXgltNonGuaranteed', 'contentMaterialOps',
  'contentXiaohongshu', 'contentInternalProduction', 'brokerageShortVideo',
  'brokerageCreatorEco', 'callNetAdminGrossMargin'
];
const present = value => value != null && !(typeof value === 'string' && value.trim() === '');
const numeric = value => present(value) && (typeof value === 'number' || typeof value === 'string') && Number.isFinite(Number(value));
function yuan(wan) {
  const amount = Math.round(wan * 10000);
  return Number.isSafeInteger(amount) && amount >= 0 ? amount : null;
}

function summarize(plan, month, kpi) {
  if (!plan?.mcn || (plan.month && plan.month !== month)) return null;
  const { head = {}, groups = [] } = plan.mcn;
  if (!head || !Array.isArray(groups)) return null;
  const result = { groups: {} };
  const fields = marginFields.map(key => head[key]).filter(present);
  if (fields.length) {
    result.department = fields.every(numeric) ? yuan(kpi.computeHeadDerived(head).deptGrossMargin) : null;
  }
  // The email's 100-point gross margin is authoritative. Keep a saved zero
  // distinct from a blank, and never fall back to signed orders or actuals.
  const allowed = new Set([...kpi.CONTENT_GROUP_NAMES, ...kpi.BROKERAGE_GROUP_NAMES]);
  const seen = new Set();
  for (const group of groups) {
    const name = String(group?.name || group?.id || '').trim();
    if (!allowed.has(name)) continue;
    const amount = group.grossMarginTarget;
    if (seen.has(name)) result.groups[name] = null;
    else if (present(amount)) {
      result.groups[name] = numeric(amount) && Number(amount) >= 0
        ? yuan(kpi.buildLinearTiers(amount, { zeroLowerBound: true }).t100)
        : null;
    }
    seen.add(name);
  }
  return result;
}

function queryPlans(filename, year) {
  return new Promise((resolve, reject) => {
    const db = new sqlite3.Database(filename, sqlite3.OPEN_READONLY, openError => {
      if (openError) return reject(openError);
      db.configure('busyTimeout', 2500);
      db.all(
        'SELECT month, data_json FROM pm_performance_plans WHERE month BETWEEN ? AND ? ORDER BY month',
        [year + '-01', year + '-12'],
        (error, rows) => db.close(closeError => {
          if (error || closeError) reject(error || closeError);
          else resolve(rows);
        })
      );
    });
  });
}

async function readKpiTargets(runtimeRoot, year) {
  const key = String(year);
  if (!/^[1-9]\d{3}$/.test(key)) throw new Error('年份无效');
  const [rows, kpi] = await Promise.all([
    queryPlans(path.join(runtimeRoot, 'data', 'pm_performance.db'), key),
    import('../../src/modules/pmPerformanceHelpers.mjs')
  ]);
  const months = {};
  for (const row of rows) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(row.month) || row.month.slice(0, 4) !== key) continue;
    const month = Number(row.month.slice(-2));
    try {
      months[month] = summarize(JSON.parse(row.data_json), row.month, kpi);
    } catch {
      months[month] = null;
    }
  }
  return { year: Number(year), months };
}

// The HTTP router checks ops access. Never return the plan, email recipients,
// individual targets, assessment scores or the identity of the last editor.
function createKpiTargetsRoute(root, events = false) {
  return (body, cb) => {
    if (!body?._auth) return cb({ error: '请先登录' });
    if (body._method !== 'GET') return cb({ error: '仅支持读取' });
    if (!/^[1-9]\d{3}$/.test(String(body.year))) return cb({ error: '年份无效' });
    const channel = channelFor(root, body.year);
    if (events) return subscribe(channel, body._res);
    const { revision } = channel;
    readKpiTargets(root, body.year).then(
      result => cb({ ...result, revision }),
      () => cb({ error: '邮件 KPI 读取失败，请稍后重试' })
    );
  };
}

module.exports = { createKpiTargetsRoute, notifyKpiSaved, readKpiTargets };
