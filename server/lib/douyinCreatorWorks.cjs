const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const { spawn } = require('child_process');
const accountCatalog = require('./accountCatalog.cjs');
const { resolveProductionChrome } = require('./productionChrome.cjs');

const ROOT = path.resolve(__dirname, '..', '..');
const UIA_SCRIPT = path.join(ROOT, 'scripts', 'collect-douyin-creator-uia.ps1');
const HEALTH_LOG = path.join(ROOT, 'data', 'traffic_plan_v2_creator_health.jsonl');
const CREATOR_URL = 'https://creator.douyin.com/creator-micro/content/manage';
const BLOCKED_PROFILE_DIRECTORY = 'Profile 1';
const DEFAULT_TIMEOUT_MS = Math.max(60000, Number(process.env.TRAFFIC_CREATOR_TIMEOUT_MS) || 0);
const MAX_BATCH_SIZE = Math.max(1, Math.min(5, Number(process.env.TRAFFIC_CREATOR_BATCH_SIZE) || 3));
const RETRY_BATCH_SIZE = 2;
const MAX_COMMAND_OUTPUT_BYTES = 16 * 1024 * 1024;
let collectionTail = Promise.resolve();

function wait(ms) {
  return new Promise(function(resolve) { setTimeout(resolve, ms); });
}

