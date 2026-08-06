const SOURCE_URL = 'https://doc.weixin.qq.com/sheet/e3_AVoAVQYyADkCNAYtGimktRKKhO68C?scode=ABQA4wclAAsbcKq9xnAVoAVQYyADk&tab=5g9mo2';

const PASSED_STATUS = '\u901a\u8fc7';
const UNKNOWN_GROUP = '\u672a\u5206\u7ec4';
const UNKNOWN_ACCOUNT = '\u672a\u53d1\u5e03\u8d26\u53f7';

function num(value) {
  const text = String(value || '').replace(/[,\s%\u5143]/g, '');
  const matched = text.match(/-?\d+(?:\.\d+)?/);
  return matched ? Number(matched[0]) || 0 : 0;
}

function normalized(value) {
  return String(value || '').replace(/\s+/g, '').trim();
}

function markdownRows(text) {
  return String(text || '').split(/\r?\n/)
    .filter(line => /^\|/.test(line) && !/^\|---/.test(line))
    .map(line => line.split('|').slice(1, -1).map(value => value.trim()));
}

function columnIndex(headers, names) {
  const map = new Map(headers.map((header, index) => [normalized(header), index]));
  for (const name of names) {
    const index = map.get(normalized(name));
    if (index !== undefined) return index;
  }
  return -1;
}

function cell(row, index) {
  return index >= 0 ? String(row[index] || '').trim() : '';
}

function markdownLink(value) {
  return (String(value || '').match(/\((https?:[^)]+)\)/) || [])[1] || '';
}

function groupKey(value) {
  const text = String(value || '').trim();
  const match = text.match(/^\u5185\u5bb9([\u4e00\u4e8c\u4e09\u56db\u4e94\u516d1-6])\u7ec4$/);
  if (!match) return text;
  const numbers = { '1': '\u4e00', '2': '\u4e8c', '3': '\u4e09', '4': '\u56db', '5': '\u4e94', '6': '\u516d' };
  return `${numbers[match[1]] || match[1]}\u7ec4`;
}

function parsePlans(rows) {
  const headerIndex = rows.findIndex(row => {
    const headers = row.map(normalized);
    return headers.includes('\u7ec4\u522b') && headers.includes('\u8ba4\u9886\u5408\u8ba1');
  });
  if (headerIndex < 0) return { planned: 600, claimed: 0, groupPlans: new Map() };

  const headers = rows[headerIndex];
  const groupColumn = columnIndex(headers, ['\u7ec4\u522b']);
  const claimedColumn = columnIndex(headers, ['\u8ba4\u9886\u5408\u8ba1']);
  const groupPlans = new Map();
  for (const row of rows.slice(headerIndex + 1)) {
    const rawGroup = cell(row, groupColumn);
    if (!rawGroup || rawGroup === '\u603b\u8ba1' || rawGroup === '\u5408\u8ba1') break;
    const group = groupKey(rawGroup);
    const plan = num(cell(row, claimedColumn));
    if (!group || !plan) continue;
    groupPlans.set(group, (groupPlans.get(group) || 0) + plan);
  }
  const claimed = Array.from(groupPlans.values()).reduce((sum, value) => sum + value, 0);
  return { planned: 600, claimed, groupPlans };
}

function parseDocument(text) {
  const rows = markdownRows(text);
  const plans = parsePlans(rows);
  const headerIndex = rows.findIndex(row => {
    const headers = row.map(normalized);
    return headers.includes('\u5468\u671f') && headers.includes('\u5e8f\u53f7') && headers.includes('GMV\u7edf\u8ba1');
  });
  if (headerIndex < 0) return Object.assign({ items: [] }, plans);

  const headers = rows[headerIndex];
  const columns = {
    period: columnIndex(headers, ['\u5468\u671f']),
    no: columnIndex(headers, ['\u5e8f\u53f7']),
    direction: columnIndex(headers, ['\u65b9\u5411']),
    group: columnIndex(headers, ['\u7ec4\u522b']),
    maker: columnIndex(headers, ['\u5236\u4f5c\u4eba']),
    title: columnIndex(headers, ['\u53d1\u5e03\u6587\u6848']),
    auditStatus: columnIndex(headers, ['\u89c6\u9891\u5ba1\u6838']),
    feedback: columnIndex(headers, ['\u89c6\u9891\u53cd\u9988\u5efa\u8bae']),
    account: columnIndex(headers, ['\u53d1\u5e03\u8d26\u53f7']),
    link: columnIndex(headers, ['\u53d1\u5e03\u94fe\u63a5']),
    plays: columnIndex(headers, ['\u64ad\u653e\u91cf']),
    gmv: columnIndex(headers, ['GMV\u7edf\u8ba1']),
    settlement: columnIndex(headers, ['\u7ed3\u7b97\u91d1\u989d\uff08\u5236\u4f5c\u65b9\uff09', '\u7ed3\u7b97\u91d1\u989d'])
  };

  const items = rows.slice(headerIndex + 1)
    .filter(row => /^\d+(?:\.\d+)?$/.test(cell(row, columns.period)) && /^\d+$/.test(cell(row, columns.no)))
    .map(row => {
      const gmv = num(cell(row, columns.gmv));
      const settlement = num(cell(row, columns.settlement));
      return {
        period: cell(row, columns.period),
        no: cell(row, columns.no),
        direction: cell(row, columns.direction),
        group: groupKey(cell(row, columns.group)) || UNKNOWN_GROUP,
        maker: cell(row, columns.maker),
        title: cell(row, columns.title),
        audit_status: cell(row, columns.auditStatus),
        feedback: cell(row, columns.feedback),
        account: cell(row, columns.account) || UNKNOWN_ACCOUNT,
        link: markdownLink(cell(row, columns.link)),
        plays: num(cell(row, columns.plays)),
        gmv,
        settlement: settlement || gmv * 0.05
      };
    });
  return Object.assign({ items }, plans);
}

