const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');
const { spawn } = require('child_process');
const { buildProxyEnv, proxyAgentForUrl } = require('./proxy.cjs');

const VIDEO_EXTS = ['.mp4', '.mov', '.webm', '.avi', '.mkv', '.flv', '.wmv', '.m4v'];
const IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp'];
const BILI_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36';

function isWindows() {
  return process.platform === 'win32';
}

function isExecutableFile(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return false;
    const stat = fs.statSync(filePath);
    return stat.isFile() && stat.size > 0;
  } catch(e) {
    return false;
  }
}

function pathCandidates(command, extra) {
  const candidates = [];
  const seen = new Set();
  function add(item) {
    if (!item || seen.has(item)) return;
    seen.add(item);
    candidates.push(item);
  }

  (extra || []).forEach(add);

  if (path.isAbsolute(command)) {
    add(command);
    return candidates;
  }

  const exts = isWindows() ? ['.exe', '.cmd', '.bat', ''] : [''];
  const names = exts.map(ext => command.toLowerCase().endsWith(ext) ? command : command + ext);
  String(process.env.PATH || '').split(path.delimiter).filter(Boolean).forEach(dir => {
    names.forEach(name => add(path.join(dir, name)));
  });
  return candidates;
}

function findCommand(command, extra) {
  return pathCandidates(command, extra).find(isExecutableFile) || '';
}

function bilibiliCookiesFile() {
  const candidates = [
    process.env.BILIBILI_COOKIES_FILE,
    process.env.APPDATA && path.join(process.env.APPDATA, 'ChangWanContentBoard', 'auth', 'bilibili-cookies.txt')
  ];
  return candidates.find(isExecutableFile) || '';
}

function bilibiliCookies() {
  const file = bilibiliCookiesFile();
  if (!file) return { file: '', header: '', session: 'missing' };
  const now = Math.floor(Date.now() / 1000);
  const pairs = [];
  let session = 'missing';
  try {
    String(fs.readFileSync(file, 'utf8')).split(/\r?\n/).forEach(rawLine => {
      const line = rawLine.replace(/^#HttpOnly_/, '');
      if (!line || line.startsWith('#')) return;
      const columns = line.split('\t');
      if (columns.length < 7) return;
      const expires = Number(columns[4] || 0);
      const name = columns[5];
      const value = columns.slice(6).join('\t');
      const live = !expires || expires > now;
      if (name === 'SESSDATA') session = live ? 'valid' : 'expired';
      if (live && name && value) pairs.push(name + '=' + value);
    });
  } catch(e) {
    return { file, header: '', session: 'unreadable' };
  }
  return { file, header: pairs.join('; '), session };
}

function localJson(url, options) {
  return new Promise(resolve => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch (e) {
      resolve({ ok: false, error: 'invalid local URL' });
      return;
    }
    if (!['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname)) {
      resolve({ ok: false, error: 'local endpoint required' });
      return;
    }
    const settings = options && typeof options === 'object' ? options : {};
    const payload = settings.body === undefined
      ? ''
      : typeof settings.body === 'string' ? settings.body : JSON.stringify(settings.body);
    const client = parsed.protocol === 'https:' ? https : http;
    const req = client.request(parsed, {
      method: settings.method || 'GET',
      headers: Object.assign({}, settings.headers, payload ? {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      } : {})
    }, res => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          resolve({ ok: false, error: 'HTTP ' + res.statusCode });
          return;
        }
        try { resolve({ ok: true, data: JSON.parse(data) }); }
        catch (e) { resolve({ ok: false, error: 'invalid local JSON' }); }
      });
    });
    req.on('error', err => resolve({ ok: false, error: err.message || String(err) }));
    req.setTimeout(settings.timeout || 3000, () => req.destroy(new Error('local request timeout')));
    if (payload) req.write(payload);
    req.end();
  });
}

