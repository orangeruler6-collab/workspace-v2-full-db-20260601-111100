import { execFile, spawn } from "child_process";
import { existsSync, readFileSync } from "fs";
import path from "path";
import { promisify } from "util";
import {
  formatHotlistSurgeReason,
  getHotlistSurgeDecision,
  getHotlistSurgeLabel,
  getSurgeMinHeatPerHour,
  isHotlistSurgeActive
} from "./douyin-hotlist-surge";
import { buildOpenCliBrowserArgs, runOpenCli, withOpenCliProfile } from "./opencli-runtime";
import {
  collectDouyinPostVideosBatch,
  collectVideos,
  resolveAccountUid,
  type DouyinBatchVideoCollectResult
} from "./opencli";
import { collectBilibiliVideos, searchBilibiliUserUid } from "./opencli-bilibili";
import { resolveAccountProfile } from "./account-profile";
import {
  addDouyinHotlistAccountRef,
  findDouyinHotlistAccountByName,
  findDouyinHotlistAccountByUid,
  getDouyinHotlistAccountVideos,
  markDouyinHotlistRefreshed,
  readDouyinHotlistWatchlist,
  removeDouyinHotlistAccountRefs,
  resolveDouyinHotlistAccount,
  saveDouyinHotlistVideos,
  upsertDouyinHotlistAccount
} from "./storage/douyin-hotlist";
import {
  getDouyinHotlistBreakouts as readDouyinHotlistBreakouts,
  getDouyinHotlistHistory as readDouyinHotlistHistory,
  listDouyinHotlistHistory as readDouyinHotlistHistoryList,
  saveDouyinHotlistHistory
} from "./storage/douyin-hotlist-history";
import { libraryRoot } from "./storage/core";
import type {
  Account,
  DouyinHotlistAccount,
  DouyinHotlistItem,
  DouyinHotlistRefreshAccountResult,
  DouyinHotlistRefreshResult,
  DouyinHotlistResponse,
  DouyinHotlistSurgeHighlight,
  Video,
  VideoHotlistSurgeState,
  VideoHotlistTrend,
  VideoListItem
} from "./types";
import { extractBilibiliUid, extractFirstLinkFromInput } from "./platform-links";
import { nowIso, shortHash } from "./utils";

const DEFAULT_WINDOW_KEY = "3d";
const execFileAsync = promisify(execFile);
const isChromeForTesting = (binary: string) => /chrome-for-testing/i.test(String(binary || ""));
const HOTLIST_CHROME_BIN = [
  process.env.DOUYIN_HOTLIST_CHROME_BIN,
  process.env.CHROME_BIN,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"
].find((binary) => binary && !isChromeForTesting(binary) && existsSync(binary)) || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const HOTLIST_CHROME_PROFILE_DIRECTORY = process.env.DOUYIN_HOTLIST_CHROME_PROFILE_DIRECTORY || "Profile 1";
const HOTLIST_OPENCLI_PROFILE = process.env.DOUYIN_HOTLIST_OPENCLI_PROFILE || "collector-link-crawl";
const HOTLIST_CHROME_USER_DATA_DIR = process.env.CHROME_USER_DATA_DIR
  || path.join(process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || "", "AppData", "Local"), "Google", "Chrome", "User Data");
const HOTLIST_OPENCLI_EXTENSION_DIR = process.env.OPENCLI_EXTENSION_DIR
  || path.join(process.env.USERPROFILE || "", ".opencli", "chrome-extension", "opencli-webstore-unpacked");
const HOTLIST_BRIDGE_CONNECT_TIMEOUT_MS = Math.max(5_000, Number(process.env.DOUYIN_HOTLIST_BRIDGE_CONNECT_TIMEOUT_MS || 30_000));
const DEFAULT_WINDOW_DAYS = 3;
const DEFAULT_REFRESH_LIMIT = 60;
const MAX_REFRESH_LIMIT = 120;
const MAX_WINDOW_DAYS = 30;
// One browser bridge/profile is shared by this task. Serial collection avoids
// concurrent commands racing the active tab and makes cleanup deterministic.
const DEFAULT_REFRESH_CONCURRENCY = 1;
const MAX_REFRESH_CONCURRENCY = 5;
const HOTLIST_READ_CONCURRENCY = 4;
const LIKE_HEAT_WEIGHT = 22;
const COMMENT_HEAT_WEIGHT = 80;
const FAVORITE_HEAT_WEIGHT = 70;
const SHARE_HEAT_WEIGHT = 90;
const MAX_RECENCY_BOOST = 0.25;
const VELOCITY_WINDOW_HOURS = 36;
const VELOCITY_AGE_FLOOR_HOURS = 0.5;
const VELOCITY_BONUS_MULTIPLIER = 14;
const VELOCITY_FULL_CONFIDENCE_HEAT = LIKE_HEAT_WEIGHT * 1000;
const EXPLOSIVE_MAX_AGE_HOURS = 3;
const EXPLOSIVE_MIN_LIKES = 1000;
const EXPLOSIVE_MIN_HEAT_PER_HOUR = LIKE_HEAT_WEIGHT * 300;
const FAST_RISING_MAX_AGE_HOURS = 12;
const FAST_RISING_MIN_LIKES = 500;
const FAST_RISING_MIN_HEAT_PER_HOUR = LIKE_HEAT_WEIGHT * 220;
const DOUYIN_SEC_UID_PATTERN = /MS4wLjAB[0-9A-Za-z_.-]{20,}/;

let activeRefreshPromise: Promise<DouyinHotlistRefreshResult> | null = null;
let refreshTask: DouyinHotlistRefreshTask | null = null;

function activeAccountDataBrowserReservation() {
  const file = path.resolve(process.cwd(), "data", "browser-collection-reservation.json");
  try {
    const reservation = JSON.parse(readFileSync(file, "utf8"));
    const expiresAt = Date.parse(reservation?.expiresAt || "");
    if (!reservation?.owner || (Number.isFinite(expiresAt) && expiresAt <= Date.now())) return null;
    if (reservation.pid) {
      try {
        process.kill(Number(reservation.pid), 0);
      } catch {
        return null;
      }
    }
    return reservation;
  } catch {
    return null;
  }
}

