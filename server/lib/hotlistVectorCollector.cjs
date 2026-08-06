const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const THREE_DAYS_MS = 72 * 60 * 60 * 1000;
const FAILED_RETRY_MS = 6 * 60 * 60 * 1000;
const STATUS_HISTORY_LIMIT = 20;

function asPositiveNumber(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function wait(ms) {
  return new Promise(function(resolve) { setTimeout(resolve, ms); });
}

function compactError(error) {
  const text = error instanceof Error ? error.message : String(error || 'unknown error');
  return text.replace(/\s+/g, ' ').trim().slice(0, 800);
}

function vectorIdFor(item) {
  const source = String(item.videoId || item.url || item.title || 'unknown');
  const digest = crypto.createHash('sha1').update(source).digest('hex').slice(0, 24);
  return 'hotlist-douyin-' + digest;
}

function normalizeHotlistItems(response, minLikes) {
  const seen = new Set();
  return (Array.isArray(response && response.items) ? response.items : [])
    .map(function(rankItem) {
      const video = rankItem && rankItem.video || {};
      const account = rankItem && rankItem.account || {};
      return {
        videoId: String(video.id || '').trim(),
        account: String(account.name || video.author || '视频热榜').trim() || '视频热榜',
        title: String(video.title || '').trim(),
        url: String(video.url || '').trim(),
        downloadUrl: String(video.downloadUrl || '').trim(),
        publishedAt: String(video.publishedAt || '').trim(),
        likes: Number(video.stats && video.stats.likes) || 0,
        views: Number(video.stats && video.stats.views) || 0,
        comments: Number(video.stats && video.stats.comments) || 0,
        favorites: Number(video.stats && video.stats.favorites) || 0,
        shares: Number(video.stats && video.stats.shares) || 0,
        tags: Array.isArray(rankItem && rankItem.tags) ? rankItem.tags.filter(Boolean).map(String) : []
      };
    })
    .filter(function(item) {
      if (item.likes < minLikes || !item.url) return false;
      const key = item.videoId || item.url;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort(function(left, right) { return right.likes - left.likes; });
}

function createHotlistVectorCollector(options) {
  const root = options.root;
  const routes = options.routes;
  const runPython = options.runPython;
  const logger = options.logger || console;
  const stateDir = path.join(root, 'data');
  const statePath = path.join(stateDir, 'hotlist-vector-collector.json');
  const enabled = String(process.env.HOTLIST_VECTOR_COLLECT_ENABLED || '1').toLowerCase() !== '0'
    && String(process.env.HOTLIST_VECTOR_COLLECT_ENABLED || '1').toLowerCase() !== 'false';
  const intervalMs = asPositiveNumber(process.env.HOTLIST_VECTOR_INTERVAL_HOURS, 72) * 60 * 60 * 1000;
  const failedRetryMs = asPositiveNumber(process.env.HOTLIST_VECTOR_FAILED_RETRY_HOURS, 6) * 60 * 60 * 1000;
  const minLikes = Math.floor(asPositiveNumber(process.env.HOTLIST_VECTOR_MIN_LIKES, 100000));
  const windowDays = Math.floor(asPositiveNumber(process.env.HOTLIST_VECTOR_WINDOW_DAYS, 3));
  const refreshFirst = String(process.env.HOTLIST_VECTOR_REFRESH_FIRST || '1').toLowerCase() !== '0'
    && String(process.env.HOTLIST_VECTOR_REFRESH_FIRST || '1').toLowerCase() !== 'false';
  const initialDelayMs = asPositiveNumber(process.env.HOTLIST_VECTOR_INITIAL_DELAY_MS, 90000);
  const refreshTimeoutMs = asPositiveNumber(process.env.HOTLIST_VECTOR_REFRESH_TIMEOUT_MINUTES, 45) * 60 * 1000;
  let runningPromise = null;
  let timer = null;
  let nextRunAt = null;
  let activeRun = null;

  function defaultState() {
    return { version: 1, lastSuccessfulAt: null, lastFinishedAt: null, runs: [], items: {} };
  }

  function readState() {
    try {
      return Object.assign(defaultState(), JSON.parse(fs.readFileSync(statePath, 'utf8')));
    } catch (error) {
      return defaultState();
    }
  }

  function writeState(state) {
    fs.mkdirSync(stateDir, { recursive: true });
    const tempPath = statePath + '.' + process.pid + '.tmp';
    fs.writeFileSync(tempPath, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tempPath, statePath);
  }

  function invokeRoute(routePath, body, timeoutMs) {
    return new Promise(function(resolve, reject) {
      const route = routes[routePath];
      if (typeof route !== 'function') {
        reject(new Error('route unavailable: ' + routePath));
        return;
      }
      let settled = false;
      const timeout = setTimeout(function() {
        if (settled) return;
        settled = true;
        reject(new Error('route timeout: ' + routePath));
      }, timeoutMs || 60000);
      try {
        route(body || {}, function(result) {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          if (result && result.error) reject(new Error(result.error));
          else resolve(result || {});
        });
      } catch (error) {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        reject(error);
      }
    });
  }

  async function refreshHotlist() {
    const started = await invokeRoute('/api/douyin-hotlist', {
      _method: 'POST',
      action: 'startRefresh',
      windowDays: windowDays,
      limit: 60
    }, 60000);
    const taskId = started && started.task && started.task.id;
    const deadline = Date.now() + refreshTimeoutMs;
    while (Date.now() < deadline) {
      const status = await invokeRoute('/api/douyin-hotlist', {
        _method: 'POST',
        action: 'refreshStatus'
      }, 30000);
      const task = status && status.task;
      if (!task) throw new Error('热榜刷新任务未返回状态');
      if (taskId && task.id !== taskId && task.status === 'running') {
        await wait(5000);
        continue;
      }
      if (task.status === 'completed') return task;
      if (task.status === 'failed') throw new Error(task.error || '热榜刷新失败');
      await wait(10000);
    }
    throw new Error('热榜刷新超过等待时限');
  }

  function hasStoredTranscript(result) {
    const item = result && (result.item || result.data);
    return Boolean(result && result.success && item && String(item.content || item.text || '').trim());
  }

  async function transcribe(item) {
    const firstUrl = item.downloadUrl || item.url;
    let result = await runPython('transcribe_douyin.py', 'transcribe', { url: firstUrl }, 300);
    if ((!result || !result.text) && item.downloadUrl && item.url && item.downloadUrl !== item.url) {
      result = await runPython('transcribe_douyin.py', 'transcribe', { url: item.url }, 300);
    }
    const text = String(result && result.text || '').trim();
    if (!text) throw new Error(result && result.error || '视频未返回转写文本');
    if (text.indexOf('transcript_exists:') === 0) throw new Error('转写结果仅返回了临时文件路径');
    return { text: text, source: String(result && result.source || 'douyin-transcribe') };
  }

  async function addToVector(item, vectorId, transcript) {
    const metrics = [
      '点赞' + item.likes,
      item.views ? '播放' + item.views : '',
      item.comments ? '评论' + item.comments : '',
      item.favorites ? '收藏' + item.favorites : '',
      item.shares ? '转发' + item.shares : ''
    ].filter(Boolean).join('｜');
    const tags = ['视频热榜', '10万赞', '爆款', '抖音', '自动采集'].concat(item.tags || []);
    const result = await runPython('chroma_db.py', 'add', {
      collection: 'wenan',
      params: {
        id: vectorId,
        text: transcript.text,
        account: item.account,
        scene: '爆款转写',
        type: 'hotlist_transcript',
        source: '抖音视频热榜｜' + metrics + (item.publishedAt ? '｜发布于' + item.publishedAt : ''),
        hook: item.title,
        golden_line: '',
        progression: metrics,
        marketing_target: '',
        content_direction: item.title,
        case_tags: Array.from(new Set(tags)).join(','),
        link: item.url
      }
    }, 60);
    if (!result || result.error || result.success === false) {
      throw new Error(result && result.error || '写入文案向量库失败');
    }
  }

  async function executeRun(runOptions) {
    const state = readState();
    const now = new Date();
    const run = {
      id: 'hotlist-vector-' + now.getTime(),
      trigger: runOptions && runOptions.trigger || 'schedule',
      status: 'running',
      startedAt: now.toISOString(),
      finishedAt: null,
      thresholdLikes: minLikes,
      windowDays: windowDays,
      refresh: { status: 'skipped', error: '' },
      candidates: 0,
      transcribed: 0,
      inserted: 0,
      skipped: 0,
      failed: 0,
      details: []
    };
    activeRun = run;
    state.runs.unshift(run);
    state.runs = state.runs.slice(0, STATUS_HISTORY_LIMIT);
    writeState(state);

    try {
      const shouldRefresh = runOptions && runOptions.refresh !== undefined
        ? Boolean(runOptions.refresh)
        : refreshFirst;
      if (shouldRefresh) {
        run.refresh.status = 'running';
        writeState(state);
        try {
          const task = await refreshHotlist();
          run.refresh = { status: 'completed', completed: task.completed || 0, failed: task.failed || 0, error: '' };
        } catch (error) {
          run.refresh = { status: 'failed', error: compactError(error) };
          logger.warn('hotlist vector collector refresh failed; using stored hotlist', error);
        }
      }

      const hotlist = await invokeRoute('/api/douyin-hotlist', {
        _method: 'GET',
        windowDays: windowDays
      }, 120000);
      let candidates = normalizeHotlistItems(hotlist, minLikes);
      const requestedLimit = Number(runOptions && runOptions.limit);
      if (Number.isFinite(requestedLimit) && requestedLimit > 0) candidates = candidates.slice(0, Math.floor(requestedLimit));
      run.candidates = candidates.length;
      writeState(state);

      for (const item of candidates) {
        const vectorId = vectorIdFor(item);
        const detail = {
          vectorId: vectorId,
          videoId: item.videoId,
          account: item.account,
          title: item.title,
          url: item.url,
          likes: item.likes,
          status: 'running',
          error: ''
        };
        run.details.push(detail);
        try {
          const existing = await runPython('chroma_combined.py', 'get', {
            collection: 'wenan',
            id: vectorId
          }, 30);
          if (hasStoredTranscript(existing)) {
            detail.status = 'skipped';
            run.skipped += 1;
          } else {
            const transcript = await transcribe(item);
            run.transcribed += 1;
            await addToVector(item, vectorId, transcript);
            detail.status = 'completed';
            detail.transcriptLength = transcript.text.length;
            detail.transcriptSource = transcript.source;
            run.inserted += 1;
          }
          state.items[vectorId] = Object.assign({}, detail, { updatedAt: new Date().toISOString() });
        } catch (error) {
          detail.status = 'failed';
          detail.error = compactError(error);
          run.failed += 1;
          state.items[vectorId] = Object.assign({}, detail, { updatedAt: new Date().toISOString() });
          logger.warn('hotlist vector item failed', { videoId: item.videoId, error: detail.error });
        }
        writeState(state);
      }

      if (run.failed > 0 && run.inserted === 0 && run.skipped === 0) run.status = 'failed';
      else if (run.failed > 0 || run.refresh.status === 'failed') run.status = 'partial';
      else run.status = 'completed';
    } catch (error) {
      run.status = 'failed';
      run.error = compactError(error);
      logger.error('hotlist vector collector failed', error);
    } finally {
      run.finishedAt = new Date().toISOString();
      state.lastFinishedAt = run.finishedAt;
      if (run.status === 'completed') state.lastSuccessfulAt = run.finishedAt;
      writeState(state);
      activeRun = null;
    }
    scheduleNext();
    return run;
  }

  function run(runOptions) {
    if (runningPromise) return runningPromise;
    runningPromise = executeRun(runOptions || {}).finally(function() { runningPromise = null; });
    return runningPromise;
  }

  function scheduleNext() {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!enabled) {
      nextRunAt = null;
      return;
    }
    const state = readState();
    const lastRun = state.runs && state.runs[0];
    const base = state.lastSuccessfulAt || state.lastFinishedAt;
    const retryDelay = lastRun && lastRun.status !== 'completed' ? failedRetryMs : intervalMs;
    let dueAt = base ? new Date(base).getTime() + retryDelay : Date.now() + initialDelayMs;
    if (!Number.isFinite(dueAt)) dueAt = Date.now() + initialDelayMs;
    const delay = Math.max(1000, dueAt - Date.now());
    nextRunAt = new Date(Date.now() + delay).toISOString();
    timer = setTimeout(function() {
      run({ trigger: 'schedule' }).catch(function(error) {
        logger.error('scheduled hotlist vector collector failed', error);
        scheduleNext();
      });
    }, Math.min(delay, 0x7fffffff));
    if (timer && typeof timer.unref === 'function') timer.unref();
  }

  function status() {
    const state = readState();
    return {
      enabled: enabled,
      running: Boolean(runningPromise),
      intervalHours: intervalMs / 3600000,
      thresholdLikes: minLikes,
      windowDays: windowDays,
      refreshFirst: refreshFirst,
      nextRunAt: nextRunAt,
      activeRun: activeRun,
      lastSuccessfulAt: state.lastSuccessfulAt,
      lastFinishedAt: state.lastFinishedAt,
      runs: (state.runs || []).slice(0, 10)
    };
  }

  function recoverInterruptedRuns() {
    const state = readState();
    let changed = false;
    const recoveredAt = new Date().toISOString();
    (state.runs || []).forEach(function(run) {
      if (run && run.status === 'running') {
        run.status = 'failed';
        run.error = run.error || '服务重启，上一轮任务已中断';
        run.finishedAt = run.finishedAt || recoveredAt;
        changed = true;
      }
    });
    if (changed) writeState(state);
  }

  return {
    start: function() { recoverInterruptedRuns(); scheduleNext(); },
    stop: function() { if (timer) clearTimeout(timer); timer = null; nextRunAt = null; },
    run: run,
    status: status,
    routes: {
      '/api/vector/hotlist-collector/status': function(body, cb) { cb(status()); },
      '/api/vector/hotlist-collector/run': function(body, cb) {
        if (runningPromise) { cb({ accepted: true, running: true, status: status() }); return; }
        const refresh = body && Object.prototype.hasOwnProperty.call(body, 'refresh')
          ? Boolean(body.refresh === true || body.refresh === 'true' || body.refresh === 1 || body.refresh === '1')
          : undefined;
        const runOptions = { trigger: 'manual', limit: body && body.limit };
        if (refresh !== undefined) runOptions.refresh = refresh;
        run(runOptions).catch(function(error) {
          logger.error('manual hotlist vector collector failed', error);
        });
        cb({ accepted: true, running: true });
      }
    }
  };
}

module.exports = createHotlistVectorCollector;
module.exports._private = {
  normalizeHotlistItems,
  vectorIdFor,
  THREE_DAYS_MS,
  FAILED_RETRY_MS
};