function writeBilibiliCookiesFile(cookies) {
  const file = process.env.BILIBILI_COOKIES_FILE
    || process.env.APPDATA && path.join(process.env.APPDATA, 'ChangWanContentBoard', 'auth', 'bilibili-cookies.txt');
  if (!file) return { ok: false, error: 'Bilibili cookie file path unavailable' };
  const items = (cookies || [])
    .filter(cookie => /(^|\.)bilibili\.com$/i.test(String(cookie.domain || '')))
    .filter(cookie => cookie.name && cookie.value);
  if (!items.some(cookie => cookie.name === 'SESSDATA')) {
    return { ok: false, error: 'data collection browser is not logged in' };
  }
  const lines = [
    '# Netscape HTTP Cookie File',
    '# Synced from the data collection Profile 1 browser bridge',
    ''
  ];
  items.sort((a, b) => String(a.name).localeCompare(String(b.name))).forEach(cookie => {
    const domain = String(cookie.domain || '.bilibili.com');
    const fileDomain = cookie.httpOnly ? '#HttpOnly_' + domain : domain;
    const includeSubdomains = domain.startsWith('.') ? 'TRUE' : 'FALSE';
    const secure = cookie.secure ? 'TRUE' : 'FALSE';
    const rawExpires = cookie.expirationDate === undefined ? cookie.expires : cookie.expirationDate;
    const expires = Number(rawExpires) > 0 ? Math.floor(Number(rawExpires)) : 0;
    lines.push([
      fileDomain,
      includeSubdomains,
      cookie.path || '/',
      secure,
      expires,
      cookie.name,
      cookie.value
    ].join('\t'));
  });
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const backup = file + '.bak-before-profile-sync';
    if (fs.existsSync(file) && !fs.existsSync(backup)) fs.copyFileSync(file, backup);
    const temp = file + '.tmp';
    fs.writeFileSync(temp, lines.join('\n') + '\n', { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(temp, file);
    return { ok: true, file, count: items.length };
  } catch (e) {
    return { ok: false, error: e.message || String(e) };
  }
}

function openCliProfileId(status) {
  const connected = status && Array.isArray(status.profiles)
    ? status.profiles.filter(profile => profile && profile.extensionConnected && profile.contextId)
    : [];
  const configured = String(process.env.BILIBILI_DOWNLOAD_OPENCLI_PROFILE || 'collector-link-crawl').trim();
  let configuredId = configured;
  const configFile = process.env.OPENCLI_BROWSER_PROFILES_FILE
    || process.env.USERPROFILE && path.join(process.env.USERPROFILE, '.opencli', 'browser-profiles.json');
  try {
    if (configFile && fs.existsSync(configFile)) {
      const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
      configuredId = config && config.aliases && config.aliases[configured] || configured;
    }
  } catch (e) {}
  if (connected.some(profile => profile.contextId === configuredId)) return configuredId;
  // Profile 1 is normally the only bridge opened for downloading. This keeps
  // downloads working after an extension reinstall changes its opaque id.
  if (connected.length === 1) return connected[0].contextId;
  return '';
}

async function syncBilibiliCookiesFromDataCollectionBrowser() {
  const base = String(process.env.OPENCLI_DAEMON_URL || 'http://127.0.0.1:19825').replace(/\/+$/, '');
  const headers = { 'X-OpenCLI': '1' };
  const status = await localJson(base + '/status', { headers, timeout: 2500 });
  if (!status.ok || !status.data) {
    return { ok: false, skipped: true, error: status.error || 'data collection browser bridge is not running' };
  }
  const contextId = openCliProfileId(status.data);
  if (!contextId) {
    return { ok: false, skipped: true, error: 'data collection Profile 1 is not connected' };
  }
  const command = await localJson(base + '/command', {
    method: 'POST',
    headers,
    timeout: 7000,
    body: {
      id: 'bilibili_cookie_sync_' + process.pid + '_' + Date.now(),
      action: 'cookies',
      domain: 'bilibili.com',
      contextId,
      session: 'bilibili-download',
      timeout: 5
    }
  });
  if (!command.ok || !command.data || !command.data.ok) {
    return { ok: false, error: command.error || command.data && command.data.error || 'Profile 1 cookie sync failed' };
  }
  return writeBilibiliCookiesFile(command.data.data || []);
}

function runCommand(command, args, options) {
  return new Promise(resolve => {
    const useCmd = isWindows() && /\.cmd$/i.test(command);
    const spawnCommand = useCmd ? (process.env.ComSpec || 'cmd.exe') : command;
    const spawnArgs = useCmd ? ['/d', '/s', '/c', command].concat(args || []) : (args || []);
    const proc = spawn(spawnCommand, spawnArgs, {
      cwd: options && options.cwd || process.cwd(),
      env: buildProxyEnv(process.env),
      windowsHide: true
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      try { proc.kill(); } catch(e) {}
      resolve({ ok: false, code: -1, stdout, stderr: stderr + '\ntimeout' });
    }, options && options.timeout || 30000);

    proc.stdout.on('data', chunk => { stdout += chunk.toString('utf8'); });
    proc.stderr.on('data', chunk => { stderr += chunk.toString('utf8'); });
    proc.on('error', err => {
      clearTimeout(timer);
      resolve({ ok: false, code: -1, stdout, stderr: err.message });
    });
    proc.on('close', code => {
      clearTimeout(timer);
      resolve({ ok: code === 0, code, stdout, stderr });
    });
  });
}

function walkFiles(dir) {
  const files = [];
  if (!fs.existsSync(dir)) return files;
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch(e) {
    return files;
  }
  entries.forEach(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push.apply(files, walkFiles(full));
    else if (entry.isFile()) files.push(full);
  });
  return files;
}