type DouyinHotlistRefreshTask = {
  id: string;
  status: "running" | "completed" | "failed";
  requested: number;
  completed: number;
  failed: number;
  startedAt: string;
  finishedAt?: string;
  error?: string;
};

class DouyinHotlistRefreshInProgressError extends Error {
  readonly statusCode = 409;

  constructor() {
    super("抖音热榜正在刷新中，请等这一轮结束后再试。");
    this.name = "DouyinHotlistRefreshInProgressError";
  }
}

type HotlistBrowserLease = {
  launched: boolean;
  profileDirectory: string;
  openCliProfile: string;
  windowHandles: string[];
  protectedWindowHandles: string[];
};

async function connectedOpenCliProfile(signal?: AbortSignal) {
  try {
    const report = await runOpenCli(["profile", "list"], { timeout: 15_000, signal, profile: null });
    let connectedSection = false;
    const connected = report.split(/\r?\n/).flatMap((line) => {
      const normalized = line.trim();
      if (/^Connected Browser Bridge profiles/i.test(normalized)) {
        connectedSection = true;
        return [];
      }
      if (/^Disconnected saved profiles/i.test(normalized)) {
        connectedSection = false;
        return [];
      }
      if (!connectedSection || !/\bconnected\b/i.test(normalized) || /\bnot connected\b/i.test(normalized)) return [];
      const contextId = normalized.match(/^(\S+)/u)?.[1] || "";
      return contextId ? [{ contextId, line: normalized }] : [];
    });
    const configured = connected.find((profile) => profile.line.includes(HOTLIST_OPENCLI_PROFILE));
    if (configured) return HOTLIST_OPENCLI_PROFILE;
    // An extension reinstall changes the opaque context id. Profile 1 is
    // intentionally opened by itself for this collector, so use the sole live
    // bridge instead of waiting forever on a stale saved alias.
    if (connected.length === 1) return connected[0].contextId;
    return "";
  } catch {
    return "";
  }
}

async function isOpenCliProfileUsable(profile: string, signal?: AbortSignal) {
  const session = `hotlist-connect-${process.pid}-${Date.now()}`;
  try {
    await runOpenCli(buildOpenCliBrowserArgs(session, "bind", [], { window: "background" }), {
      profile,
      signal,
      timeout: 5_000
    });
    return true;
  } catch {
    return false;
  } finally {
    await runOpenCli(buildOpenCliBrowserArgs(session, "close"), {
      profile,
      timeout: 3_000
    }).catch(() => undefined);
  }
}

async function chromeWindowHandles() {
  const script = [
    "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class HotlistWindows { public delegate bool EnumProc(IntPtr h, IntPtr p); [DllImport(\"user32.dll\")] public static extern bool EnumWindows(EnumProc cb, IntPtr p); [DllImport(\"user32.dll\")] public static extern bool IsWindowVisible(IntPtr h); [DllImport(\"user32.dll\")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid); }'",
    "$handles=New-Object System.Collections.Generic.List[string]",
    "$callback=[HotlistWindows+EnumProc]{ param($h,$p) $pidValue=0; [void][HotlistWindows]::GetWindowThreadProcessId($h,[ref]$pidValue); if([HotlistWindows]::IsWindowVisible($h)){ $process=Get-Process -Id $pidValue -ErrorAction SilentlyContinue; if($process -and $process.ProcessName -eq 'chrome'){ $handles.Add($h.ToInt64().ToString()) } }; return $true }",
    "[void][HotlistWindows]::EnumWindows($callback,[IntPtr]::Zero)",
    "$handles"
  ].join("; ");
  try {
    const result = await execFileAsync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script], {
      windowsHide: true,
      timeout: 10_000
    });
    return String(result.stdout || "").split(/\r?\n/).map((value) => value.trim()).filter((value) => /^\d+$/u.test(value));
  } catch {
    return [];
  }
}

async function acquireHotlistBrowser(signal?: AbortSignal): Promise<HotlistBrowserLease> {
  if (!existsSync(HOTLIST_CHROME_BIN)) {
    throw new Error(`BROWSER_CONNECT: Chrome not found at ${HOTLIST_CHROME_BIN}`);
  }

  const windowsBefore = new Set(await chromeWindowHandles());
  const launchArgs = [
    "--new-window",
    `--user-data-dir=${HOTLIST_CHROME_USER_DATA_DIR}`,
    `--profile-directory=${HOTLIST_CHROME_PROFILE_DIRECTORY}`,
    "--no-first-run",
    "--no-default-browser-check",
  ];
  if (existsSync(path.join(HOTLIST_OPENCLI_EXTENSION_DIR, "manifest.json"))) {
    launchArgs.push(`--load-extension=${HOTLIST_OPENCLI_EXTENSION_DIR}`);
  }
  launchArgs.push("about:blank");

  const child = spawn(HOTLIST_CHROME_BIN, launchArgs, {
    detached: true,
    stdio: "ignore",
    windowsHide: false
  });
  child.unref();

  try {
    const deadline = Date.now() + HOTLIST_BRIDGE_CONNECT_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      const openCliProfile = await connectedOpenCliProfile(signal);
      if (openCliProfile && await isOpenCliProfileUsable(openCliProfile, signal)) {
        const windowHandles = (await chromeWindowHandles()).filter((handle) => !windowsBefore.has(handle));
        // We always spawn above, so this refresh owns the dedicated hotlist
        // profile and must close it even if a stale window existed beforehand.
        return {
          launched: true,
          profileDirectory: HOTLIST_CHROME_PROFILE_DIRECTORY,
          openCliProfile,
          windowHandles,
          protectedWindowHandles: [...windowsBefore]
        };
      }
    }
  } catch (error) {
    const windowHandles = (await chromeWindowHandles()).filter((handle) => !windowsBefore.has(handle));
    await releaseHotlistBrowser({
      launched: true,
      profileDirectory: HOTLIST_CHROME_PROFILE_DIRECTORY,
      openCliProfile: HOTLIST_OPENCLI_PROFILE,
      windowHandles,
      protectedWindowHandles: [...windowsBefore]
    });
    throw error;
  }
  const windowHandles = (await chromeWindowHandles()).filter((handle) => !windowsBefore.has(handle));
  await releaseHotlistBrowser({
    launched: true,
    profileDirectory: HOTLIST_CHROME_PROFILE_DIRECTORY,
    openCliProfile: HOTLIST_OPENCLI_PROFILE,
    windowHandles,
    protectedWindowHandles: [...windowsBefore]
  });
  throw new Error(`BROWSER_CONNECT: OpenCLI Browser Bridge did not connect after launching ${HOTLIST_CHROME_PROFILE_DIRECTORY}`);
}