function run(command, args, timeoutMs) {
  return new Promise(function(resolve, reject) {
    const child = spawn(command, args, {
      cwd: ROOT,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    function appendOutput(current, chunk) {
      const next = current + chunk.toString('utf8');
      return next.length > MAX_COMMAND_OUTPUT_BYTES
        ? next.slice(-MAX_COMMAND_OUTPUT_BYTES)
        : next;
    }
    function terminateTree() {
      if (!child.pid) return;
      if (process.platform === 'win32') {
        try {
          const killer = spawn('taskkill.exe', ['/pid', String(child.pid), '/t', '/f'], {
            windowsHide: true,
            detached: true,
            stdio: 'ignore'
          });
          killer.unref();
        } catch (_) {}
      }
      try { child.kill(); } catch (_) {}
    }
    const timer = setTimeout(function() {
      if (settled) return;
      settled = true;
      terminateTree();
      reject(new Error('Creator collector command timed out'));
    }, timeoutMs || 30000);
    child.stdout.on('data', function(chunk) { stdout = appendOutput(stdout, chunk); });
    child.stderr.on('data', function(chunk) { stderr = appendOutput(stderr, chunk); });
    child.on('error', function(error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', function(code) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: code, stdout: stdout, stderr: stderr });
    });
  });
}

function normalizeName(value) {
  return String(value || '').replace(/[\s\u00b7\u2022_-]+/g, '').toLowerCase();
}

function accountProfile(accountName) {
  const creatorOnlyProfile = accountCatalog.creatorCollectionProfileForAccount(accountName);
  if (creatorOnlyProfile) {
    return {
      accountName: creatorOnlyProfile.name,
      profileAlias: creatorOnlyProfile.alias,
      profileDirectory: creatorOnlyProfile.chromeProfileDirectory
    };
  }
  const wanted = normalizeName(accountName);
  const account = accountCatalog.publishAccountCatalog().find(function(item) {
    return [item.name, item.dashboardName, item.id].concat(item.profileAliases || [])
      .some(function(value) { return normalizeName(value) === wanted; });
  });
  if (!account) return null;
  const platform = (account.platforms || []).find(function(item) { return item.id === 'douyin'; });
  if (!platform) return null;
  return {
    accountName: account.name,
    profileAlias: platform.profile_alias || platform.profile,
    profileDirectory: platform.chrome_profile_directory || ''
  };
}

function assertSafeProfile(profile) {
  if (!profile || !profile.profileDirectory) {
    throw new Error('No Douyin creator Profile for ' + (profile && profile.accountName ? profile.accountName : 'account'));
  }
  if (String(profile.profileDirectory).trim().toLowerCase() === BLOCKED_PROFILE_DIRECTORY.toLowerCase()) {
    throw new Error('Profile 1 is blocked for creator collection');
  }
}

function chromeBin() {
  return resolveProductionChrome([process.env.CHROME_BIN]);
}

async function chromePids() {
  if (process.platform !== 'win32') return [];
  const result = await run('powershell.exe', [
    '-NoProfile',
    '-Command',
    'Get-Process chrome -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Id'
  ], 10000).catch(function() { return { stdout: '' }; });
  return String(result.stdout || '').split(/\s+/).map(Number).filter(Number.isInteger);
}

async function stopNewChromeProcesses(beforePids) {
  if (process.platform !== 'win32') return;
  const before = new Set(beforePids || []);
  const after = await chromePids();
  const newPids = after.filter(function(pid) { return !before.has(pid); });
  if (!newPids.length) return;
  const command = '$ids=@(' + newPids.join(',') + '); $ids | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }';
  await run('powershell.exe', ['-NoProfile', '-Command', command], 15000).catch(function() {});
}

async function closeChromeWindows(requests) {
  if (process.platform !== 'win32') return [];
  const safeRequests = [];
  const seen = new Set();
  (requests || []).forEach(function(request) {
    const handle = String(request && request.windowHandle || '').trim();
    if (!/^\d+$/.test(handle) || seen.has(handle)) return;
    seen.add(handle);
    safeRequests.push({
      accountName: String(request.accountName || ''),
      profileDirectory: String(request.profileDirectory || ''),
      windowHandle: handle
    });
  });
  if (!safeRequests.length) return [];
  const requestsBase64 = Buffer.from(JSON.stringify(safeRequests), 'utf8').toString('base64');
  const command = [
    "Add-Type @'",
    'using System;',
    'using System.Runtime.InteropServices;',
    'public static class UsagiCreatorWindowCloser {',
    '  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);',
    '  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hWnd);',
    '  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);',
    '}',
    "'@",
    "$items=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('" + requestsBase64 + "')) | ConvertFrom-Json;",
    '$results=@();',
    'foreach($item in $items) {',
    '  $handle=[IntPtr][long]$item.windowHandle;',
    '  $requested=$false;',
    '  for($attempt=0; $attempt -lt 3 -and [UsagiCreatorWindowCloser]::IsWindow($handle); $attempt++) {',
    '    $requested=[UsagiCreatorWindowCloser]::PostMessage($handle, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) -or $requested;',
    '    Start-Sleep -Milliseconds 450;',
    '  }',
    '  $forced=$false;',
    '  if([UsagiCreatorWindowCloser]::IsWindow($handle)) {',
    '    [uint32]$pid=0;',
    '    [UsagiCreatorWindowCloser]::GetWindowThreadProcessId($handle, [ref]$pid) | Out-Null;',
    '    if($pid -gt 0) {',
    '      Stop-Process -Id $pid -Force -ErrorAction SilentlyContinue;',
    '      $forced=$true;',
    '      Start-Sleep -Milliseconds 350;',
    '    }',
    '  }',
    '  $results += [pscustomobject]@{ accountName=$item.accountName; profileDirectory=$item.profileDirectory; windowHandle=$item.windowHandle; closeRequested=$requested; forceClosed=$forced; closed=(-not [UsagiCreatorWindowCloser]::IsWindow($handle)) };',
    '}',
    '$results | ConvertTo-Json -Compress'
  ].join('\n');
  const result = await run('powershell.exe', ['-NoProfile', '-Command', command], 20000).catch(function(error) {
    return { code: 1, stdout: '', stderr: error.message };
  });
  if (result.code !== 0) return safeRequests.map(function(request) {
    return Object.assign({}, request, { closed: false, closeError: String(result.stderr || 'Window close command failed').trim() });
  });
  try {
    const parsed = JSON.parse(String(result.stdout || '').trim() || '[]');
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch (_) {
    return safeRequests.map(function(request) {
      return Object.assign({}, request, { closed: false, closeError: 'Window close result could not be parsed' });
    });
  }
}

function appendHealthLog(items) {
  try {
    fs.mkdirSync(path.dirname(HEALTH_LOG), { recursive: true });
    const lines = (items || []).map(function(item) {
      return JSON.stringify({
        collectedAt: item.collectedAt,
        accountName: item.accountName,
        profileAlias: item.profileAlias || '',
        profileDirectory: item.profileDirectory || '',
        collectionOk: Boolean(item.ok),
        worksCount: Array.isArray(item.works) ? item.works.length : 0,
        expectedTitlesCount: Array.isArray(item.expectedTitles) ? item.expectedTitles.length : 0,
        missingExpectedTitles: item.missingExpectedTitles || [],
        needLogin: Boolean(item.needLogin),
        elapsedMs: Number(item.elapsedMs) || 0,
        profileCloseEligible: Boolean(item.profileCloseEligible),
        profileClosed: Boolean(item.profileClosed),
        profileForceClosed: Boolean(item.profileForceClosed),
        profileKeptOpen: Boolean(item.profileKeptOpen),
        diagnostics: item.diagnostics || null,
        error: item.error || '',
        closeError: item.closeError || ''
      });
    });
    if (lines.length) fs.appendFileSync(HEALTH_LOG, lines.join('\n') + '\n', 'utf8');
  } catch (_) {}
}

function cleanDuplicatedTitle(value) {
  const title = String(value || '').replace(/\s+/g, ' ').trim();
  const marker = title.slice(0, Math.min(12, title.length));
  const duplicateAt = title.indexOf(marker, marker.length);
  if (duplicateAt > 0) return title.slice(0, duplicateAt).trim();
  return title.replace(/\u2026$/, '').trim();
}

function parseCreatorText(rawText) {
  const lines = String(rawText || '')
    .replace(/\uFFFC/g, '')
    .split(/\r?\n/)
    .map(function(line) { return line.replace(/\s+/g, ' ').trim(); })
    .filter(Boolean);
  const dates = [];
  lines.forEach(function(line, index) {
    if (/^\d{4}\D\d{2}\D\d{2}\D+\d{2}:\d{2}$/.test(line)) dates.push(index);
  });
  const ignoredTitleLines = new Set([
    '\u7f16\u8f91\u4f5c\u54c1', '\u8bbe\u7f6e\u6743\u9650', '\u53d6\u6d88\u7f6e\u9876', '\u4f5c\u54c1\u7f6e\u9876',
    '\u5220\u9664\u4f5c\u54c1', '\u79c1\u5bc6', '\u7f6e\u9876'
  ]);
  return dates.map(function(dateIndex, itemIndex) {
    let start = dateIndex - 1;
    while (start >= 0 && dateIndex - start < 30 && !/^\d{1,2}:\d{2}$/.test(lines[start])) start -= 1;
    if (start < 0 || !/^\d{1,2}:\d{2}$/.test(lines[start])) return null;
    const beforeDate = lines.slice(start + 1, dateIndex);
    const title = cleanDuplicatedTitle(beforeDate.find(function(line) {
      return !ignoredTitleLines.has(line) && !/^\d{1,2}:\d{2}$/.test(line);
    }) || '');
    if (!title) return null;
    const nextDate = dates[itemIndex + 1] || lines.length;
    const afterDate = lines.slice(dateIndex + 1, nextDate);
    const metric = function(label) {
      const index = afterDate.indexOf(label);
      return index >= 0 ? (afterDate[index + 1] || '') : '';
    };
    const privateWork = beforeDate.includes('\u79c1\u5bc6');
    let status = 'limited';
    if (privateWork) status = 'private';
    else if (afterDate.includes('\u5df2\u53d1\u5e03')) status = 'published';
    return {
      index: itemIndex,
      title: title,
      publishedAt: lines[dateIndex],
      status: status,
      metrics: {
        play: metric('\u64ad\u653e'),
        like: metric('\u70b9\u8d5e'),
        comment: metric('\u8bc4\u8bba'),
        share: metric('\u5206\u4eab')
      }
    };
  }).filter(Boolean);
}

function creatorTitleKey(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/#[^#\s]+/g, '')
    .replace(/[\s\u00b7\u2022\uFF0C\u3002\uFF01\uFF1F!?\u3001\uFF1A:\uFF1B;\u201C\u201D"'\uFF08\uFF09()\u3010\u3011\[\]<>\u300A\u300B~\uFF5E_+\-]+/g, '');
}

function creatorTitleMatches(expected, actual) {
  const left = creatorTitleKey(expected);
  const right = creatorTitleKey(actual);
  if (!left || !right) return false;
  if (left === right || left.includes(right) || right.includes(left)) return true;
  let prefix = 0;
  while (prefix < left.length && prefix < right.length && left[prefix] === right[prefix]) prefix += 1;
  return prefix >= 8;
}

function expectedTitlesForAccount(options, accountName) {
  const source = options && options.expectedTitlesByAccount;
  if (!source) return [];
  let values = [];
  if (source instanceof Map) values = source.get(accountName) || [];
  else values = source[accountName] || [];
  return Array.from(new Set((Array.isArray(values) ? values : [values])
    .map(function(value) { return String(value || '').trim(); })
    .filter(Boolean)));
}

function expectedTitleCoverage(expectedTitles, works) {
  const missing = (expectedTitles || []).filter(function(expected) {
    return !(works || []).some(function(work) {
      return creatorTitleMatches(expected, work && work.title);
    });
  });
  return {
    complete: missing.length === 0,
    missing: missing
  };
}

function launchProfile(executable, profile, jobId) {
  const target = new URL(CREATOR_URL);
  target.hash = 'usagi_creator_job=' + jobId;
  const child = spawn(executable, [
    '--new-window',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-mode',
    '--force-renderer-accessibility=complete',
    '--profile-directory=' + profile.profileDirectory,
    target.toString()
  ], { windowsHide: true, detached: true, stdio: 'ignore' });
  child.unref();
}

function parsePowerShellJson(stdout) {
  const lines = String(stdout || '').replace(/^\uFEFF/, '').trim().split(/\r?\n/).filter(Boolean);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    try { return JSON.parse(lines[index]); } catch (_) {}
  }
  throw new Error('Creator UI reader did not return valid JSON');
}

async function collectDouyinCreatorWorksBatchUnlocked(accountNames, options) {
  const collectOptions = options || {};
  const emitProgress = typeof collectOptions.onProgress === 'function'
    ? collectOptions.onProgress
    : function() {};
  const names = Array.from(new Set((accountNames || []).map(String).map(function(value) { return value.trim(); }).filter(Boolean)));
  if (!names.length) return [];
  if (names.length > MAX_BATCH_SIZE) throw new Error('Creator collection batch is limited to ' + MAX_BATCH_SIZE + ' accounts');
  if (process.platform !== 'win32' || !fs.existsSync(UIA_SCRIPT)) throw new Error('Creator UI reader is unavailable');
  const executable = chromeBin();
  if (!executable) throw new Error('Chrome is not installed');

  const entries = names.map(function(accountName) {
    const profile = accountProfile(accountName);
    if (!profile) return { accountName: accountName, error: 'No Douyin creator Profile for ' + accountName };
    try {
      assertSafeProfile(profile);
      return { accountName: accountName, profile: profile, jobId: randomUUID() };
    } catch (error) {
      return { accountName: accountName, profile: profile, error: error.message };
    }
  });
  const runnable = entries.filter(function(entry) { return !entry.error; });
  entries.filter(function(entry) { return entry.error; }).forEach(function(entry) {
    emitProgress({ type: 'account-error', accountName: entry.accountName, error: entry.error });
  });
  if (!runnable.length) {
    return entries.map(function(entry) { return { ok: false, accountName: entry.accountName, error: entry.error }; });
  }

  const beforePids = await chromePids();
  const timeoutMs = Number(collectOptions.timeoutMs) || DEFAULT_TIMEOUT_MS;
  const keepOpenOnFailure = collectOptions.keepOpenOnFailure === true;
  const jobs = runnable.map(function(entry) {
    return {
      jobId: entry.jobId,
      accountName: entry.accountName,
      expectedTitles: expectedTitlesForAccount(collectOptions, entry.accountName)
    };
  });
  const jobsBase64 = Buffer.from(JSON.stringify(jobs), 'utf8').toString('base64');
  let rawResults = [];
  try {
    const readerPromise = run('powershell.exe', [
      '-NoProfile',
      '-ExecutionPolicy', 'Bypass',
      '-File', UIA_SCRIPT,
      '-JobsBase64', jobsBase64,
      '-TimeoutMs', String(timeoutMs)
    ], timeoutMs + 30000);
    // Give the UI Automation reader time to snapshot existing Chrome windows
    // before launching the dedicated creator window.
    await wait(1500);
    for (const entry of runnable) {
      emitProgress({ type: 'account-launch', accountName: entry.accountName, profileAlias: entry.profile.profileAlias, profileDirectory: entry.profile.profileDirectory });
      launchProfile(executable, entry.profile, entry.jobId);
      await wait(Number(collectOptions.launchStaggerMs) || 180);
    }
    emitProgress({ type: 'reader-waiting', accounts: runnable.map(function(entry) { return entry.accountName; }) });
    const result = await readerPromise;
    if (result.code !== 0) throw new Error(String(result.stderr || result.stdout || 'Creator UI reader failed').trim());
    const parsed = parsePowerShellJson(result.stdout);
    rawResults = Array.isArray(parsed) ? parsed : [parsed];
  } finally {
    await wait(500);
    if (!keepOpenOnFailure) await stopNewChromeProcesses(beforePids);
  }

  const byJobId = new Map(rawResults.map(function(result) { return [result.jobId, result]; }));
  const closeRequests = [];
  const items = entries.map(function(entry) {
    if (entry.error) {
      return {
        ok: false,
        accountName: entry.accountName,
        works: [],
        expectedTitles: expectedTitlesForAccount(collectOptions, entry.accountName),
        missingExpectedTitles: expectedTitlesForAccount(collectOptions, entry.accountName),
        profileCloseEligible: false,
        profileClosed: false,
        profileKeptOpen: false,
        collectedAt: new Date().toISOString(),
        error: entry.error
      };
    }
    const raw = byJobId.get(entry.jobId);
    const works = raw && raw.ok ? parseCreatorText(raw.text) : [];
    const expectedTitles = expectedTitlesForAccount(collectOptions, entry.accountName);
    const coverage = expectedTitleCoverage(expectedTitles, works);
    const collectionSucceeded = Boolean(raw && raw.ok && works.length);
    const canCloseProfile = collectionSucceeded && coverage.complete;
    if (raw && raw.windowHandle && (canCloseProfile || !keepOpenOnFailure)) closeRequests.push({
      accountName: entry.accountName,
      profileDirectory: entry.profile.profileDirectory,
      windowHandle: raw.windowHandle
    });
    const item = {
      ok: collectionSucceeded,
      accountName: entry.accountName,
      profileAlias: entry.profile.profileAlias,
      profileDirectory: entry.profile.profileDirectory,
      elapsedMs: raw ? raw.elapsedMs : timeoutMs,
      needLogin: Boolean(raw && raw.needLogin),
      works: works,
      expectedTitles: expectedTitles,
      missingExpectedTitles: coverage.missing,
      windowHandle: raw && raw.windowHandle || '',
      diagnostics: raw && raw.diagnostics || null,
      profileCloseEligible: canCloseProfile,
      profileClosed: false,
      profileForceClosed: false,
      profileKeptOpen: keepOpenOnFailure && !canCloseProfile && Boolean(raw && raw.windowHandle),
      collectedAt: new Date().toISOString(),
      error: works.length
        ? (coverage.complete ? '' : 'Expected project work was not found in the loaded creator list')
        : ((raw && raw.error) || 'Creator works could not be parsed')
    };
    return item;
  });
  const closeResults = await closeChromeWindows(closeRequests);
  const closeByHandle = new Map(closeResults.map(function(result) {
    return [String(result.windowHandle || ''), result];
  }));
  items.forEach(function(item) {
    const closeResult = closeByHandle.get(String(item.windowHandle || ''));
    if (closeResult) {
      item.profileClosed = Boolean(closeResult && closeResult.closed);
      item.profileForceClosed = Boolean(closeResult && closeResult.forceClosed);
      item.profileKeptOpen = !item.profileClosed;
      item.closeError = item.profileClosed ? '' : (closeResult && closeResult.closeError || 'Chrome Profile did not close after collection');
      if (item.profileCloseEligible && !item.profileClosed && !item.error) item.error = item.closeError;
    }
    emitProgress({
      type: item.ok && item.profileCloseEligible ? 'account-collected' : item.ok ? 'account-partial' : 'account-error',
      accountName: item.accountName,
      works: Array.isArray(item.works) ? item.works.length : 0,
      elapsedMs: item.elapsedMs,
      error: item.error,
      needLogin: item.needLogin,
      missingExpectedTitles: item.missingExpectedTitles,
      profileClosed: item.profileClosed,
      profileKeptOpen: item.profileKeptOpen,
      profileForceClosed: item.profileForceClosed
    });
  });
  appendHealthLog(items);
  return items;
}

function collectDouyinCreatorWorksBatch(accountNames, options) {
  const collectOptions = options || {};
  const pending = collectionTail.catch(function() {}).then(async function() {
    const initialResults = await collectDouyinCreatorWorksBatchUnlocked(accountNames, collectOptions);
    if (collectOptions.retryFailed === false) return initialResults;
    const retryableNames = initialResults.filter(function(result) {
      return result && !result.ok && !result.needLogin;
    }).map(function(result) {
      return result.accountName;
    }).filter(Boolean);
    if (!retryableNames.length) return initialResults;

    const emitProgress = typeof collectOptions.onProgress === 'function'
      ? collectOptions.onProgress
      : function() {};
    const retriedByAccount = new Map();
    for (let offset = 0; offset < retryableNames.length; offset += RETRY_BATCH_SIZE) {
      const retryNames = retryableNames.slice(offset, offset + RETRY_BATCH_SIZE);
      retryNames.forEach(function(accountName) {
        emitProgress({ type: 'account-retry', accountName: accountName });
      });
      const retryResults = await collectDouyinCreatorWorksBatchUnlocked(retryNames, Object.assign({}, collectOptions, {
        retryFailed: false,
        launchStaggerMs: Math.max(1200, Number(collectOptions.launchStaggerMs) || 0)
      }));
      retryResults.forEach(function(result) {
        retriedByAccount.set(result.accountName, result);
      });
    }
    return initialResults.map(function(result) {
      const retried = retriedByAccount.get(result.accountName);
      return retried && retried.ok ? retried : (retried || result);
    });
  });
  collectionTail = pending.catch(function() {});
  return pending;
}

async function collectDouyinCreatorWorks(accountName, options) {
  const results = await collectDouyinCreatorWorksBatch([accountName], options);
  const result = results[0];
  if (!result || !result.ok) throw new Error((result && result.error) || 'Creator collection failed');
  return result;
}

module.exports = {
  MAX_BATCH_SIZE,
  accountProfile,
  collectDouyinCreatorWorks,
  collectDouyinCreatorWorksBatch,
  parseCreatorText,
  creatorTitleMatches,
  expectedTitleCoverage,
  closeChromeWindows
};