function getMediaKind(filePath) {
  const ext = path.extname(filePath || '').toLowerCase();
  if (VIDEO_EXTS.includes(ext)) return 'video';
  if (IMAGE_EXTS.includes(ext)) return 'image';
  return '';
}

function newMediaFiles(outputDir, before) {
  const old = before || new Set();
  return walkFiles(outputDir)
    .filter(file => !old.has(file))
    .filter(file => getMediaKind(file))
    .sort((a, b) => {
      try { return fs.statSync(b).size - fs.statSync(a).size; }
      catch(e) { return 0; }
    });
}

function matchingBilibiliMediaFiles(outputDir, bvid, page) {
  const id = String(bvid || '').toLowerCase();
  if (!id) return [];
  const requestedPage = Number(page || 0);
  const pagePattern = requestedPage > 1
    ? new RegExp('(?:^|[_\\-.])p' + requestedPage + '(?:[_\\-.]|$)', 'i')
    : null;
  return walkFiles(outputDir)
    .filter(file => getMediaKind(file) === 'video')
    .filter(file => path.basename(file).toLowerCase().includes(id))
    .filter(file => !pagePattern || pagePattern.test(path.basename(file)))
    .sort((a, b) => {
      try { return fs.statSync(b).size - fs.statSync(a).size; }
      catch(e) { return 0; }
    });
}

function printedMediaFiles(stdout) {
  return String(stdout || '').split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .filter(file => path.isAbsolute(file) && fs.existsSync(file) && getMediaKind(file));
}

function detectTools(root) {
  const toolsDir = path.join(root || process.cwd(), 'tools');
  const openCliDefault = 'C:\\Users\\Administrator\\AppData\\Roaming\\npm\\opencli.cmd';
  return {
    bbdown: findCommand(process.env.USAGI_BBDOWN_PATH || 'BBDown', [
      process.env.BBDOWN_PATH,
      path.join(toolsDir, 'BBDown', 'BBDown.exe'),
      path.join(toolsDir, 'bbdown', 'BBDown.exe')
    ]),
    ytdlp: findCommand(process.env.USAGI_YTDLP_PATH || 'yt-dlp', [
      process.env.YTDLP_PATH,
      path.join(toolsDir, 'yt-dlp.exe'),
      path.join(toolsDir, 'yt-dlp', 'yt-dlp.exe')
    ]),
    opencli: findCommand(process.env.USAGI_OPENCLI_PATH || openCliDefault, [
      openCliDefault
    ]),
    ffmpeg: findCommand('ffmpeg', []),
    ffprobe: findCommand('ffprobe', [])
  };
}

