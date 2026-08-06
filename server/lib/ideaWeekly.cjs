const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;

function beijingParts(input) {
  const date = input instanceof Date ? input : new Date(input === undefined ? Date.now() : input);
  const shifted = new Date(date.getTime() + BEIJING_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
    weekday: shifted.getUTCDay()
  };
}

function formatDate(year, month, day) {
  return [
    String(year).padStart(4, '0'),
    String(month + 1).padStart(2, '0'),
    String(day).padStart(2, '0')
  ].join('-');
}

function weekKey(input) {
  const parts = beijingParts(input);
  const mondayOffset = (parts.weekday + 6) % 7;
  const mondayUtc = Date.UTC(parts.year, parts.month, parts.day - mondayOffset);
  const monday = new Date(mondayUtc);
  return formatDate(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate());
}

function weekStartSeconds(key) {
  const match = String(key || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return 0;
  return Math.floor((Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) - BEIJING_OFFSET_MS) / 1000);
}

function nextWeekKey(key) {
  const start = weekStartSeconds(key);
  return start ? weekKey((start + 7 * 86400) * 1000) : '';
}

function normalizeCell(value) {
  return String(value || '')
    .replace(/\u00a0/g, ' ')
    .replace(/^[\s|,，、;；:：]+|[\s|,，、;；:：]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitCells(line) {
  const raw = String(line || '').trim();
  if (!raw) return [];
  if (raw.includes('|')) return raw.split('|').map(normalizeCell).filter(Boolean);
  if (raw.includes('\t')) return raw.split(/\t+/).map(normalizeCell).filter(Boolean);
  return raw.split(/\s{2,}/).map(normalizeCell).filter(Boolean);
}

function parseOwnerRoster(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const pairs = [];
  let accountIndex = -1;
  let ownerIndex = -1;

  for (const line of lines) {
    const cells = splitCells(line);
    if (!cells.length || cells.every(cell => /^[-:：\s]+$/.test(cell))) continue;
    const nextAccountIndex = cells.findIndex(cell => /^(?:账号|帐号)(?:昵称|名称)?$/.test(cell));
    const nextOwnerIndex = cells.findIndex(cell => /^(?:账号)?负责人$|^账号运营$|^责任编辑$|^运营负责人$/.test(cell));
    if (nextAccountIndex >= 0 && nextOwnerIndex >= 0 && nextAccountIndex !== nextOwnerIndex) {
      accountIndex = nextAccountIndex;
      ownerIndex = nextOwnerIndex;
      continue;
    }
    if (accountIndex >= 0 && ownerIndex >= 0 && cells.length > Math.max(accountIndex, ownerIndex)) {
      const account = normalizeCell(cells[accountIndex]);
      const owner = normalizeCell(cells[ownerIndex]);
      if (account && owner && !/账号|帐号/.test(account) && !/负责人/.test(owner)) {
        pairs.push({ account, owner });
      }
      continue;
    }
    const inline = line.match(/(?:账号|帐号)(?:昵称)?\s*[：:]\s*([^，,；;|\t]+).*?(?:账号负责人|运营负责人|责任编辑|账号运营)\s*[：:]\s*([^，,；;|\t]+)/);
    if (inline) pairs.push({ account: normalizeCell(inline[1]), owner: normalizeCell(inline[2]) });
  }

  const accountOwners = new Map();
  const conflicts = [];
  for (const pair of pairs) {
    const key = pair.account.toLocaleLowerCase('zh-CN');
    const previous = accountOwners.get(key);
    if (previous && previous.owner !== pair.owner) {
      conflicts.push({ account: pair.account, owners: Array.from(new Set([previous.owner, pair.owner])) });
    } else {
      accountOwners.set(key, pair);
    }
  }
  if (conflicts.length) {
    const error = new Error('账号负责人冲突：' + conflicts.map(item => `${item.account}（${item.owners.join('、')}）`).join('；'));
    error.code = 'ROSTER_CONFLICT';
    error.conflicts = conflicts;
    throw error;
  }

  const owners = {};
  for (const pair of accountOwners.values()) {
    if (!owners[pair.owner]) owners[pair.owner] = [];
    owners[pair.owner].push(pair.account);
  }
  Object.keys(owners).forEach(owner => owners[owner].sort((a, b) => a.localeCompare(b, 'zh-CN')));
  if (!Object.keys(owners).length) {
    const error = new Error('文档中未解析出“账号—负责人”关系');
    error.code = 'ROSTER_EMPTY';
    throw error;
  }
  return { owners, pairs: Array.from(accountOwners.values()), conflicts: [] };
}

function assignIdeaTiers(items) {
  const list = (items || []).map(item => ({
    ...item,
    like_count: Number(item.like_count ?? item.favorite_count ?? 0)
  }));
  const total = list.length;
  return list.map(item => {
    const greaterCount = list.filter(other => other.like_count > item.like_count).length;
    const percentile = total ? greaterCount / total : 1;
    let tier = 'NPC';
    if (item.like_count > 0) {
      if (percentile < 0.1) tier = '夯';
      else if (percentile < 0.3) tier = '顶级';
      else if (percentile < 0.6) tier = '人上人';
    }
    return { ...item, competition_rank: greaterCount + 1, percentile, tier };
  });
}

function buildLeaderboard(items, tasks) {
  const tiered = assignIdeaTiers(items);
  const taskMap = new Map((tasks || []).map(task => [task.owner_name, task]));
  const owners = new Map();
  function ensure(ownerName) {
    if (!owners.has(ownerName)) {
      const task = taskMap.get(ownerName) || {};
      owners.set(ownerName, {
        owner_name: ownerName,
        auth_username: task.auth_username || '',
        total_likes: 0,
        tier_hang: 0,
        tier_top: 0,
        tier_human: 0,
        tier_npc: 0,
        submission_count: 0,
        first_submit_at: Number.MAX_SAFE_INTEGER,
        quota: Number(task.quota || 5),
        task_status: task.status || 'active'
      });
    }
    return owners.get(ownerName);
  }
  taskMap.forEach((task, ownerName) => ensure(ownerName));
  tiered.forEach(item => {
    const owner = ensure(item.owner_name || item.user_name || '未匹配');
    owner.total_likes += item.like_count;
    owner.submission_count += 1;
    owner.first_submit_at = Math.min(owner.first_submit_at, Number(item.created_at || Number.MAX_SAFE_INTEGER));
    if (item.tier === '夯') owner.tier_hang += 1;
    else if (item.tier === '顶级') owner.tier_top += 1;
    else if (item.tier === '人上人') owner.tier_human += 1;
    else owner.tier_npc += 1;
  });
  const rows = Array.from(owners.values()).sort((a, b) =>
    b.total_likes - a.total_likes ||
    b.tier_hang - a.tier_hang ||
    b.tier_top - a.tier_top ||
    b.tier_human - a.tier_human ||
    b.submission_count - a.submission_count ||
    a.first_submit_at - b.first_submit_at ||
    a.owner_name.localeCompare(b.owner_name, 'zh-CN')
  );
  return rows.map((row, index) => ({
    ...row,
    first_submit_at: row.first_submit_at === Number.MAX_SAFE_INTEGER ? 0 : row.first_submit_at,
    rank: index + 1,
    excellent: index < 3,
    completed: row.submission_count >= row.quota
  }));
}

module.exports = {
  assignIdeaTiers,
  beijingParts,
  buildLeaderboard,
  nextWeekKey,
  parseOwnerRoster,
  weekKey,
  weekStartSeconds
};