function createBucket(key, label) {
  return { [key]: label, count: 0, passed: 0, pending: 0, plays: 0, gmv: 0, settlement: 0 };
}

function aggregate(items, key, fallback, groupPlans) {
  const values = new Map();
  for (const item of items) {
    const label = String(item[key] || fallback).trim() || fallback;
    const bucket = values.get(label) || createBucket(key, label);
    bucket.count += 1;
    bucket.passed += item.audit_status === PASSED_STATUS ? 1 : 0;
    bucket.plays += item.plays;
    bucket.gmv += item.gmv;
    bucket.settlement += item.settlement;
    values.set(label, bucket);
  }
  return Array.from(values.values()).map(bucket => Object.assign(bucket, {
    planned: key === 'group' ? Number(groupPlans && groupPlans.get(bucket.group) || 0) : 0,
    pending: Math.max(0, bucket.count - bucket.passed),
    audit_rate: bucket.count ? Math.round(bucket.passed / bucket.count * 1000) / 10 : 0
  })).map(bucket => Object.assign(bucket, {
    remaining: bucket.planned ? Math.max(0, bucket.planned - bucket.passed) : bucket.pending,
    completion_rate: bucket.planned
      ? Math.round(bucket.passed / bucket.planned * 1000) / 10
      : bucket.audit_rate
  }));
}

function dashboard(items, updatedAt, error, planMeta) {
  const planned = Number(planMeta && planMeta.planned) || 600;
  const claimed = Number(planMeta && planMeta.claimed) || 0;
  const groupPlans = planMeta && planMeta.groupPlans || new Map();
  const groups = aggregate(items, 'group', UNKNOWN_GROUP, groupPlans)
    .sort((a, b) => b.gmv - a.gmv || b.settlement - a.settlement || b.count - a.count);
  const periods = aggregate(items, 'period', '\u672a\u6807\u6ce8\u5468\u671f')
    .sort((a, b) => Number(a.period) - Number(b.period));
  const accounts = aggregate(items, 'account', UNKNOWN_ACCOUNT)
    .sort((a, b) => b.gmv - a.gmv || b.plays - a.plays || b.settlement - a.settlement)
    .slice(0, 12);
  const completed = items.filter(item => item.audit_status === PASSED_STATUS).length;
  const gmv = items.reduce((sum, item) => sum + item.gmv, 0);
  const settlement = items.reduce((sum, item) => sum + item.settlement, 0);

  return {
    source_url: SOURCE_URL,
    updated_at: updatedAt || 0,
    error: error || '',
    summary: {
      planned,
      claimed,
      claimed_rate: planned ? Math.round(claimed / planned * 1000) / 10 : 0,
      planned_production_fee: 49800,
      gmv_pool_target: 100000,
      gmv_rate: 0.05,
      count: items.length,
      gap: Math.max(0, planned - items.length),
      completed,
      execution_rate: planned ? Math.round(items.length / planned * 1000) / 10 : 0,
      completion_rate: planned ? Math.round(completed / planned * 1000) / 10 : 0,
      audit_rate: items.length ? Math.round(completed / items.length * 1000) / 10 : 0,
      gmv,
      settlement
    },
    periods,
    groups,
    account_rankings: accounts,
    items: items.slice().sort((a, b) => b.gmv - a.gmv || b.plays - a.plays || b.settlement - a.settlement).slice(0, 100)
  };
}

module.exports = function(deps) {
  let latest = dashboard([], 0, '\u7b49\u5f85\u9996\u6b21\u4f01\u5fae\u56de\u8bfb');
  let syncing = null;
  let timer = null;

  async function sync() {
    if (syncing) return syncing;
    syncing = deps.runPython('wecom_profit.py', 'read_document', { url: SOURCE_URL }, 240)
      .then(result => {
        if (!result || result.error || !result.text) {
          throw new Error(result && (result.error || result.msg) || '\u4f01\u5fae\u6587\u6863\u8bfb\u53d6\u5931\u8d25');
        }
        const parsed = parseDocument(result.text);
        latest = dashboard(parsed.items, Date.now(), '', parsed);
        return latest;
      })
      .catch(error => {
        latest = dashboard(latest.items || [], latest.updated_at, error.message);
        return latest;
      })
      .finally(() => { syncing = null; });
    return syncing;
  }

  return {
    '/api/delivery/dashboard': (body, cb) => cb(latest),
    '/api/delivery/sync': (body, cb) => sync().then(cb),
    _startScheduler: () => {
      if (timer) return;
      sync();
      timer = setInterval(sync, 6 * 60 * 60 * 1000);
      if (timer.unref) timer.unref();
    }
  };
};