async function releaseHotlistBrowser(lease: HotlistBrowserLease | null) {
  if (!lease?.launched) return;
  const escaped = lease.profileDirectory.replace(/'/g, "''");
  const handles = lease.windowHandles.filter((value) => /^\d+$/u.test(value)).join(",");
  const protectedHandles = lease.protectedWindowHandles.filter((value) => /^\d+$/u.test(value)).map((value) => `'${value}'`).join(",");
  const script = [
    "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class HotlistCloseWindow { public delegate bool EnumProc(IntPtr h, IntPtr p); [DllImport(\"user32.dll\")] public static extern bool EnumWindows(EnumProc cb, IntPtr p); [DllImport(\"user32.dll\")] public static extern bool IsWindowVisible(IntPtr h); [DllImport(\"user32.dll\")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid); [DllImport(\"user32.dll\")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l); }'",
    `$initialHandles=@(${handles})`,
    `$protected=@(${protectedHandles})`,
    "foreach($handle in $initialHandles){ [void][HotlistCloseWindow]::PostMessage([IntPtr]([Int64]$handle),0x0010,[IntPtr]::Zero,[IntPtr]::Zero) }",
    "$windowDeadline=(Get-Date).AddSeconds(6)",
    "do { $targets=New-Object System.Collections.Generic.List[System.IntPtr]; $callback=[HotlistCloseWindow+EnumProc]{ param($h,$p) $pidValue=0; [void][HotlistCloseWindow]::GetWindowThreadProcessId($h,[ref]$pidValue); if([HotlistCloseWindow]::IsWindowVisible($h)){ $process=Get-Process -Id $pidValue -ErrorAction SilentlyContinue; if($process -and $process.ProcessName -eq 'chrome' -and $protected -notcontains $h.ToInt64().ToString()){ $targets.Add($h) } }; return $true }; [void][HotlistCloseWindow]::EnumWindows($callback,[IntPtr]::Zero); foreach($handle in $targets){ [void][HotlistCloseWindow]::PostMessage($handle,0x0010,[IntPtr]::Zero,[IntPtr]::Zero) }; if($targets.Count -gt 0){ Start-Sleep -Milliseconds 300 } } while($targets.Count -gt 0 -and (Get-Date) -lt $windowDeadline)",
    "if($protected.Count -gt 0){ exit 0 }",
    `$dir='${escaped}'`,
    "$needle='--profile-directory=' + $dir",
    "$needleQuoted='--profile-directory=\"' + $dir + '\"'",
    "$find={ Get-CimInstance Win32_Process -Filter \"name = 'chrome.exe'\" | Where-Object { $_.CommandLine -and ($_.CommandLine.Contains($needle) -or $_.CommandLine.Contains($needleQuoted)) } }",
    "$items=@(& $find)",
    "foreach($item in $items){ $process=Get-Process -Id $item.ProcessId -ErrorAction SilentlyContinue; if($process -and $process.MainWindowHandle -ne 0){ $null=$process.CloseMainWindow() } }",
    "$deadline=(Get-Date).AddSeconds(5)",
    "while((Get-Date) -lt $deadline -and @(& $find).Count -gt 0){ Start-Sleep -Milliseconds 250 }",
    "@(& $find) | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
  ].join("; ");
  await execFileAsync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script], {
    windowsHide: true,
    timeout: 12_000
  }).catch(() => undefined);
}

export async function getDouyinHotlist(options: { windowDays?: number; windowKey?: string; fromDate?: string; toDate?: string } = {}): Promise<DouyinHotlistResponse> {
  const window = resolveHotlistWindow(options.windowKey || options.windowDays, options.fromDate, options.toDate);
  const watchlist = await readDouyinHotlistWatchlist();
  const resolved = await resolveWatchlistAccounts(watchlist.accountIds);
  const accountVideos = await mapWithConcurrency(
    resolved.accounts,
    HOTLIST_READ_CONCURRENCY,
    async (account) => ({
      account,
      videos: await getDouyinHotlistAccountVideos(account)
    })
  );

  const accounts: DouyinHotlistAccount[] = accountVideos.map(({ account, videos }) => {
    const recentVideoCount = videos.filter((video) => isVideoInWindow(video, window)).length;
    return {
      id: account.id,
      slug: account.slug,
      platform: account.platform,
      name: account.name,
      uid: account.uid,
      sourceUrl: account.sourceUrl,
      avatarUrl: account.avatarUrl,
      createdAt: account.createdAt,
      updatedAt: account.updatedAt,
      lastCollectedAt: account.lastCollectedAt,
      videoCount: videos.length,
      recentVideoCount
    };
  });

  const rankedItems = accountVideos
    .flatMap(({ account, videos }) => videos
      .filter((video) => isVideoInWindow(video, window))
      .map((video) => buildRankItem(account, video, window)))
    .sort((left, right) => right.heatScore - left.heatScore || comparePublishedAtDesc(left.video, right.video));
  const items = rankedItems.map((item, index) => finalizeRankItem(item, index));

  return {
    root: libraryRoot(),
    accounts,
    items,
    summary: {
      windowDays: window.windowDays,
      windowKey: window.windowKey,
      windowLabel: window.label,
      windowHours: window.windowHours,
      fromDate: window.fromDate,
      toDate: window.toDate,
      accountCount: accounts.length,
      staleAccountIds: resolved.staleAccountIds,
      totalVideoCount: accountVideos.reduce((sum, current) => sum + current.videos.length, 0),
      recentVideoCount: items.length,
      lastRefreshedAt: watchlist.lastRefreshedAt
    }
  };
}

