const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sqlite3 = require('sqlite3');
const XLSX = require('xlsx');
const createIdeasRoutes = require('./ideas.cjs');
const { weekKey, weekStartSeconds } = require('../lib/ideaWeekly.cjs');

function run(db, sql, params = []) {
  return new Promise((resolve, reject) => db.run(sql, params, function(err) {
    if (err) reject(err);
    else resolve({ lastID: this.lastID, changes: this.changes });
  }));
}

function close(db) {
  return new Promise(resolve => db.close(resolve));
}

function call(routes, route, body) {
  return new Promise(resolve => routes[route](body, resolve));
}

test('weekly routes preserve old ideas and enforce identity, anonymity and likes', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'idea-weekly-'));
  const dataDir = path.join(root, 'data');
  fs.mkdirSync(dataDir);
  const ideasDb = new sqlite3.Database(path.join(dataDir, 'ideas.db'));
  await run(ideasDb, `CREATE TABLE ideas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,user_name TEXT NOT NULL,platform TEXT NOT NULL,
    video_url TEXT NOT NULL,video_title TEXT DEFAULT '',summary TEXT DEFAULT '',
    tags TEXT DEFAULT '[]',note TEXT DEFAULT '',created_at INTEGER DEFAULT (strftime('%s','now'))
  )`);
  await run(ideasDb, `CREATE TABLE idea_comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,idea_id INTEGER NOT NULL,user_name TEXT NOT NULL,
    text TEXT NOT NULL,created_at INTEGER DEFAULT (strftime('%s','now'))
  )`);
  await run(ideasDb, `CREATE TABLE idea_favorites (
    idea_id INTEGER NOT NULL,user_name TEXT NOT NULL,created_at INTEGER DEFAULT (strftime('%s','now')),
    PRIMARY KEY(idea_id,user_name)
  )`);
  const historicalAt = weekStartSeconds(weekKey()) - 60;
  await run(ideasDb, `INSERT INTO ideas (user_name,platform,video_url,video_title,created_at)
    VALUES ('owner1','douyin','https://example.com/old','old',?)`, [historicalAt]);
  await run(ideasDb, `INSERT INTO idea_comments (idea_id,user_name,text) VALUES (1,'other','kept')`);
  await close(ideasDb);

  const authDb = new sqlite3.Database(path.join(dataDir, 'auth.db'));
  await run(authDb, `CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,username TEXT,display_name TEXT,real_name TEXT,
    role TEXT,active INTEGER,is_on_job INTEGER
  )`);
  await run(authDb, `INSERT INTO users (username,display_name,real_name,role,active,is_on_job) VALUES
    ('owner1','张三','张三','member',1,1),
    ('other','其他人','其他人','member',1,1),
    ('admin','管理员','管理员','admin',1,1)`);
  await close(authDb);

  const rosterFile = path.join(root, 'owners.xlsx');
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ['账号类型', '账号运营', '账号昵称'],
    ['游戏', '张三', '甲号'],
    ['游戏', '张三', '乙号']
  ]), '名单');
  XLSX.writeFile(workbook, rosterFile);

  const routes = createIdeasRoutes({
    root,
    rosterFile,
    rosterUrl: 'https://example.com/owners',
    runPython: async () => ({ error: 'not used' })
  });
  const owner = { username: 'owner1', display_name: '张三', real_name: '张三', role: 'member' };
  const other = { username: 'other', display_name: '其他人', real_name: '其他人', role: 'member' };
  const admin = { username: 'admin', display_name: '管理员', real_name: '管理员', role: 'admin' };

  const overview = await call(routes, '/api/ideas/weekly/overview', { _auth: owner });
  assert.ok(overview.my_task, JSON.stringify(overview));
  assert.equal(overview.my_task.quota, 5);
  assert.deepEqual(overview.my_task.accounts, ['甲号', '乙号']);
  assert.equal(overview.tasks.length, 1);

  const oldList = await call(routes, '/api/ideas/list', { _auth: owner });
  assert.equal(oldList.ideas.length, 1);
  assert.equal(oldList.ideas[0].entry_type, 'general');
  assert.equal(oldList.ideas[0].comments[0].text, 'kept');

  const invalid = await call(routes, '/api/ideas/add', {
    _auth: owner, weekly_task: true, target_account: '别人的账号',
    platform: 'douyin', video_url: 'https://example.com/invalid'
  });
  assert.match(invalid.error, /非本人负责/);
  const created = await call(routes, '/api/ideas/add', {
    _auth: owner,
    platform: 'bilibili',
    video_url: 'https://www.bilibili.com/video/BV1ZHoMBbEpt/?share_source=copy_web&vd_source=test',
    video_title: 'weekly'
  });
  assert.ok(created.id);
  assert.equal(created.entry_type, 'weekly');
  assert.equal(created.duplicate, false);
  const inferredCategory = await call(routes, '/api/ideas/add', {
    _auth: owner,
    platform: 'douyin',
    video_url: 'https://example.com/mobile-game',
    video_title: '\u624b\u6e38\u516c\u6d4b\u653b\u7565'
  });
  const inferredList = await call(routes, '/api/ideas/list', { _auth: owner });
  assert.equal(inferredList.ideas.find(idea => idea.id === inferredCategory.id).category, 'game');
  const digitalCategory = await call(routes, '/api/ideas/add', {
    _auth: owner,
    platform: 'bilibili',
    video_url: 'https://example.com/client-comparison',
    video_title: '\u7cfb\u7edf\u5fae\u4fe1\u5ba2\u6237\u7aef\u5bf9\u6bd4'
  });
  const digitalList = await call(routes, '/api/ideas/list', { _auth: owner });
  assert.equal(digitalList.ideas.find(idea => idea.id === digitalCategory.id).category, 'digital');
  const recategorized = await call(routes, '/api/ideas/update', {
    _auth: owner,
    id: inferredCategory.id,
    platform: 'douyin',
    video_url: 'https://example.com/mobile-game',
    video_title: '\u624b\u6e38\u516c\u6d4b\u653b\u7565',
    summary: '',
    tags: [],
    note: '',
    category: 'digital'
  });
  assert.equal(recategorized.updated, 1);
  const recategorizedList = await call(routes, '/api/ideas/list', { _auth: owner });
  assert.equal(recategorizedList.ideas.find(idea => idea.id === inferredCategory.id).category, 'digital');
  const duplicateIdea = await call(routes, '/api/ideas/add', {
    _auth: owner,
    platform: 'bilibili', video_url: 'https://www.bilibili.com/video/BV1ZHoMBbEpt'
  });
  assert.equal(duplicateIdea.id, created.id);
  assert.equal(duplicateIdea.duplicate, true);

  const anonymousList = await call(routes, '/api/ideas/list', { _auth: other });
  const anonymousIdea = anonymousList.ideas.find(idea => idea.id === created.id);
  assert.equal(anonymousList.ideas.filter(idea => /BV1ZHoMBbEpt/i.test(idea.video_url)).length, 1);
  assert.equal(anonymousIdea.is_anonymous, true);
  assert.equal(anonymousIdea.user_name, null);
  assert.equal(anonymousIdea.owner_name, null);
  assert.equal(anonymousIdea.target_account, null);

  const adminList = await call(routes, '/api/ideas/list', { _auth: admin });
  const auditedIdea = adminList.ideas.find(idea => idea.id === created.id);
  assert.equal(auditedIdea.owner_name, '张三');
  assert.equal(auditedIdea.target_account, '');

  const selfLike = await call(routes, '/api/ideas/favorite/toggle', { _auth: owner, id: created.id, favorite: true });
  assert.match(selfLike.error, /不能给自己的/);
  const liked = await call(routes, '/api/ideas/favorite/toggle', { _auth: other, id: created.id, favorite: true });
  assert.equal(liked.favorite_count, 1);
  const duplicate = await call(routes, '/api/ideas/favorite/toggle', { _auth: other, id: created.id, favorite: true });
  assert.match(duplicate.error, /只能点赞一次/);
  const unliked = await call(routes, '/api/ideas/favorite/toggle', { _auth: other, id: created.id, favorite: false });
  assert.equal(unliked.favorite_count, 0);

  const previousWeek = weekKey((weekStartSeconds(overview.current_week) - 7 * 86400) * 1000);
  const historyDb = new sqlite3.Database(path.join(dataDir, 'ideas.db'));
  const oldTask = await run(historyDb, `INSERT INTO idea_weekly_tasks
    (week_key,owner_name,auth_username,accounts_json,quota,status,submitted_count,created_at)
    VALUES (?,?,?,?,5,'active',1,?)`,
  [previousWeek, '张三', 'owner1', '["甲号","乙号"]', weekStartSeconds(previousWeek) + 60]);
  const oldIdea = await run(historyDb, `INSERT INTO ideas
    (user_name,platform,video_url,video_title,entry_type,week_key,target_account,owner_name,weekly_task_id,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`,
  ['owner1', 'douyin', 'https://example.com/history', 'history', 'weekly', previousWeek, '乙号', '张三', oldTask.lastID, weekStartSeconds(previousWeek) + 120]);
  await run(historyDb, 'INSERT INTO idea_favorites (idea_id,user_name) VALUES (?,?)', [oldIdea.lastID, 'other']);
  await close(historyDb);

  await call(routes, '/api/ideas/weekly/overview', { _auth: other });
  const historyList = await call(routes, '/api/ideas/list', { _auth: other });
  const revealed = historyList.ideas.find(idea => idea.id === oldIdea.lastID);
  assert.equal(revealed.is_anonymous, false);
  assert.equal(revealed.user_name, 'owner1');
  assert.equal(revealed.target_account, '乙号');
  assert.equal(revealed.locked_like_count, 1);
  const lockedRank = await call(routes, '/api/ideas/weekly/leaderboard', { _auth: other, week_key: previousWeek });
  assert.equal(lockedRank.locked, true);
  assert.equal(lockedRank.rankings[0].total_likes, 1);

  await call(routes, '/api/ideas/favorite/toggle', { _auth: admin, id: oldIdea.lastID, favorite: true });
  const afterLateLike = await call(routes, '/api/ideas/list', { _auth: admin });
  const historyAfterLike = afterLateLike.ideas.find(idea => idea.id === oldIdea.lastID);
  assert.equal(historyAfterLike.locked_like_count, 1);
  assert.equal(historyAfterLike.current_like_count, 2);
  const stillLockedRank = await call(routes, '/api/ideas/weekly/leaderboard', { _auth: admin, week_key: previousWeek });
  assert.equal(stillLockedRank.rankings[0].total_likes, 1);

  fs.rmSync(root, { recursive: true, force: true });
});
