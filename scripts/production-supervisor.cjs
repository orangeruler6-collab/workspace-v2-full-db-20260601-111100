#!/usr/bin/env node
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');

const root = path.resolve(__dirname, '..');
const logDir = path.join(root, 'logs');
const pidFile = path.join(root, 'production-supervisor.pid');
const stateFile = path.join(root, 'production-supervisor.state.json');
const logFile = path.join(logDir, 'production-supervisor.log');
const intervalMs = Number(process.env.PRODUCTION_CHECK_INTERVAL_MS || 30000);
const isWindows = process.platform === 'win32';

fs.mkdirSync(logDir, { recursive: true });

const services = [
  {
    key: 'api',
    name: 'Workspace API',
    port: 5555,
    healthUrl: 'http://127.0.0.1:5555/api/health',
    args: ['--max-old-space-size=4096', 'server/index.cjs']
  },
  {
    key: 'proxy80',
    name: 'Production web',
    port: 80,
    healthUrl: 'http://127.0.0.1/',
    args: ['scripts/reverse-proxy-80.cjs'],
    env: {
      REVERSE_PROXY_TARGET: 'http://127.0.0.1:3000',
      REVERSE_PROXY_API_TARGET: 'http://127.0.0.1:5555',
      REVERSE_PROXY_PORT: '80'
    }
  }
];

function log(level, message, extra = {}) {
  fs.appendFileSync(logFile, JSON.stringify({ time: new Date().toISOString(), level, message, ...extra }) + '\n');
}

function isRunning(pid) {
  if (!pid) return false;
  try { process.kill(Number(pid), 0); return true; } catch { return false; }
}

function pidFileOwner() {
  try { return Number(fs.readFileSync(pidFile, 'utf8')) || 0; } catch { return 0; }
}

function ownsPidFile() {
  return pidFileOwner() === process.pid;
}

function portPids(port) {
  if (!isWindows) return [];
  const command = `$c=Get-NetTCPConnection -LocalPort ${Number(port)} -State Listen -ErrorAction SilentlyContinue; $c | Select-Object -ExpandProperty OwningProcess -Unique`;
  const result = spawnSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8', windowsHide: true });
  return String(result.stdout || '').split(/\r?\n/).map((line) => Number(line.trim())).filter(Boolean);
}

function health(url, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const req = http.get({ hostname: parsed.hostname, port: parsed.port, path: parsed.pathname, timeout: timeoutMs }, (res) => {
      res.resume();
      res.on('end', () => res.statusCode >= 200 && res.statusCode < 400 ? resolve(res.statusCode) : reject(new Error(`HTTP ${res.statusCode}`)));
    });
    req.on('timeout', () => req.destroy(new Error('health timeout')));
    req.on('error', reject);
  });
}

function spawnService(service) {
  const out = fs.openSync(path.join(logDir, `production-${service.key}.out.log`), 'a');
  const err = fs.openSync(path.join(logDir, `production-${service.key}.err.log`), 'a');
  const installedChrome = path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe');
  const browserEnv = { ...process.env, ...(service.env || {}) };
  if (fs.existsSync(installedChrome)) {
    browserEnv.CHROME_BIN = installedChrome;
    browserEnv.ACCOUNT_DATA_CHROME_BIN = installedChrome;
    browserEnv.PLAYWRIGHT_CHROMIUM_EXECUTABLE = installedChrome;
  }
  delete browserEnv.ACCOUNT_DATA_BRIDGE_CHROME_BIN;
  const child = spawn(process.execPath, service.args, {
    cwd: root,
    env: browserEnv,
    detached: true,
    windowsHide: true,
    stdio: ['ignore', out, err]
  });
  child.unref();
  return child.pid;
}

function readState() {
  try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { return { services: {} }; }
}

function writeState(state) {
  state.updatedAt = new Date().toISOString();
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
}

async function checkService(service, state) {
  const current = state.services[service.key] || {};
  try {
    const status = await health(service.healthUrl);
    state.services[service.key] = { ...current, ok: true, status, pid: portPids(service.port)[0] || current.pid, lastOkAt: new Date().toISOString(), error: '' };
    return;
  } catch (error) {
    const listeners = portPids(service.port);
    if (listeners.length) {
      // A busy API may miss a health deadline while a collection is running. Never
      // kill a listening production process automatically; record it for diagnosis.
      state.services[service.key] = { ...current, ok: false, pid: listeners[0], error: error.message, lastFailAt: new Date().toISOString() };
      log('warn', `${service.name} unhealthy but still listening`, { service: service.key, pid: listeners[0], error: error.message });
      return;
    }
    const pid = spawnService(service);
    state.services[service.key] = { ...current, ok: false, pid, error: error.message, lastFailAt: new Date().toISOString(), lastRestartAt: new Date().toISOString(), restartCount: Number(current.restartCount || 0) + 1 };
    log('info', `${service.name} started`, { service: service.key, pid });
  }
}

async function checkAll() {
  const state = readState();
  for (const service of services) await checkService(service, state);
  writeState(state);
}

async function run() {
  const oldPid = pidFileOwner();
  if (oldPid && oldPid !== process.pid && isRunning(oldPid)) {
    log('warn', 'duplicate production supervisor refused', { pid: process.pid, ownerPid: oldPid });
    return;
  }
  fs.writeFileSync(pidFile, String(process.pid));
  log('info', 'production supervisor started', { pid: process.pid, intervalMs });
  await checkAll();
  const timer = setInterval(() => {
    if (!ownsPidFile()) {
      log('warn', 'production supervisor ownership lost; exiting', { pid: process.pid, ownerPid: pidFileOwner() });
      clearInterval(timer);
      process.exit(0);
      return;
    }
    checkAll().catch((error) => log('error', 'check failed', { error: error.message }));
  }, intervalMs);
  const shutdown = () => { clearInterval(timer); try { fs.rmSync(pidFile, { force: true }); } catch {} process.exit(0); };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

function start() {
  const oldPid = Number(fs.existsSync(pidFile) ? fs.readFileSync(pidFile, 'utf8') : 0);
  if (isRunning(oldPid)) { console.log(`production supervisor already running pid=${oldPid}`); return; }
  const out = fs.openSync(logFile, 'a');
  const child = spawn(process.execPath, [__filename, 'run'], { cwd: root, detached: true, windowsHide: true, stdio: ['ignore', out, out] });
  child.unref();
  fs.writeFileSync(pidFile, String(child.pid));
  console.log(`production supervisor started pid=${child.pid}`);
}

function status() {
  const pid = Number(fs.existsSync(pidFile) ? fs.readFileSync(pidFile, 'utf8') : 0);
  console.log(JSON.stringify({ running: isRunning(pid), pid, state: readState() }, null, 2));
}

const command = process.argv[2] || 'status';
if (command === 'run') run().catch((error) => { log('error', 'supervisor crashed', { error: error.stack || error.message }); process.exit(1); });
else if (command === 'start') start();
else if (command === 'status') status();
else if (command === 'check') checkAll().then(status);
else { console.error('Usage: node scripts/production-supervisor.cjs <start|run|status|check>'); process.exit(1); }