export async function listDouyinHotlistHistory(limit?: number) {
  return readDouyinHotlistHistoryList(limit);
}

export async function getDouyinHotlistHistory(id: string) {
  if (!id.trim()) throw new Error("缺少视频热榜历史批次 ID。");
  const snapshot = await readDouyinHotlistHistory(id.trim());
  if (!snapshot) throw new Error("找不到这个视频热榜历史批次。");
  return snapshot;
}

export async function getDouyinHotlistBreakouts(minLikes?: number) {
  return readDouyinHotlistBreakouts(minLikes);
}

export async function addDouyinHotlistAccount(input: {
  query: string;
  platform?: "douyin" | "bilibili";
  signal?: AbortSignal;
}) {
  const platform = input.platform === "bilibili" ? "bilibili" : "douyin";
  const target = resolveAccountTarget(input.query, platform);
  const existingByName = target.uidOrUrl ? null : await findDouyinHotlistAccountByName(target.lookupName);
  const uid =
    existingByName?.uid ||
    (platform === "bilibili"
      ? (target.uidOrUrl || await searchBilibiliUserUid(target.lookupName, { signal: input.signal }))
      : await resolveAccountUid("douyin", target.lookupName, target.uidOrUrl, { signal: input.signal }));
  const existingByUid = await findDouyinHotlistAccountByUid(uid);
  const profile = await resolveAccountProfile({
    platform,
    uid,
    fallbackName: existingByUid?.name || existingByName?.name || target.displayName,
    sourceUrl: existingByUid?.sourceUrl || existingByName?.sourceUrl || target.sourceUrl,
    signal: input.signal
  });
  const account = await upsertDouyinHotlistAccount({
    name: profile.name,
    uid,
    platform,
    sourceUrl: profile.sourceUrl,
    avatarUrl: profile.avatarUrl
  });
  await addDouyinHotlistAccountRef(account.id);
  return getDouyinHotlist();
}

export async function removeDouyinHotlistAccount(accountId: string) {
  await removeDouyinHotlistAccountRefs([accountId]);
  return getDouyinHotlist();
}

export async function refreshDouyinHotlist(options: {
  accountIds?: string[];
  limit?: number;
  windowDays?: number;
  windowKey?: string;
  signal?: AbortSignal;
} = {}): Promise<DouyinHotlistRefreshResult> {
  const reservation = activeAccountDataBrowserReservation();
  if (reservation) {
    throw new Error("数据看板采集进行中，视频热榜抓取已暂停");
  }
  if (activeRefreshPromise) {
    throw new DouyinHotlistRefreshInProgressError();
  }

  const refreshPromise = refreshDouyinHotlistUnlocked(options);
  activeRefreshPromise = refreshPromise;
  try {
    return await refreshPromise;
  } finally {
    if (activeRefreshPromise === refreshPromise) {
      activeRefreshPromise = null;
    }
  }
}

export function getDouyinHotlistRefreshTask() {
  return refreshTask ? { ...refreshTask } : null;
}

export async function startDouyinHotlistRefresh(options: {
  accountIds?: string[];
  limit?: number;
  windowDays?: number;
  windowKey?: string;
} = {}) {
  if (activeRefreshPromise && refreshTask?.status === "running") {
    return { task: getDouyinHotlistRefreshTask() };
  }

  const requested = options.accountIds?.length || (await readDouyinHotlistWatchlist()).accountIds.length;
  const task: DouyinHotlistRefreshTask = {
    id: `hotlist-${Date.now()}`,
    status: "running",
    requested,
    completed: 0,
    failed: 0,
    startedAt: nowIso()
  };
  refreshTask = task;

  void refreshDouyinHotlist(options).then((result) => {
    if (refreshTask?.id !== task.id) return;
    refreshTask = {
      ...task,
      status: "completed",
      completed: result.refresh.completed,
      failed: result.refresh.failed,
      finishedAt: nowIso()
    };
  }).catch((error) => {
    if (refreshTask?.id !== task.id) return;
    refreshTask = {
      ...task,
      status: "failed",
      failed: requested,
      finishedAt: nowIso(),
      error: error instanceof Error ? error.message : String(error)
    };
  });

  return { task: getDouyinHotlistRefreshTask() };
}

