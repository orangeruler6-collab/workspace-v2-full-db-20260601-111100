/*
 * Official-Chrome login probe for account-data collection profiles.
 *
 * This intentionally does not use Chrome for Testing or OpenCLI. It opens one
 * official Chrome profile at a time, inspects only the platform landing page,
 * stops immediately on a login screen, and then closes only that profile.
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, execFile } = require('child_process');
const { publishAccountCatalog } = require('../server/lib/accountCatalog.cjs');
const { resolveProductionChrome } = require('../server/lib/productionChrome.cjs');

const ROOT = path.resolve(__dirname, '..');
const OUT_FILE = path.resolve(ROOT, process.argv.includes('--out')
  ? process.argv[process.argv.indexOf('--out') + 1]
  : path.join('data', 'data-export-tests', `safe-login-verify-${stamp()}.json`));
const WAIT_MS = Math.max(2500, Number(readArg('--waitMs', 4500)) || 4500);
const STARTUP_MS = Math.max(2200, Number(readArg('--startupMs', 3200)) || 3200);
const PORT_BASE = Math.max(9200, Number(readArg('--portBase', 9300)) || 9300);
const ONLY_PROFILES = new Set(String(readArg('--profiles', '')).split(',').map(value => value.trim()).filter(Boolean));
const TEMP_USER_DATA = path.join(process.env.LOCALAPPDATA || '', 'ChromeBridgeData');
const REAL_USER_DATA = path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'User Data');
const WS_PATH = path.join(process.env.APPDATA || '', 'npm', 'node_modules', '@jackwener', 'opencli', 'node_modules', 'ws');
const WebSocket = require(WS_PATH);
const chrome = resolveProductionChrome();

function readArg(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

function stamp() {
  return new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
}

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function httpGet(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, response => {
      let body = '';
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => resolve(body));
    });
    req.setTimeout(5000, () => req.destroy(new Error('HTTP timeout')));
    req.on('error', reject);
  });
}

function run(command, args, timeout = 15000) {
  return new Promise(resolve => {
    const child = execFile(command, args, { windowsHide: true, timeout }, (error, stdout, stderr) => {
      resolve({ ok: !error, stdout: String(stdout || ''), stderr: String(stderr || ''), error: error && error.message || '' });
    });
    child.on('error', () => {});
  });
}

function isJunction(item) {
  return Boolean(item && (item.attributes & fs.constants.UV_FS_O_FILEMAP));
}

function ensureTemporaryUserDataLink() {
  if (!REAL_USER_DATA || !fs.existsSync(REAL_USER_DATA)) throw new Error('official Chrome user-data directory not found');
  if (fs.existsSync(TEMP_USER_DATA)) {
    const stat = fs.lstatSync(TEMP_USER_DATA);
    if (!stat.isSymbolicLink()) throw new Error(`refusing to use non-junction temporary path: ${TEMP_USER_DATA}`);
    fs.rmdirSync(TEMP_USER_DATA);
  }
  fs.symlinkSync(REAL_USER_DATA, TEMP_USER_DATA, 'junction');
}

function removeTemporaryUserDataLink() {
  try {
    if (fs.existsSync(TEMP_USER_DATA) && fs.lstatSync(TEMP_USER_DATA).isSymbolicLink()) fs.rmdirSync(TEMP_USER_DATA);
  } catch (_) {}
}

function platformUrl(platform) {
  if (platform === 'douyin') return 'https://creator.douyin.com/creator-micro/content/upload';
  if (platform === 'kuaishou') return 'https://cp.kuaishou.com/profile';
  if (platform === 'bilibili') return 'https://member.bilibili.com/platform/data-up/video?tab=audience';
  return '';
}

function platformText(platform) {
  if (platform === 'douyin') return '\u6296\u97f3';
  if (platform === 'kuaishou') return '\u5feb\u624b';
  if (platform === 'bilibili') return 'B\u7ad9';
  return platform;
}

function requestMap() {
  // 小红书不属于当前数据采集通路，按既有约定不访问。
  return new Map([
    ['\u859b\u5b9a\u8c14\u7684\u673a', ['douyin']],
    ['\u60c5\u98ce\u5e08\u5144', ['bilibili']],
    ['\u674e\u91ce\u738bSG', ['bilibili']],
    ['\u4e0a\u5b98\u5317', ['bilibili']],
    ['\u738b\u8def\u98deCP', ['bilibili']],
    ['\u6e38\u7535\u5de5\u5382', ['bilibili']],
    ['\u786c\u4ef6\u4fa0', ['bilibili']],
    ['\u62a5\u544a\u7816\u5bb6', ['douyin', 'kuaishou', 'bilibili']],
    ['\u7f51\u763e\u5c11\u5973\u4e00\u6761', ['douyin']],
    ['\u6c99\u96d5101', ['douyin']],
    ['\u96f7\u9e2dFist', ['douyin', 'bilibili']],
    ['\u66b4\u8d70\u661f\u53f7\u952e', ['bilibili']],
    ['\u75de\u4ed4\u4f2f\u7235', ['bilibili']],
    ['\u9006\u6c34\u5bd2-\u996d\u5341\u4e03', ['douyin']],
    ['\u7b56\u5212\u514b\u661f\u963f\u5f3a', ['douyin', 'kuaishou', 'bilibili']],
    ['\u996d\u5341\u4e03', ['douyin']],
    ['\u563f\u5c0f\u864e', ['douyin']],
    ['\u56e2\u5b50\u597d\u8d35', ['bilibili']],
    ['\u76ae\u76ae\u8bf4\u6e38\u620f', ['douyin']],
    ['\u4e2d\u4e8c\u63a2\u957f', ['bilibili']],
    ['\u7075\u68a6\u5c0f\u5e08\u59b9', ['douyin']],
    ['\u8dd1\u817f\u7684\u5305\u5b50', ['bilibili', 'douyin']],
    ['\u5929\u673a\u59b9', ['douyin', 'kuaishou']],
    ['\u9ea6\u5c0f\u96ef', ['douyin']],
    ['\u82b1\u86ee\u697c', ['douyin']],
    ['\u590f\u5929\u4e36Cat', ['bilibili']],
    ['\u6709\u4e8b\u627e\u5b66\u59d0', ['douyin']],
    ['\u8d85\u73a9\u6559\u6388', ['douyin', 'kuaishou']],
    ['\u9ea6\u51ac\u51ac', ['douyin', 'kuaishou']],
    ['Lee\u5c0f\u5f3a', ['douyin', 'kuaishou']],
    ['\u6728\u6e38\u8bdd\u8bf4', ['douyin', 'kuaishou', 'bilibili']],
    ['\u6e38\u70ed\u5a03\u5b50', ['douyin']],
    ['\u6e38\u5c0f\u59b9', ['douyin']],
    ['\u82b1\u65e0\u7f3a', ['douyin', 'kuaishou']],
    ['\u8475\u4ed4\u4e0d\u60f3\u809d', ['douyin', 'kuaishou']],
    ['\u6e38\u70b9\u614c', ['douyin']],
    ['\u6e38\u4fa0\u8e66\u8e66', ['douyin']],
    ['\u4e0d\u73a9\u5c31\u5206\u624b', ['douyin']],
    ['\u590f\u6d1b', ['douyin']],
    ['\u7545\u73a9\u767e\u6653\u751f', ['douyin']],
    ['\u6e38\u620f\u6c38\u52a8\u673a', ['douyin']]
  ]);
}

function cdpClient(port) {
  let ws = null;
  let sequence = 0;
  const pending = new Map();
  return {
    async connect() {
      const version = JSON.parse(await httpGet(`http://127.0.0.1:${port}/json/version`));
      ws = new WebSocket(version.webSocketDebuggerUrl);
      await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
      ws.on('message', raw => {
        let message;
        try { message = JSON.parse(String(raw)); } catch (_) { return; }
        const item = pending.get(message.id);
        if (!item) return;
        pending.delete(message.id);
        clearTimeout(item.timer);
        if (message.error) item.reject(new Error(message.error.message || JSON.stringify(message.error)));
        else item.resolve(message.result || {});
      });
    },
    call(method, params = {}, sessionId = '') {
      return new Promise((resolve, reject) => {
        const id = ++sequence;
        const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 12000);
        pending.set(id, { resolve, reject, timer });
        ws.send(JSON.stringify(Object.assign({ id, method, params }, sessionId ? { sessionId } : {})));
      });
    },
    close() { try { ws && ws.close(); } catch (_) {} }
  };
}

async function closeChromeTree(pid) {
  if (!pid) return;
  await run('taskkill.exe', ['/PID', String(pid), '/T', '/F'], 15000);
}

async function probeProfile(profile, accountName, platforms, index) {
  const port = PORT_BASE + index;
  ensureTemporaryUserDataLink();
  const child = spawn(chrome, [
    '--new-window', `--user-data-dir=${TEMP_USER_DATA}`, `--profile-directory=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-background-mode',
    `--remote-debugging-port=${port}`, 'about:blank'
  ], { windowsHide: true, detached: true, stdio: 'ignore' });
  child.unref();
  const results = [];
  let cdp = null;
  try {
    await wait(STARTUP_MS);
    cdp = cdpClient(port);
    await cdp.connect();
    for (const platform of platforms) {
      const created = await cdp.call('Target.createTarget', { url: platformUrl(platform) });
      const attached = await cdp.call('Target.attachToTarget', { targetId: created.targetId, flatten: true });
      await wait(WAIT_MS);
      const evaluated = await cdp.call('Runtime.evaluate', {
        expression: `(()=>{const text=(document.body&&document.body.innerText||'').replace(/\\s+/g,' ');const href=location.href;const consoleReady=${JSON.stringify(platform)}==='douyin'?/\\u521b\\u4f5c\\u4e2d\\u5fc3|\\u4f5c\\u54c1\\u7ba1\\u7406|\\u53d1\\u5e03\\u4f5c\\u54c1/.test(text):${JSON.stringify(platform)}==='kuaishou'?/\\u4f5c\\u54c1\\u5206\\u6790|\\u6570\\u636e\\u6982\\u89c8|\\u5185\\u5bb9\\u7ba1\\u7406/.test(text):/\\u6570\\u636e\\u4e2d\\u5fc3|\\u4f5c\\u54c1\\u5206\\u6790|\\u7a3f\\u4ef6\\u7ba1\\u7406/.test(text);const login=/\\u626b\\u7801\\u767b\\u5f55|\\u9a8c\\u8bc1\\u7801\\u767b\\u5f55|\\u5bc6\\u7801\\u767b\\u5f55|\\u7acb\\u5373\\u767b\\u5f55/.test(text)||(!consoleReady&&/\\u6211\\u662f\\u521b\\u4f5c\\u8005|\\u521b\\u4f5c\\u8005\\u767b\\u5f55|\\u6211\\u662fMCN\\u673a\\u6784/.test(text))||/login|passport|sso|oauth|authorize/i.test(href);return {href,login,consoleReady,text:text.slice(0,260)}})()`,
        returnByValue: true,
        awaitPromise: true
      }, attached.sessionId);
      const value = evaluated && evaluated.result && evaluated.result.value || {};
      const status = value.login ? 'needs_login' : value.consoleReady ? 'logged_in' : 'indeterminate';
      results.push({ account: accountName, profile, platform, platformName: platformText(platform), status, href: value.href || '', evidence: value.text || '' });
      if (status === 'needs_login') break;
    }
  } catch (error) {
    results.push({ account: accountName, profile, platform: platforms[0] || '', platformName: platformText(platforms[0] || ''), status: 'probe_error', error: error.message || String(error) });
  } finally {
    if (cdp) cdp.close();
    await closeChromeTree(child.pid);
    await wait(350);
    removeTemporaryUserDataLink();
  }
  return results;
}

async function main() {
  if (!chrome) throw new Error('official Google Chrome was not found');
  const requested = requestMap();
  const catalog = publishAccountCatalog();
  const targets = [];
  for (const [accountName, platforms] of requested) {
    const account = catalog.find(item => item.name === accountName || item.dashboardName === accountName);
    if (!account) {
      targets.push({ accountName, missing: true, platforms });
      continue;
    }
    const profile = (account.platforms || []).find(item => platforms.includes(item.id))?.profile_alias;
    if (!profile) {
      targets.push({ accountName, missing: true, platforms });
      continue;
    }
    targets.push({ accountName, profile, platforms });
  }
  const report = { startedAt: new Date().toISOString(), chrome, mode: 'official_chrome_serial_no_retry', results: [] };
  const selectedTargets = ONLY_PROFILES.size
    ? targets.filter(target => ONLY_PROFILES.has(target.profile))
    : targets;
  for (let index = 0; index < selectedTargets.length; index += 1) {
    const target = selectedTargets[index];
    if (target.missing) {
      for (const platform of target.platforms) report.results.push({ account: target.accountName, platform, platformName: platformText(platform), status: 'not_configured' });
      continue;
    }
    const rows = await probeProfile(target.profile, target.accountName, target.platforms, index);
    report.results.push(...rows);
    console.log(`[${index + 1}/${selectedTargets.length}] ${target.accountName} ${rows.map(item => `${item.platform}:${item.status}`).join(', ')}`);
  }
  report.finishedAt = new Date().toISOString();
  report.summary = report.results.reduce((acc, item) => { acc[item.status] = (acc[item.status] || 0) + 1; return acc; }, {});
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(report, null, 2), 'utf8');
  console.log(JSON.stringify({ outFile: OUT_FILE, summary: report.summary }, null, 2));
}

main().catch(error => {
  removeTemporaryUserDataLink();
  console.error(error.stack || error.message || String(error));
  process.exitCode = 1;
});