function profileIsConnected(output, alias) {
  return String(output || '').split(/\r?\n/).some(line =>
    line.includes(alias) && /connected/i.test(line) && !/not connected|disconnected/i.test(line)
  );
}

function normalizeLog(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().slice(0, 1200);
}

function safeFilename(value) {
  return String(value || 'bilibili-video')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 120)
    .replace(/^_+|_+$/g, '') || 'bilibili-video';
}

function parseBilibiliPage(input) {
  const source = input && typeof input === 'object' ? input : { url: input };
  const directPage = Number(source.page || source.p || 0);
  const directCid = Number(source.cid || 0);
  const result = {
    page: Number.isFinite(directPage) && directPage > 0 ? Math.floor(directPage) : 0,
    cid: Number.isFinite(directCid) && directCid > 0 ? Math.floor(directCid) : 0
  };
  const rawUrl = String(source.url || '');
  try {
    const parsed = new URL(rawUrl);
    const urlPage = Number(parsed.searchParams.get('p') || parsed.searchParams.get('page') || 0);
    const urlCid = Number(parsed.searchParams.get('cid') || 0);
    if (!result.page && Number.isFinite(urlPage) && urlPage > 0) result.page = Math.floor(urlPage);
    if (!result.cid && Number.isFinite(urlCid) && urlCid > 0) result.cid = Math.floor(urlCid);
  } catch(e) {}
  return result;
}

function downloadUrlForBvid(bvid, fallbackUrl, page) {
  const rawUrl = String(fallbackUrl || '');
  if (bvid && rawUrl && rawUrl.toLowerCase().includes(String(bvid).toLowerCase())) return rawUrl;
  if (bvid && Number(page) > 1) return 'https://www.bilibili.com/video/' + bvid + '?p=' + Math.floor(Number(page));
  if (bvid) return 'https://www.bilibili.com/video/' + bvid;
  return String(fallbackUrl || '');
}

function getJson(url, headers, timeout) {
  return new Promise(resolve => {
    const req = https.get(url, { headers: headers || {}, agent: proxyAgentForUrl(url) }, res => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          resolve({ ok: false, error: 'HTTP ' + res.statusCode + ': ' + data.slice(0, 240) });
          return;
        }
        try { resolve({ ok: true, data: JSON.parse(data) }); }
        catch (e) { resolve({ ok: false, error: 'JSON parse failed: ' + data.slice(0, 240) }); }
      });
    });
    req.on('error', err => resolve({ ok: false, error: err.message || String(err) }));
    req.setTimeout(timeout || 30000, () => req.destroy(new Error('request timeout')));
  });
}

function downloadHttpFile(url, filePath, headers, timeout, redirects) {
  return new Promise(resolve => {
    const req = https.get(url, { headers: headers || {}, agent: proxyAgentForUrl(url) }, res => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && (redirects || 0) < 5) {
        res.resume();
        const nextUrl = new URL(res.headers.location, url).toString();
        downloadHttpFile(nextUrl, filePath, headers, timeout, (redirects || 0) + 1).then(resolve);
        return;
      }
      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume();
        resolve({ ok: false, error: 'HTTP ' + res.statusCode });
        return;
      }
      const stream = fs.createWriteStream(filePath);
      res.pipe(stream);
      stream.on('finish', () => {
        stream.close(() => resolve({ ok: true, file: filePath }));
      });
      stream.on('error', err => {
        try { fs.unlinkSync(filePath); } catch(e) {}
        resolve({ ok: false, error: err.message || String(err) });
      });
    });
    req.on('error', err => {
      try { fs.unlinkSync(filePath); } catch(e) {}
      resolve({ ok: false, error: err.message || String(err) });
    });
    req.setTimeout(timeout || 15 * 60 * 1000, () => req.destroy(new Error('download timeout')));
  });
}

function qualityNumber(value) {
  const text = String(value || '').toLowerCase();
  if (text.includes('1080')) return 80;
  if (text.includes('720')) return 64;
  if (text.includes('480')) return 32;
  return 64;
}