async function refreshDouyinHotlistUnlocked(options: {
  accountIds?: string[];
  limit?: number;
  windowDays?: number;
  windowKey?: string;
  signal?: AbortSignal;
} = {}): Promise<DouyinHotlistRefreshResult> {
  const window = resolveHotlistWindow(options.windowKey || options.windowDays);
  const limit = clampInteger(options.limit, 1, MAX_REFRESH_LIMIT, DEFAULT_REFRESH_LIMIT);
  const watchlist = await readDouyinHotlistWatchlist();
  const targetIds = options.accountIds?.length ? options.accountIds : watchlist.accountIds;
  const resolved = await resolveWatchlistAccounts(targetIds);
  const douyinAccounts = resolved.accounts.filter((account) => account.platform === "douyin");
  const bilibiliAccounts = resolved.accounts.filter((account) => account.platform === "bilibili");
  const concurrency = resolveRefreshConcurrency(douyinAccounts.length);
  const startedAt = Date.now();
  console.log("[douyin-hotlist] refresh started", {
    requested: targetIds.length,
    resolved: resolved.accounts.length,
    platforms: { douyin: douyinAccounts.length, bilibili: bilibiliAccounts.length },
    concurrency,
    limit,
    window: window.windowKey
  });
  let browserLease: HotlistBrowserLease | null = null;
  let douyinResults: DouyinHotlistRefreshAccountResult[] = [];
  let bilibiliResults: DouyinHotlistRefreshAccountResult[] = [];
  try {
    if (douyinAccounts.length || bilibiliAccounts.length) browserLease = await acquireHotlistBrowser(options.signal);
    [douyinResults, bilibiliResults] = await Promise.all([
      browserLease
        ? withOpenCliProfile(browserLease.openCliProfile, () => refreshDouyinHotlistAccounts(
            douyinAccounts,
            limit,
            concurrency,
            options.signal
          ))
        : Promise.resolve([]),
      browserLease
        ? withOpenCliProfile(browserLease.openCliProfile, () => refreshBilibiliHotlistAccounts(
            bilibiliAccounts,
            limit,
            options.signal
          ))
        : Promise.resolve([])
    ]);
  } finally {
    await releaseHotlistBrowser(browserLease);
  }
  const results = [...douyinResults, ...bilibiliResults];

  const completed = results.filter((result) => result.status === "completed").length;
  const staleAccountIds = resolved.staleAccountIds;
  const failed = results.length - completed + staleAccountIds.length;
  if (!completed && targetIds.length) {
    const firstError = results.find((result) => result.status === "failed")?.error || "视频热榜抓取器没有返回数据。";
    console.warn("[douyin-hotlist] refresh failed", {
      requested: targetIds.length,
      failed,
      elapsedMs: Date.now() - startedAt,
      error: firstError
    });
    throw new Error(formatDouyinRefreshFailure(firstError, targetIds.length));
  }
  if (completed > 0) {
    await markDouyinHotlistRefreshed(nowIso());
  }

  const snapshot = await getDouyinHotlist({ windowKey: window.windowKey });
  const staleResults = staleAccountIds.map((accountId) => ({
    accountId,
    name: accountId,
    status: "failed" as const,
    error: "热榜关注列表里的账号已经不存在。"
  }));

  console.log("[douyin-hotlist] refresh completed", {
    requested: targetIds.length,
    completed,
    failed,
    elapsedMs: Date.now() - startedAt
  });

  const history = await saveDouyinHotlistHistory(snapshot, { completed, failed }).catch((error) => {
    console.warn("[douyin-hotlist] history snapshot failed", error instanceof Error ? error.message : error);
    return undefined;
  });

  return {
    ...snapshot,
    history,
    refresh: {
      requested: targetIds.length,
      completed,
      failed,
      limit,
      accounts: [...results, ...staleResults]
    }
  };
}

async function refreshBilibiliHotlistAccounts(
  accounts: Account[],
  limit: number,
  signal?: AbortSignal
): Promise<DouyinHotlistRefreshAccountResult[]> {
  return mapWithConcurrency(accounts, 2, async (account) => {
    try {
      throwIfAborted(signal);
      const collected = await collectBilibiliVideos({
        account,
        limit,
        order: "pubdate",
        page: 1,
        hydrateDetails: false,
        signal
      });
      const saved = await saveDouyinHotlistVideos(account, collected.videos);
      return {
        accountId: account.id,
        name: account.name,
        status: "completed" as const,
        rawCount: collected.rawCount,
        savedCount: saved.length,
        mode: "single" as const
      };
    } catch (error) {
      if (isAbortError(error)) throw error;
      return {
        accountId: account.id,
        name: account.name,
        status: "failed" as const,
        error: error instanceof Error ? error.message : String(error),
        mode: "single" as const
      };
    }
  });
}

type HotlistWindow = {
  windowKey: string;
  label: string;
  windowDays: number;
  windowHours?: number;
  fromDate: string;
  toDate: string;
  fromTime: number;
  toTime: number;
};

async function refreshDouyinHotlistAccount(
  account: Account,
  limit: number,
  signal?: AbortSignal,
  retryReason?: string
): Promise<DouyinHotlistRefreshAccountResult> {
  throwIfAborted(signal);

  try {
    const collected = await collectVideos({
      platform: "douyin",
      account,
      limit,
      order: "likes",
      signal
    });
    throwIfAborted(signal);
    return saveDouyinHotlistRefreshResult(account, collected.videos, collected.rawCount, {
      mode: "single",
      retried: Boolean(retryReason),
      retryReason
    });
  } catch (error) {
    if (isAbortError(error)) throw error;
    return {
      accountId: account.id,
      name: account.name,
      status: "failed",
      error: error instanceof Error ? error.message : "抖音热榜刷新失败",
      mode: "single",
      retried: Boolean(retryReason),
      retryReason
    };
  }
}

async function refreshDouyinHotlistAccounts(
  accounts: Account[],
  limit: number,
  concurrency: number,
  signal?: AbortSignal
): Promise<DouyinHotlistRefreshAccountResult[]> {
  if (accounts.length <= 1) {
    return mapWithConcurrency(
      accounts,
      concurrency,
      (account) => refreshDouyinHotlistAccount(account, limit, signal)
    );
  }

  throwIfAborted(signal);
  const batchResults: DouyinBatchVideoCollectResult[] = [];
  const batchSize = 8;
  for (let index = 0; index < accounts.length; index += batchSize) {
    throwIfAborted(signal);
    batchResults.push(...await collectDouyinPostVideosBatch({
      accounts: accounts.slice(index, index + batchSize),
      concurrency,
      limit,
      signal
    }));
  }
  const results = new Array<DouyinHotlistRefreshAccountResult>(accounts.length);
  const retryInputs: Array<{ index: number; result: DouyinBatchVideoCollectResult }> = [];
  const entireBatchFailed = batchResults.length > 0 && batchResults.every((result) => result.status === "failed");

  await Promise.all(
    batchResults.map(async (batchResult, index) => {
      throwIfAborted(signal);
      if (batchResult.status === "failed") {
        results[index] = {
          accountId: batchResult.account.id,
          name: batchResult.account.name,
          status: "failed",
          error: batchResult.error || "抖音批量抓取账号失败。",
          mode: "batch"
        };
        if (!entireBatchFailed && shouldRetryDouyinBatchFailure(batchResult.error)) {
          retryInputs.push({ index, result: batchResult });
        }
        return;
      }

      results[index] = await saveDouyinHotlistRefreshResult(batchResult.account, batchResult.videos, batchResult.rawCount, {
        mode: "batch"
      });
    })
  );

  if (retryInputs.length) {
    const retryResults = await mapWithConcurrency(
      retryInputs,
      concurrency,
      ({ result }) => refreshDouyinHotlistAccount(result.account, limit, signal, result.error)
    );
    retryResults.forEach((retryResult, index) => {
      results[retryInputs[index].index] = retryResult;
    });
  }

  return results.map((result, index) => result || {
    accountId: accounts[index].id,
    error: "抖音批量抓取没有返回这个账号的结果，且未进入重试。",
    mode: "batch",
    name: accounts[index].name,
    status: "failed"
  });
}

