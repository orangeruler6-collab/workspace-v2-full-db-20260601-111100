const test = require('node:test');
const assert = require('node:assert/strict');
const {
  assignIdeaTiers,
  buildLeaderboard,
  parseOwnerRoster,
  weekKey
} = require('./ideaWeekly.cjs');

test('Beijing week changes at Monday 00:00', () => {
  assert.equal(weekKey('2026-07-19T15:59:59.000Z'), '2026-07-13');
  assert.equal(weekKey('2026-07-19T16:00:00.000Z'), '2026-07-20');
});

test('roster groups multiple accounts under one owner', () => {
  const roster = parseOwnerRoster(`
| 账号 | 负责人 |
| --- | --- |
| 天机妹 | 吴萍 |
| 梦战 | 吴萍 |
| 影视飓风 | 陈健伊 |
`);
  assert.deepEqual(roster.owners['吴萍'], ['梦战', '天机妹']);
  assert.deepEqual(roster.owners['陈健伊'], ['影视飓风']);
});

test('roster rejects conflicting owners', () => {
  assert.throws(() => parseOwnerRoster(`
账号 | 负责人
梦战 | 吴萍
梦战 | 陈健伊
`), /账号负责人冲突/);
});

test('tier uses competition rank, ties, zero and percentile boundaries', () => {
  const items = Array.from({ length: 10 }, (_, index) => ({ id: index + 1, like_count: 10 - index }));
  const tiers = assignIdeaTiers(items);
  assert.equal(tiers[0].tier, '夯');
  assert.equal(tiers[1].tier, '顶级');
  assert.equal(tiers[3].tier, '人上人');
  assert.equal(tiers[6].tier, 'NPC');
  assert.equal(assignIdeaTiers([{ id: 1, like_count: 3 }, { id: 2, like_count: 3 }]).every(item => item.tier === '夯'), true);
  assert.equal(assignIdeaTiers([{ id: 1, like_count: 0 }])[0].tier, 'NPC');
});

test('leaderboard is stable and incomplete owner may be excellent', () => {
  const tasks = [
    { owner_name: '甲', quota: 5, status: 'active' },
    { owner_name: '乙', quota: 5, status: 'active' },
    { owner_name: '丙', quota: 5, status: 'active' },
    { owner_name: '丁', quota: 5, status: 'active' }
  ];
  const items = [
    { owner_name: '乙', like_count: 9, created_at: 2 },
    { owner_name: '甲', like_count: 5, created_at: 1 },
    { owner_name: '丙', like_count: 4, created_at: 3 }
  ];
  const rows = buildLeaderboard(items, tasks);
  assert.equal(rows[0].owner_name, '乙');
  assert.equal(rows[0].completed, false);
  assert.equal(rows[0].excellent, true);
  assert.equal(rows[3].excellent, false);
});