function requestedVideoHeight(value) {
  const text = String(value || '').toLowerCase();
  if (text.includes('1080')) return 1080;
  if (text.includes('720')) return 720;
  if (text.includes('480')) return 480;
  return 0;
}

async function probeVideoResolution(ffprobe, filePath) {
  if (!ffprobe || !filePath || !fs.existsSync(filePath)) return null;
  const result = await runCommand(ffprobe, [
    '-v', 'error',
    '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height',
    '-of', 'json',
    filePath
  ], { timeout: 30000 });
  if (!result.ok) return null;
  try {
    const stream = (JSON.parse(result.stdout).streams || [])[0] || {};
    const width = Number(stream.width || 0);
    const height = Number(stream.height || 0);
    return width > 0 && height > 0 ? { width, height } : null;
  } catch(e) {
    return null;
  }
}

function resolutionMeetsQuality(resolution, requestedHeight) {
  if (!resolution || !requestedHeight) return true;
  const shortEdge = Math.min(resolution.width, resolution.height);
  const longEdge = Math.max(resolution.width, resolution.height);
  return shortEdge >= requestedHeight || longEdge >= Math.round(requestedHeight * 16 / 9);
}

async function verifyDownloadedQuality(result, tools, input) {
  if (!Array.isArray(result.files) || !result.files.length) return result;
  const requestedHeight = requestedVideoHeight(input.quality);
  const resolutions = [];
  for (const file of result.files) {
    if (getMediaKind(file) !== 'video') continue;
    const resolution = await probeVideoResolution(tools.ffprobe, file);
    if (resolution) resolutions.push(Object.assign({ file }, resolution));
  }
  result.resolutions = resolutions;
  if (!resolutions.length) return result;
  const best = resolutions.sort((a, b) => (b.width * b.height) - (a.width * a.height))[0];
  result.files = result.files.filter(file => file === best.file || getMediaKind(file) !== 'video');
  result.ok = true;
  result.error = '';
  result.requestedHeight = requestedHeight;
  result.actualResolution = { width: best.width, height: best.height };
  result.qualityFallback = Boolean(requestedHeight && !resolutionMeetsQuality(best, requestedHeight));
  result.meetsRequestedQuality = !result.qualityFallback;
  result.warning = result.qualityFallback
    ? '源视频清晰度为 ' + best.width + 'x' + best.height + '，已按原始可用画质返回。'
    : '';
  return result;
}

async function validateBilibiliSession(cookies) {
  const localStatus = cookies && cookies.session || 'missing';
  if (!cookies || !cookies.header || localStatus !== 'valid') {
    return { status: localStatus, loggedIn: false };
  }
  const result = await getJson('https://api.bilibili.com/x/web-interface/nav', {
    'User-Agent': BILI_UA,
    'Referer': 'https://www.bilibili.com/',
    Cookie: cookies.header
  }, 15000);
  if (!result.ok) {
    return { status: 'unknown', loggedIn: false, error: result.error || 'session validation failed' };
  }
  const payload = result.data || {};
  const loggedIn = payload.code === 0 && Boolean(payload.data && payload.data.isLogin);
  return {
    status: loggedIn ? 'valid' : 'invalid',
    loggedIn,
    code: payload.code,
    message: payload.message || ''
  };
}