function shouldRetryDouyinBatchFailure(error?: string) {
  const message = String(error || "");
  return !/BROWSER_CONNECT|Browser Bridge extension not connected|extension (?:is )?not connected|opencli daemon/i.test(message);
}

function formatDouyinRefreshFailure(error: string, requested: number) {
  const message = String(error || "抖音抓取失败");
  if (/BROWSER_CONNECT|Browser Bridge extension not connected|extension (?:is )?not connected/i.test(message)) {
    return `抖音抓取器未连接浏览器扩展，${requested} 个账号均未开始抓取。请先打开装有 OpenCLI Browser Bridge 扩展的 Chrome，再重新抓取。`;
  }
  return `抖音热点榜抓取失败：${message}`;
}

async function saveDouyinHotlistRefreshResult(
  account: Account,
  videos: Video[],
  rawCount: number,
  options: Pick<DouyinHotlistRefreshAccountResult, "mode" | "retried" | "retryReason"> = {}
): Promise<DouyinHotlistRefreshAccountResult> {
  const updatedAccount = await upsertDouyinHotlistAccount({
    name: account.name,
    uid: account.uid,
    sourceUrl: account.sourceUrl,
    avatarUrl: account.avatarUrl,
    lastCollectedAt: nowIso()
  });
  const saved = await saveDouyinHotlistVideos(updatedAccount, videos);
  return {
    accountId: updatedAccount.id,
    mode: options.mode,
    name: updatedAccount.name,
    rawCount,
    retried: options.retried || undefined,
    retryReason: options.retryReason,
    savedCount: saved.length,
    status: "completed"
  };
}

async function resolveWatchlistAccounts(accountIds: string[]) {
  const entries = await Promise.all(
    accountIds.map(async (accountId) => ({
      accountId,
      account: await resolveDouyinHotlistAccount(accountId).catch(() => null)
    }))
  );

  return {
    accounts: entries
      .map((entry) => entry.account)
      .filter((account): account is Account => Boolean(account) && ["douyin", "bilibili"].includes(account.platform)),
    staleAccountIds: entries.filter((entry) => !entry.account).map((entry) => entry.accountId)
  };
}

function resolveAccountTarget(query: string, platform: "douyin" | "bilibili" = "douyin") {
  const raw = query.replace(/\s+/g, " ").trim();
  if (!raw) {
    throw new Error(platform === "bilibili" ? "请输入 B 站账号名、主页链接或 mid。" : "请输入抖音账号名、主页链接或 sec_uid。");
  }

  const link = extractFirstLinkFromInput(raw, { kind: "account" });
  if (platform === "bilibili") {
    const mid = extractBilibiliUid(link || raw);
    const uidOrUrl = mid || undefined;
    const label = uidOrUrl ? removeAccountReference(raw, link || uidOrUrl) : raw;
    return {
      lookupName: label || raw,
      uidOrUrl,
      sourceUrl: link || (mid ? `https://space.bilibili.com/${mid}` : raw),
      displayName: label || `B站账号 ${shortHash(uidOrUrl || raw)}`
    };
  }
  const secUid = raw.match(DOUYIN_SEC_UID_PATTERN)?.[0] || "";
  const uidOrUrl = link || secUid || undefined;
  const label = uidOrUrl ? removeAccountReference(raw, uidOrUrl) : raw;
  const displayName = label || `抖音账号 ${shortHash(uidOrUrl || raw)}`;

  return {
    lookupName: label || raw,
    uidOrUrl,
    sourceUrl: uidOrUrl || raw,
    displayName
  };
}

function removeAccountReference(input: string, reference: string) {
  return input
    .replace(reference, "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/(?:www\.)?(?:douyin|iesdouyin)\.com\/\S+/gi, "")
    .replace(DOUYIN_SEC_UID_PATTERN, "")
    .replace(/\s+/g, " ")
    .trim();
}

function resolveHotlistWindow(windowInput?: number | string, customFromDate?: string, customToDate?: string): HotlistWindow {
  if (customFromDate || customToDate) return resolveCustomHotlistWindow(customFromDate, customToDate);
  const now = new Date();
  const windowKey = normalizeHotlistWindowKey(windowInput);
  const preset = getHotlistWindowPreset(windowKey);
  const from = resolveHotlistWindowStart(now, preset);
  const fromDate = toDateInputValue(from);
  const toDate = toDateInputValue(now);

  return {
    windowKey,
    label: preset.label,
    windowDays: Math.max(1, Math.ceil((now.getTime() - from.getTime()) / 86_400_000)),
    windowHours: preset.hours,
    fromDate,
    toDate,
    fromTime: from.getTime(),
    toTime: now.getTime()
  };
}

function resolveCustomHotlistWindow(fromDate?: string, toDate?: string): HotlistWindow {
  const now = new Date();
  const from = fromDate ? new Date(`${fromDate}T00:00:00`) : new Date(now.getTime() - DEFAULT_WINDOW_DAYS * 86_400_000);
  const to = toDate ? new Date(`${toDate}T23:59:59.999`) : now;
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || from.getTime() > to.getTime()) {
    throw new Error("视频热榜自定义日期范围不正确。");
  }
  const days = Math.max(1, Math.ceil((to.getTime() - from.getTime()) / 86_400_000));
  return {
    windowKey: "custom",
    label: `${toDateInputValue(from)} 至 ${toDateInputValue(to)}`,
    windowDays: days,
    fromDate: toDateInputValue(from),
    toDate: toDateInputValue(to),
    fromTime: from.getTime(),
    toTime: to.getTime()
  };
}

