const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

function arg(name, fallback = '') {
  const prefix = `--${name}=`;
  const item = process.argv.find(value => value.startsWith(prefix));
  return item ? item.slice(prefix.length) : fallback;
}

function readJson(file) {
  const buffer = fs.readFileSync(file);
  const text = buffer[0] === 0xff && buffer[1] === 0xfe
    ? buffer.toString('utf16le')
    : buffer.toString('utf8');
  return JSON.parse(text.replace(/^\uFEFF/, ''));
}

function number(value) {
  const parsed = Number(String(value ?? '').replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

function emptyMetrics() {
  return { play: 0, like: 0, comment: 0, favorite: 0, share: 0, danmaku: 0, coin: 0, blueLink: 0 };
}

function slug(value) {
  return String(value || '').replace(/[^\w\u4e00-\u9fa5-]/g, '').slice(0, 42) || 'account';
}

function open(db, method, sql, params = []) {
  return new Promise((resolve, reject) => {
    db[method](sql, params, function(error, result) {
      if (error) reject(error);
      else resolve(method === 'get' ? result : this);
    });
  });
}

async function main() {
  const root = path.resolve(__dirname, '..');
  const dbFile = path.resolve(arg('db', path.join(root, 'data', 'traffic_plan_v2.db')));
  const detailFile = path.resolve(arg('detail'));
  const overviewFile = path.resolve(arg('overview'));
  const projectSuffix = arg('project-suffix');
  if (!detailFile || !overviewFile || !projectSuffix) {
    throw new Error('Required: --detail=... --overview=... --project-suffix=...');
  }

  const detailData = readJson(detailFile).data;
  const overviewData = readJson(overviewFile).data;
  const detailRows = detailData.rows.slice(1).filter(row => row.values.C && row.values.E);
  const overviewRows = overviewData.rows.slice(5).filter(row => row.values.A && row.values.A !== '合计');
  const priceByAccount = new Map(overviewRows.map(row => [row.values.A, row.values]));
  const grouped = new Map();
  for (const row of detailRows) {
    const value = row.values;
    const rows = grouped.get(value.C) || [];
    rows.push(value);
    grouped.set(value.C, rows);
  }
  if (grouped.size !== 19 || detailRows.length !== 43) {
    throw new Error(`Expected 19 accounts / 43 phases, received ${grouped.size} / ${detailRows.length}`);
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = `${dbFile}.bak-before-maintenance-import-${stamp}`;
  fs.copyFileSync(dbFile, backupFile);

  const db = new sqlite3.Database(dbFile);
  try {
    const projectRow = await open(db, 'get', 'SELECT * FROM traffic_v2_projects WHERE project_id LIKE ?', [`%${projectSuffix}`]);
    if (!projectRow) throw new Error(`Project not found: *${projectSuffix}`);
    const project = JSON.parse(projectRow.payload);
    if (project.dataSourceMode !== 'creator_dom') throw new Error('Target project is not in creator_dom mode');
    const existingRows = await new Promise((resolve, reject) => {
      db.all('SELECT * FROM traffic_v2_executions WHERE user_key=? AND project_id=?', [projectRow.user_key, projectRow.project_id], (error, rows) => error ? reject(error) : resolve(rows));
    });
    const existingByName = new Map(existingRows.map(row => [row.account_name, JSON.parse(row.payload)]));
    const now = Math.floor(Date.now() / 1000);
    const nowIso = new Date().toISOString();
    const executions = [];

    for (const [accountName, rows] of grouped) {
      const price = priceByAccount.get(accountName);
      if (!price) throw new Error(`Missing overview price for ${accountName}`);
      const first = rows[0];
      const originalPrice = number(price.D);
      const discountedPrice = number(price.E);
      const totals = rows.reduce((out, row) => {
        out.play += number(row.H);
        out.like += number(row.I);
        out.comment += number(row.J);
        out.favorite += number(row.K);
        out.share += number(row.L);
        return out;
      }, emptyMetrics());
      if (totals.play !== number(first.G)) throw new Error(`${accountName} phase play does not equal account target`);
      const existing = existingByName.get(accountName) || {};
      const executionId = existing.executionId || `exec-${projectRow.project_id}-${slug(accountName)}-1`;
      const maintenancePhases = rows.map(row => ({
        phaseName: row.E,
        method: row.F,
        play: number(row.H),
        like: number(row.I),
        comment: number(row.J),
        favorite: number(row.K),
        share: number(row.L),
        maintenanceCost: number(row.N),
        commentDocument: row.O || '',
        clientDocument: row.P || ''
      }));
      executions.push({
        ...existing,
        id: executionId,
        executionId,
        projectId: projectRow.project_id,
        projectName: project.projectName,
        accountName,
        accountGroup: first.B,
        platform: 'douyin',
        scheduleDate: first.X || existing.scheduleDate || project.scheduleDate || '',
        targetCpm: 20,
        originalPrice,
        discountRate: originalPrice ? Number((discountedPrice / originalPrice * 100).toFixed(2)) : 0,
        discountedPrice,
        targetMetrics: totals,
        currentMetrics: { ...emptyMetrics(), ...(existing.currentMetrics || {}) },
        appliedMetrics: { ...emptyMetrics(), ...(existing.appliedMetrics || {}) },
        maintenanceCost: number(existing.maintenanceCost),
        maintenancePhases,
        dataSourceMode: 'creator_dom',
        douyinId: first.S || existing.douyinId || '',
        accountId: first.S || existing.accountId || '',
        uid: first.T || existing.uid || '',
        xingtuId: first.U || existing.xingtuId || '',
        accountHome: first.V || existing.accountHome || '',
        videoUrl: existing.videoUrl || first.W || '',
        createdAt: existing.createdAt || nowIso,
        updatedAt: nowIso,
        maintenancePlanImportedAt: nowIso
      });
    }

    const totalTarget = executions.reduce((sum, execution) => sum + execution.targetMetrics.play, 0);
    const totalAmount = executions.reduce((sum, execution) => sum + execution.discountedPrice, 0);
    if (totalTarget !== 5_000_000 || totalAmount !== 100_000) {
      throw new Error(`Unexpected package totals: play=${totalTarget}, amount=${totalAmount}`);
    }

    await open(db, 'run', 'BEGIN IMMEDIATE');
    try {
      const nextProject = {
        ...project,
        targetCpm: 20,
        totalAmount,
        dataSourceMode: 'creator_dom',
        maintenancePlanImportedAt: nowIso,
        maintenancePlanSource: '飞书｜梦战剑之海维护明细',
        updatedAt: nowIso
      };
      await open(db, 'run', `UPDATE traffic_v2_projects
        SET target_cpm=?, payload=?, updated_at=?
        WHERE user_key=? AND project_id=?`, [20, JSON.stringify(nextProject), now, projectRow.user_key, projectRow.project_id]);
      for (const execution of executions) {
        const previous = existingRows.find(row => row.account_name === execution.accountName);
        await open(db, 'run', `INSERT OR REPLACE INTO traffic_v2_executions
          (user_key,execution_id,project_id,account_group,account_name,platform,payload,created_at,updated_at)
          VALUES (?,?,?,?,?,?,?,?,?)`, [
          projectRow.user_key,
          execution.executionId,
          execution.projectId,
          execution.accountGroup,
          execution.accountName,
          execution.platform,
          JSON.stringify(execution),
          previous ? previous.created_at : now,
          now
        ]);
      }
      await open(db, 'run', 'COMMIT');
    } catch (error) {
      await open(db, 'run', 'ROLLBACK').catch(() => {});
      throw error;
    }

    const count = await open(db, 'get', 'SELECT COUNT(*) AS count FROM traffic_v2_executions WHERE user_key=? AND project_id=?', [projectRow.user_key, projectRow.project_id]);
    if (number(count.count) !== 19) throw new Error(`Post-write execution count is ${count.count}`);
    console.log(JSON.stringify({ ok: true, projectId: projectRow.project_id, accounts: executions.length, phases: detailRows.length, totalTarget, totalAmount, backupFile }, null, 2));
  } finally {
    db.close();
  }
}

main().catch(error => {
  console.error(error.stack || error.message || String(error));
  process.exitCode = 1;
});