async function tryBilibiliPlayurl(input) {
  if (!input.bvid) return { ok: false, skipped: true, tool: 'BiliPlayurl', error: 'BVID required' };
  const pageInfo = parseBilibiliPage(input);
  const requestedPage = pageInfo.page || 1;
  const pageUrl = downloadUrlForBvid(input.bvid, input.url, requestedPage);
  const cookies = bilibiliCookies();
  const headers = {
    'User-Agent': BILI_UA,
    'Referer': 'https://www.bilibili.com/'
  };
  if (cookies.header) headers.Cookie = cookies.header;
  const view = await getJson('https://api.bilibili.com/x/web-interface/view?bvid=' + encodeURIComponent(input.bvid), headers, 30000);
  if (!view.ok) return { ok: false, tool: 'BiliPlayurl', files: [], error: 'view api failed: ' + view.error };
  const data = view.data && view.data.data || {};
  const aid = data.aid;
  const pages = Array.isArray(data.pages) ? data.pages : [];
  const selectedPage = pages.find(item => Number(item && item.page) === requestedPage) || pages[requestedPage - 1] || null;
  if (requestedPage > 1 && !selectedPage && !pageInfo.cid) {
    return { ok: false, tool: 'BiliPlayurl', files: [], error: 'requested Bilibili page P' + requestedPage + ' was not found' };
  }
  const cid = pageInfo.cid || selectedPage && selectedPage.cid || data.cid;
  if (!aid || !cid) return { ok: false, tool: 'BiliPlayurl', files: [], error: 'view api missing aid/cid' };

  const qn = qualityNumber(input.quality);
  const playUrl = 'https://api.bilibili.com/x/player/playurl?avid=' + encodeURIComponent(aid)
    + '&cid=' + encodeURIComponent(cid)
    + '&qn=' + encodeURIComponent(qn)
    + '&fnval=0&fourk=0';
  const play = await getJson(playUrl, Object.assign({}, headers, { Referer: pageUrl }), 30000);
  if (!play.ok) return { ok: false, tool: 'BiliPlayurl', files: [], error: 'playurl api failed: ' + play.error };
  const playData = play.data && play.data.data || {};
  const durl = Array.isArray(playData.durl) && playData.durl[0];
  const mediaUrl = durl && (durl.url || durl.backup_url && durl.backup_url[0] || durl.backupUrl && durl.backupUrl[0]);
  if (!mediaUrl) return { ok: false, tool: 'BiliPlayurl', files: [], error: 'playurl api returned no progressive mp4 url' };

  const pagePart = selectedPage && selectedPage.part ? '_P' + requestedPage + '_' + selectedPage.part : (requestedPage > 1 ? '_P' + requestedPage : '');
  const name = safeFilename((data.title || input.bvid) + pagePart + '_' + input.bvid) + '.mp4';
  const filePath = path.join(input.outputDir, name);
  const downloaded = await downloadHttpFile(mediaUrl, filePath, {
    'User-Agent': BILI_UA,
    'Referer': pageUrl,
    'Origin': 'https://www.bilibili.com',
    ...(cookies.header ? { Cookie: cookies.header } : {})
  }, input.timeout || 15 * 60 * 1000);
  const files = downloaded.ok && fs.existsSync(filePath) && fs.statSync(filePath).size > 0 ? [filePath] : [];
  return {
    ok: files.length > 0,
    tool: 'BiliPlayurl',
    files,
    stdout: 'Downloaded from Bilibili playurl API, page=P' + requestedPage + ', cid=' + cid + ', quality=' + (playData.quality || qn),
    stderr: '',
    error: files.length ? '' : (downloaded.error || 'BiliPlayurl finished but no media file was produced')
  };
}

async function tryBBDown(tool, input) {
  if (!tool) return { ok: false, skipped: true, tool: 'BBDown', error: 'BBDown not installed' };
  const pageInfo = parseBilibiliPage(input);
  const url = downloadUrlForBvid(input.bvid, input.url, pageInfo.page);
  const filePattern = pageInfo.page ? '<videoTitle>_P' + pageInfo.page + '_<pageTitle>_<bvid>' : '<videoTitle>_<bvid>';
  const before = new Set(walkFiles(input.outputDir));
  const args = [
    url,
    '--work-dir',
    input.outputDir,
    '--file-pattern',
    filePattern,
    '--dfn-priority',
    input.quality || '8K 超高清, 4K 超清, HDR 真彩, 杜比视界, 1080P 高码率, 1080P 高清, 720P 高清'
  ];
  const result = await runCommand(tool, args, { timeout: input.timeout || 15 * 60 * 1000 });
  const files = newMediaFiles(input.outputDir, before);
  return {
    ok: result.ok && files.length > 0,
    tool: 'BBDown',
    command: tool,
    files,
    stdout: normalizeLog(result.stdout),
    stderr: normalizeLog(result.stderr),
    error: result.ok && !files.length ? 'BBDown finished but no media file was produced' : normalizeLog(result.stderr || result.stdout)
  };
}