type HotlistWindowPreset = {
  key: string;
  label: string;
  hours?: number;
  days?: number;
};

const HOTLIST_WINDOW_PRESETS: HotlistWindowPreset[] = [
  { key: "24h", label: "近 24 小时", hours: 24 },
  { key: "3d", label: "近 3 天", days: 3 },
  { key: "7d", label: "近 7 天", days: 7 },
  { key: "30d", label: "近 30 天", days: 30 }
];

function normalizeHotlistWindowKey(input?: number | string) {
  if (typeof input === "string") {
    const normalized = input.trim().toLowerCase();
    if (HOTLIST_WINDOW_PRESETS.some((preset) => preset.key === normalized)) return normalized;
    const dayMatch = normalized.match(/^(\d+)d$/);
    if (dayMatch) {
      const days = clampInteger(Number(dayMatch[1]), 1, MAX_WINDOW_DAYS, DEFAULT_WINDOW_DAYS);
      return days === DEFAULT_WINDOW_DAYS ? DEFAULT_WINDOW_KEY : `${days}d`;
    }
  }

  if (typeof input === "number" && Number.isFinite(input)) {
    const days = clampInteger(input, 1, MAX_WINDOW_DAYS, DEFAULT_WINDOW_DAYS);
    return days === DEFAULT_WINDOW_DAYS ? DEFAULT_WINDOW_KEY : `${days}d`;
  }

  return DEFAULT_WINDOW_KEY;
}

function getHotlistWindowPreset(windowKey: string): HotlistWindowPreset {
  const preset = HOTLIST_WINDOW_PRESETS.find((item) => item.key === windowKey);
  if (preset) return preset;

  const dayMatch = windowKey.match(/^(\d+)d$/);
  const days = dayMatch ? clampInteger(Number(dayMatch[1]), 1, MAX_WINDOW_DAYS, DEFAULT_WINDOW_DAYS) : DEFAULT_WINDOW_DAYS;
  return {
    key: `${days}d`,
    label: `近 ${days} 天`,
    days
  };
}

function resolveHotlistWindowStart(now: Date, preset: HotlistWindowPreset) {
  const from = new Date(now);
  if (preset.hours) {
    from.setHours(from.getHours() - preset.hours);
    return from;
  }

  from.setDate(from.getDate() - (preset.days || DEFAULT_WINDOW_DAYS));
  return from;
}

type HotlistRankItemDraft = Omit<DouyinHotlistItem, "surge"> & {
  surgeState?: VideoHotlistSurgeState;
  trend?: VideoHotlistTrend;
};

function buildRankItem(
  account: Account,
  video: Video,
  window: HotlistWindow
): HotlistRankItemDraft {
  const ageHours = getVideoAgeHours(video);
  const heatScore = calculateHeatScore(video, ageHours, window);
  const listVideo = stripVideoRaw(video);

  return {
    rank: 0,
    account: {
      id: account.id,
      platform: account.platform,
      name: account.name,
      uid: account.uid,
      sourceUrl: account.sourceUrl,
      avatarUrl: account.avatarUrl
    },
    video: {
      ...listVideo,
      title: stripTitleTags(listVideo.title)
    },
    heatScore,
    ageHours,
    tags: extractTags(video.title),
    signal: describeContentSignal(video, ageHours, window.label),
    surgeState: video.hotlistSurge,
    trend: video.hotlistTrend
  };
}

function finalizeRankItem(
  item: HotlistRankItemDraft,
  index: number
): DouyinHotlistItem {
  const rank = index + 1;
  const surge = buildSurgeHighlight(item, rank);

  return {
    account: item.account,
    video: item.video,
    heatScore: item.heatScore,
    ageHours: item.ageHours,
    tags: item.tags,
    signal: item.signal,
    rank,
    ...(surge ? { surge } : {})
  };
}

function buildSurgeHighlight(
  item: HotlistRankItemDraft,
  rank: number
): DouyinHotlistSurgeHighlight | undefined {
  const currentDecision = getHotlistSurgeDecision(item.trend);
  if (currentDecision) {
    return {
      label: getHotlistSurgeLabel(rank, currentDecision.heatPerHour, currentDecision.minHeatPerHour),
      reason: formatHotlistSurgeReason(currentDecision),
      heatDelta: currentDecision.heatDelta,
      heatPerHour: currentDecision.heatPerHour,
      intervalHours: currentDecision.intervalHours
    };
  }

  const surgeState = item.surgeState;
  if (!isHotlistSurgeActive(surgeState)) return undefined;

  return {
    label: getHotlistSurgeLabel(rank, surgeState.heatPerHour, getSurgeMinHeatPerHour(Math.max(0.25, surgeState.intervalHours))),
    reason: formatHotlistSurgeReason(surgeState),
    heatDelta: surgeState.heatDelta,
    heatPerHour: surgeState.heatPerHour,
    intervalHours: surgeState.intervalHours
  };
}

function stripTitleTags(title: string) {
  return title
    .replace(/#[^\s#，。！？、；;,.!?]+/g, " ")
    .replace(/\s+/g, " ")
    .trim() || title;
}

function calculateHeatScore(video: Video, ageHours: number | undefined, window: HotlistWindow) {
  const engagementHeat = calculateEngagementHeat(video);
  const base = video.stats.views + engagementHeat;
  const windowHours = window.windowHours || window.windowDays * 24;
  const recencyMultiplier =
    ageHours === undefined ? 1 : 1 + Math.max(0, windowHours - ageHours) / windowHours * MAX_RECENCY_BOOST;
  const velocity = calculateVelocityMetrics(engagementHeat, ageHours);
  return Math.round(base * recencyMultiplier + velocity.bonus);
}

function describeContentSignal(video: Video, ageHours: number | undefined, windowLabel: string) {
  const likes = video.stats.likes;
  const comments = video.stats.comments;
  const savesAndShares = video.stats.favorites + (video.stats.shares ?? 0);
  const velocity = calculateVelocityMetrics(calculateEngagementHeat(video), ageHours);

  if (isExplosiveVelocity(video, velocity, ageHours)) {
    return `${formatCompactCount(likes)}赞/${formatSignalAge(ageHours)}，正在跑量`;
  }
  if (isFastRisingVelocity(video, velocity, ageHours)) {
    return "短时起量，优先跟进";
  }

  if (ageHours !== undefined && ageHours <= 12 && likes + comments + savesAndShares > 0) {
    return "新发酵，适合快速跟进";
  }
  if (comments >= 20 && comments >= likes * 0.08) {
    return "评论强，优先拆争议点";
  }
  if (savesAndShares >= 20 && savesAndShares >= likes * 0.3) {
    return "收藏/分享强，适合做实用选题";
  }
  if (likes >= 1000) {
    return "点赞高，适合复盘结构";
  }
  return `进入${windowLabel}样本，适合观察切入`;
}

function calculateEngagementHeat(video: Video) {
  return (
    video.stats.likes * LIKE_HEAT_WEIGHT +
    video.stats.comments * COMMENT_HEAT_WEIGHT +
    video.stats.favorites * FAVORITE_HEAT_WEIGHT +
    (video.stats.shares ?? 0) * SHARE_HEAT_WEIGHT
  );
}

function calculateVelocityMetrics(engagementHeat: number, ageHours?: number) {
  if (ageHours === undefined || engagementHeat <= 0) {
    return {
      heatPerHour: 0,
      bonus: 0
    };
  }

  const effectiveAgeHours = Math.max(ageHours, VELOCITY_AGE_FLOOR_HOURS);
  const earlyFactor = Math.max(0, (VELOCITY_WINDOW_HOURS - effectiveAgeHours) / VELOCITY_WINDOW_HOURS);
  const heatPerHour = engagementHeat / effectiveAgeHours;
  const confidence = Math.min(1, engagementHeat / VELOCITY_FULL_CONFIDENCE_HEAT);

  return {
    heatPerHour,
    bonus: heatPerHour * VELOCITY_BONUS_MULTIPLIER * earlyFactor * confidence
  };
}

function isExplosiveVelocity(
  video: Video,
  velocity: ReturnType<typeof calculateVelocityMetrics>,
  ageHours?: number
) {
  return (
    ageHours !== undefined &&
    ageHours <= EXPLOSIVE_MAX_AGE_HOURS &&
    video.stats.likes >= EXPLOSIVE_MIN_LIKES &&
    velocity.heatPerHour >= EXPLOSIVE_MIN_HEAT_PER_HOUR
  );
}

function isFastRisingVelocity(
  video: Video,
  velocity: ReturnType<typeof calculateVelocityMetrics>,
  ageHours?: number
) {
  return (
    ageHours !== undefined &&
    ageHours <= FAST_RISING_MAX_AGE_HOURS &&
    video.stats.likes >= FAST_RISING_MIN_LIKES &&
    velocity.heatPerHour >= FAST_RISING_MIN_HEAT_PER_HOUR
  );
}

function formatCompactCount(value: number) {
  if (value >= 10000) return `${Math.round(value / 1000) / 10}万`;
  if (value >= 1000) return `${Math.round(value / 100) / 10}k`;
  return String(value);
}

function formatSignalAge(ageHours?: number) {
  if (ageHours === undefined || ageHours < 1) return "1h内";
  return `${Math.max(1, Math.round(ageHours))}h`;
}

function stripVideoRaw(video: Video): VideoListItem {
  const copy = { ...video };
  delete copy.raw;
  delete copy.hotlistTrend;
  delete copy.hotlistSurge;
  return copy;
}

function isVideoInWindow(video: Video, window: HotlistWindow) {
  const publishedAt = getPublishedTime(video);
  return publishedAt !== null && publishedAt >= window.fromTime && publishedAt <= window.toTime;
}

function comparePublishedAtDesc(left: VideoListItem, right: VideoListItem) {
  return (getPublishedTime(right) ?? 0) - (getPublishedTime(left) ?? 0);
}

function getVideoAgeHours(video: Video | VideoListItem) {
  const publishedAt = getPublishedTime(video);
  if (publishedAt === null) return undefined;
  const ageMs = Date.now() - publishedAt;
  if (!Number.isFinite(ageMs) || ageMs < 0) return 0;
  return Math.round(ageMs / 36_000) / 100;
}

function getPublishedTime(video: Pick<Video, "publishedAt">) {
  if (!video.publishedAt) return null;
  const time = new Date(video.publishedAt).getTime();
  return Number.isFinite(time) ? time : null;
}

function extractTags(title: string) {
  const tags: string[] = [];
  const seen = new Set<string>();

  for (const match of title.matchAll(/#[^\s#，。！？、；;,.!?]+/g)) {
    const tag = match[0];
    if (seen.has(tag)) continue;
    seen.add(tag);
    tags.push(tag);
    if (tags.length >= 4) break;
  }

  return tags;
}

function clampInteger(value: unknown, min: number, max: number, fallback: number) {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(number)));
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  run: (item: T, index: number) => Promise<R>
) {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(Math.max(concurrency, 1), items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIndex < items.length) {
        const currentIndex = nextIndex;
        nextIndex += 1;
        results[currentIndex] = await run(items[currentIndex], currentIndex);
      }
    })
  );
  return results;
}

function resolveRefreshConcurrency(accountCount: number) {
  if (accountCount <= 1) return 1;
  const parsed = Number.parseInt(process.env.DOUYIN_HOTLIST_REFRESH_CONCURRENCY || "", 10);
  const fallback = DEFAULT_REFRESH_CONCURRENCY;
  const value = Number.isFinite(parsed) ? parsed : fallback;
  return Math.min(accountCount, Math.max(1, Math.min(value, MAX_REFRESH_CONCURRENCY)));
}

function toDateInputValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function throwIfAborted(signal?: AbortSignal) {
  if (!signal?.aborted) return;
  const error = new Error("任务已停止");
  error.name = "AbortError";
  throw error;
}

function isAbortError(error: unknown) {
  return error instanceof Error && (error.name === "AbortError" || /aborted|任务已停止/i.test(error.message));
}