async function tryYtDlp(tool, input) {
  if (!tool) return { ok: false, skipped: true, tool: 'yt-dlp', error: 'yt-dlp not installed or shim is invalid' };
  const pageInfo = parseBilibiliPage(input);
  const url = downloadUrlForBvid(input.bvid, input.url, pageInfo.page);
  const before = new Set(walkFiles(input.outputDir));
  const outPattern = path.join(input.outputDir, '%(title).100B_' + (pageInfo.page ? 'P' + pageInfo.page + '_' : '') + '%(id)s.%(ext)s');
  const cookies = bilibiliCookies();
  const requestedHeight = requestedVideoHeight(input.quality);
  if (requestedHeight >= 1080 && ['missing', 'expired', 'unreadable', 'invalid'].includes(input.bilibiliAuthStatus)) {
    return {
      ok: false,
      skipped: true,
      tool: 'yt-dlp',
      error: 'B站登录态失效，跳过必然失败的 1080P 下载重试'
    };
  }
  const format = requestedHeight
    ? 'bv*[height<=' + requestedHeight + ']+ba/bestvideo[height<=' + requestedHeight + ']+bestaudio/best[height<=' + requestedHeight + ']'
    : 'bv*+ba/bestvideo+bestaudio/best';
  const args = [
    '-f',
    format,
    '--merge-output-format',
    'mp4',
    '--no-playlist',
    '--restrict-filenames',
    '--print',
    'after_move:filepath',
    '-o',
    outPattern
  ];
  if (cookies.file) args.push('--cookies', cookies.file);
  args.push(url);
  const result = await runCommand(tool, args, { timeout: input.timeout || 15 * 60 * 1000 });
  const files = Array.from(new Set(
    newMediaFiles(input.outputDir, before)
      .concat(printedMediaFiles(result.stdout))
      .concat(result.ok ? matchingBilibiliMediaFiles(input.outputDir, input.bvid, pageInfo.page) : [])
  ));
  return {
    ok: result.ok && files.length > 0,
    tool: 'yt-dlp',
    command: tool,
    files,
    stdout: normalizeLog(result.stdout),
    stderr: normalizeLog(result.stderr),
    error: result.ok && !files.length ? 'yt-dlp finished but no media file was produced' : normalizeLog(result.stderr || result.stdout)
  };
}

async function tryOpenCli(tool, input) {
  if (!tool) return { ok: false, skipped: true, tool: 'OpenCLI', error: 'OpenCLI not installed' };
  if (!input.bvid) return { ok: false, skipped: true, tool: 'OpenCLI', error: 'OpenCLI Bilibili download requires BV id' };
  const profileAlias = String(process.env.BILIBILI_DOWNLOAD_OPENCLI_PROFILE || '').trim();
  if (!profileAlias) {
    return { ok: false, skipped: true, tool: 'OpenCLI', error: '未配置 B站下载专用 Profile' };
  }
  const listed = await runCommand(tool, ['profile', 'list'], { timeout: 8000 });
  if (!profileIsConnected(listed.stdout + '\n' + listed.stderr, profileAlias)) {
    return { ok: false, skipped: true, tool: 'OpenCLI', error: 'B站下载专用 Profile 当前未连接' };
  }
  const before = new Set(walkFiles(input.outputDir));
  const args = ['--profile', profileAlias, 'bilibili', 'download', input.bvid, '--output', input.outputDir, '--quality', '1080p', '-f', 'json'];
  const result = await runCommand(tool, args, { timeout: input.timeout || 15 * 60 * 1000 });
  const files = newMediaFiles(input.outputDir, before);
  return {
    ok: result.ok && files.length > 0,
    tool: 'OpenCLI',
    command: tool,
    files,
    stdout: normalizeLog(result.stdout),
    stderr: normalizeLog(result.stderr),
    error: result.ok && !files.length ? 'OpenCLI finished but no media file was produced' : normalizeLog(result.stderr || result.stdout)
  };
}

async function downloadBilibili(input) {
  const root = input.root || process.cwd();
  const tools = detectTools(root);
  if (!input.outputDir) throw new Error('outputDir required');
  fs.mkdirSync(input.outputDir, { recursive: true });

  const cookieSync = await syncBilibiliCookiesFromDataCollectionBrowser();
  const cookies = bilibiliCookies();
  const auth = await validateBilibiliSession(cookies);
  const runInput = Object.assign({}, input, { bilibiliAuthStatus: auth.status });
  const attempts = [];
  const authUnavailable = ['missing', 'expired', 'unreadable', 'invalid'].includes(auth.status);
  const order = authUnavailable
    ? [
        () => tryBBDown(tools.bbdown, runInput),
        () => tryOpenCli(tools.opencli, runInput),
        () => tryBilibiliPlayurl(runInput),
        () => tryYtDlp(tools.ytdlp, runInput)
      ]
    : [
        () => tryBBDown(tools.bbdown, runInput),
        () => tryYtDlp(tools.ytdlp, runInput),
        () => tryOpenCli(tools.opencli, runInput),
        () => tryBilibiliPlayurl(runInput)
      ];
  let bestFallback = null;

  for (const run of order) {
    const result = await verifyDownloadedQuality(await run(), tools, runInput);
    attempts.push(result);
    if (result.ok) {
      if (result.qualityFallback) {
        const pixels = result.actualResolution
          ? Number(result.actualResolution.width || 0) * Number(result.actualResolution.height || 0)
          : 0;
        const currentPixels = bestFallback && bestFallback.actualResolution
          ? Number(bestFallback.actualResolution.width || 0) * Number(bestFallback.actualResolution.height || 0)
          : -1;
        if (!bestFallback || pixels > currentPixels) bestFallback = result;
        continue;
      }
      return {
        ok: true,
        platform: 'bilibili',
        tool: result.tool,
        files: result.files,
        attempts,
        tools,
        qualityFallback: Boolean(result.qualityFallback),
        requestedHeight: result.requestedHeight || 0,
        actualResolution: result.actualResolution || null,
        warning: result.warning || '',
        authStatus: auth.status,
        cookieSync: cookieSync.ok ? 'data-collection-browser' : 'file'
      };
    }
  }

  if (bestFallback) {
    const actual = bestFallback.actualResolution;
    const loginWarning = authUnavailable && requestedVideoHeight(input.quality) >= 1080
      ? 'B站登录态已失效，1080P 需要重新登录；本次已快速回退到 '
        + (actual ? actual.width + 'x' + actual.height : '当前可用清晰度') + '。'
      : bestFallback.warning || '';
    return {
      ok: true,
      platform: 'bilibili',
      tool: bestFallback.tool,
      files: bestFallback.files,
      attempts,
      tools,
      qualityFallback: true,
      requestedHeight: bestFallback.requestedHeight || requestedVideoHeight(input.quality),
      actualResolution: actual || null,
      warning: loginWarning,
      authStatus: auth.status,
      cookieSync: cookieSync.ok ? 'data-collection-browser' : 'file'
    };
  }

  const details = attempts.filter(item => !item.skipped).map(item => item.tool + ': ' + (item.error || 'failed')).join(' | ');
  const cookieHint = auth.status === 'valid'
    ? ''
    : ' B 站登录 Cookie 缺失或已过期，请用桌面的“数据收集专用”快捷方式重新登录并刷新 Cookie。';
  return {
    ok: false,
    platform: 'bilibili',
    files: [],
    attempts,
    tools,
    authStatus: auth.status,
    cookieSync: cookieSync.ok ? 'data-collection-browser' : 'file',
    error: '未取得可播放的视频文件。' + cookieHint + (details ? ' ' + details : '')
  };
}

module.exports = {
  detectTools,
  downloadBilibili,
  getMediaKind,
  runCommand,
  walkFiles
};
