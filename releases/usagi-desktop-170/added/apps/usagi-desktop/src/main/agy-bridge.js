'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { IPC, EVT, WINDOW_ROLES } = require('../shared/ipc-channels');
const { computeAccountHash } = require('../shared/validation');

const ID = /^[A-Za-z0-9._:-]{1,199}$/;
const NO_CLI = '本机未检测到 Antigravity CLI，请安装后重试。';
const NO_AUTH = '请先登录工作台，切换账号后请重新发送。';
const TOOL_DENIED = '已拒绝反重力直接调用工具或请求权限。请通过工作台选择要使用的素材和操作。';
const INCOMPLETE = '反重力未返回完整结果，请重新发送。';
const LOGIN = '请先在本机 Antigravity CLI 登录，再重新发送。';
const MAX_REPLY = 1024 * 1024;

function locateCli() {
  // 只允许用户级正式安装目录。禁止由网页、工作区或当前目录指定程序。
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const bin = path.join(local, 'agy', 'bin', 'agy.exe');
  try {
    if (path.isAbsolute(bin) && fs.lstatSync(bin).isFile()) return bin;
  } catch {}
  return '';
}

function childEnvironment() {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(systemroot|windir|userprofile|username|appdata|localappdata|homedrive|homepath|temp|tmp|programdata|programfiles|processor_architecture|https?_proxy|no_proxy|all_proxy)$/i.test(key)) {
      env[key] = value;
    }
  }
  if (process.env.SystemRoot) env.PATH = path.join(process.env.SystemRoot, 'System32');
  return env;
}

function workspace(tmpDir) {
  const dir = fs.mkdtempSync(path.join(tmpDir, 'usagi-agy-'));
  const settings = path.join(dir, 'strict.json');
  const release = () => {
    // 仅删除自己创建的配置和空目录，绝不递归清理 CLI 产生的其他文件。
    try { fs.unlinkSync(settings); } catch {}
    try { fs.rmdirSync(dir); } catch {}
  };
  try {
    fs.writeFileSync(settings, JSON.stringify({ toolPermission: 'strict' }), { flag: 'wx', mode: 0o600 });
    return { dir, settings, release };
  } catch (error) {
    release();
    throw error;
  }
}

function publicFailure(description) {
  if (/unauthenticated|not (?:logged|signed) in|login required|agy login|authentication required|sign in|登录/i.test(description)) return LOGIN;
  if (/permission|approval|tool request/i.test(description)) return TOOL_DENIED;
  if (/quota|rate limit|resource.exhausted/i.test(description)) return '反重力额度不足或请求过于频繁，稍后再试。';
  if (/sandbox|unknown (?:option|flag)|not supported/i.test(description)) return '本机反重力不支持所需的安全运行模式，请检查版本及沙箱支持。';
  return INCOMPLETE;
}

// 每个子进程只接收一条文本消息，stdin 随即关闭。任何内置工具或审批请求均中止本轮。
function runCli({ child, content, signal, event, timeoutMs, idleMs }) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let buffer = '';
    let output = '';
    let id = '';
    let result;
    let failure = '';
    let progress = '';
    let idle;
    const deadline = setTimeout(() => fail('反重力处理超时，请稍后重试。'), timeoutMs);
    const resetIdle = () => {
      clearTimeout(idle);
      idle = setTimeout(() => fail('反重力长时间无响应，请检查本机登录或网络。'), idleMs);
    };
    function cleanup() {
      clearTimeout(deadline);
      clearTimeout(idle);
      signal.removeEventListener('abort', abort);
      settled = true;
    }
    function fail(message) {
      if (settled) return;
      cleanup();
      try { child.kill(); } catch {}
      reject(new Error(message));
    }
    function abort() { fail('本次反重力会话已停止。'); }
    function emit(kind, text) {
      if (settled) return;
      if (kind === 'progress') {
        if (text === progress) return;
        progress = text;
      }
      try { event(kind, text); } catch { abort(); }
    }
    function read(line) {
      if (settled || !line.trim()) return;
      if (line.length > MAX_REPLY * 2) return fail('反重力单次返回过大，请分段处理。');
      let packet;
      try { packet = JSON.parse(line); } catch {
        if (/permission|approv|allow tool/i.test(line)) fail(TOOL_DENIED);
        return;
      }
      if (!packet || typeof packet !== 'object') return;
      const step = packet.step_update || {};
      const type = String(packet.event || '');
      if (/tool|permission|approval|confirmation|authorize|request_input|ask_user/i.test(type + ' ' + (step.step_type || '') + ' ' + (step.state || '')) ||
          (type === 'user_input' || step.requires_user_input || packet.requires_user_input) ||
          packet.permission_request || packet.tool_call || step.tool_name) {
        return fail(TOOL_DENIED);
      }
      if (type === 'error') return fail(publicFailure(String(packet.error?.message || packet.error || '')));
      if (type !== 'step_update' && type !== 'result') return;
      resetIdle();
      const next = packet.result?.conversation_id || step.conversation_id || packet.conversation_id;
      if (typeof next === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,199}$/.test(next)) id = next;
      if (type === 'result') {
        if (!packet.result || result) return fail(INCOMPLETE);
        result = packet.result;
        if ((result.status && result.status !== 'SUCCESS') || result.error) {
          return fail(publicFailure(String(result.error || result.status)));
        }
      } else if (step.step_type === 'agent_response') {
        if (result) return fail(INCOMPLETE);
        const delta = step.text_delta;
        if (typeof delta === 'string' && delta) {
          output += delta;
          if (output.length > MAX_REPLY) return fail('反重力回复过长，请分段处理。');
          emit('delta', delta);
        } else if (!output) emit('progress', '反重力正在整理回复');
      }
    }
    child.on('error', () => fail('本机反重力启动失败，请检查安装状态。'));
    child.stdin.on('error', () => fail('无法向本机反重力发送消息。'));
    child.stdout.on('error', () => fail(INCOMPLETE));
    child.stderr.on('error', () => fail(INCOMPLETE));
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      if (settled) return;
      const lines = (buffer + chunk).split('\n');
      buffer = lines.pop();
      if (buffer.length > MAX_REPLY * 2) return fail('反重力返回数据过大，请分段处理。');
      for (const line of lines) read(line);
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => {
      // 不回传 stderr、工具参数、隐藏推理或本机文件路径。
      if (!settled && /permission request|approval required|allow tool/i.test(chunk)) return fail(TOOL_DENIED);
      const message = publicFailure(chunk);
      if (message !== INCOMPLETE) failure = message;
    });
    child.once('close', (code) => {
      if (settled) return;
      read(buffer);
      if (settled) return;
      const text = (typeof result?.response === 'string' && result.response || output).trim();
      if (code !== 0 || !result || !text || text.length > MAX_REPLY) return fail(failure || INCOMPLETE);
      cleanup();
      resolve({ text, id });
    });
    child.once('spawn', () => emit('progress', '已启动本机反重力'));
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) return abort();
    resetIdle();
    const message = { content: '你在乌萨奇工作台的纯文本会话中。不要使用内置工具、访问外部文件或请求权限。需要工作台处理的操作请仅按约定输出文本或结构化请求。\n\n' + content };
    try { child.stdin.end(JSON.stringify({ event: 'user', message }) + '\n', 'utf8'); }
    catch { fail(INCOMPLETE); }
  });
}

/** 主进程持有唯一的会话映射。仅在进程内续聊，切号、退出或中止时丢弃。 */
function createAgyBridge(ctx, {
  findCli = locateCli, spawnChild = spawn, tmpDir = os.tmpdir(),
  timeoutMs = 15 * 60_000, idleMs = 3 * 60_000,
} = {}) {
  const sessions = new Map();
  const running = new Map();
  let disposed = false;

  function ownerOf({ sender, senderFrame }) {
    if (disposed || ctx.auth.isTransitioning()) throw new Error(NO_AUTH);
    if (sender.isDestroyed() || !senderFrame || senderFrame !== sender.mainFrame ||
        ctx.registry.getRoleByContentsId(sender.id) !== WINDOW_ROLES.WEB ||
        !ctx.security.canExposeWebBridge(senderFrame.url)) throw new Error('只能在工作台主窗口使用本机会话。');
    const state = ctx.auth.getState();
    if (!state.loggedIn || !state.user?.id || !state.accountHash ||
        computeAccountHash(state.user.id) !== state.accountHash) throw new Error(NO_AUTH);
    return JSON.stringify([state.accountHash, new URL(senderFrame.url).origin]);
  }

  function status(e) {
    ownerOf(e);
    return findCli() ? { available: true, message: '已检测到本机反重力，发送时将检查登录。' }
      : { available: false, message: NO_CLI };
  }

  async function run(e, data = {}) {
    const owner = ownerOf(e);
    const { sender, senderFrame } = e;
    const { requestId, scope, prompt, transient = false } = data || {};
    if (![scope, requestId].every((id) => typeof id === 'string' && ID.test(id)) ||
        typeof transient !== 'boolean' || typeof prompt !== 'string' || !prompt.trim() ||
        prompt.length > 256 * 1024 || prompt.includes('\0')) {
      throw new Error('会话参数无效，请检查内容或分段发送。');
    }
    const key = JSON.stringify([owner, scope]);
    if (running.has(requestId) || (!transient && [...running.values()].some(job => job.key === key))) {
      throw new Error('当前会话仍在处理中，请先停止或等待完成。');
    }
    if (running.size >= 4) throw new Error('本机正在处理多个请求，请稍后重试。');
    const bin = findCli();
    if (!bin) throw new Error(NO_CLI);
    const controller = new AbortController();
    const abort = () => controller.abort();
    const job = { owner, senderFrame, abort, key: transient ? null : key };
    running.set(requestId, job);
    const beforeNavigation = (_e, details, inPlace, mainFrame) => {
      const modern = details && typeof details === 'object';
      const top = modern ? details.isMainFrame : mainFrame;
      const samePage = modern ? details.isSameDocument ?? details.isInPlace : inPlace;
      if (top !== false && !samePage) abort();
    };
    sender.on('did-start-navigation', beforeNavigation);
    sender.on('destroyed', abort);
    sender.on('render-process-gone', abort);
    const assertCurrent = () => {
      if (controller.signal.aborted || running.get(requestId) !== job || ownerOf(e) !== owner) throw new Error(NO_AUTH);
    };
    const previous = !transient && sessions.get(key);
    if (previous) sessions.delete(key);
    let space = previous?.space;
    try {
      const args = ['--input-format', 'stream-json', '--output-format', 'stream-json',
        '--no-server', '--disable-slash-commands', '--sandbox', '--mode', 'plan'];
      let child;
      try {
        space ||= workspace(tmpDir);
        if (!fs.lstatSync(space.dir).isDirectory() || !fs.lstatSync(space.settings).isFile() ||
            fs.readFileSync(space.settings, 'utf8') !== JSON.stringify({ toolPermission: 'strict' })) throw new Error();
        args.push('--settings', space.settings);
        if (previous) args.push('-r', previous.id);
        child = spawnChild(bin, args, {
          cwd: space.dir, shell: false, windowsHide: true, env: childEnvironment(), stdio: ['pipe', 'pipe', 'pipe'],
        });
      } catch {
        throw new Error('本机反重力安全环境初始化失败，请检查安装或临时目录。');
      }
      const result = await runCli({
        child, signal: controller.signal, content: prompt, timeoutMs, idleMs,
        event(kind, text) {
          assertCurrent();
          senderFrame.send(EVT.AGY.EVENT, { requestId, kind, text });
        },
      });
      assertCurrent();
      const id = result.id || previous?.id;
      if (!transient && id) {
        if (sessions.size >= 64) {
          const oldest = sessions.keys().next().value;
          sessions.get(oldest).space.release();
          sessions.delete(oldest);
        }
        sessions.set(key, { id, space });
        space = null;
      }
      return { text: result.text };
    } finally {
      running.delete(requestId);
      sender.removeListener('did-start-navigation', beforeNavigation);
      sender.removeListener('destroyed', abort);
      sender.removeListener('render-process-gone', abort);
      space?.release();
    }
  }

  function cancel(e, payload) {
    const owner = ownerOf(e);
    const job = running.get(payload?.requestId);
    if (!job || job.senderFrame !== e.senderFrame || owner !== job.owner) return { canceled: false };
    job.abort();
    return { canceled: true };
  }
  function reset() {
    for (const job of running.values()) job.abort();
    for (const record of sessions.values()) record.space.release();
    sessions.clear();
  }
  const policy = { allowedRoles: [WINDOW_ROLES.WEB], raw: true };
  const unbind = [
    ctx.ipc.handle(IPC.AGY.STATUS, status, policy),
    ctx.ipc.handle(IPC.AGY.RUN, run, policy),
    ctx.ipc.handle(IPC.AGY.CANCEL, cancel, policy),
  ];
  return {
    reset,
    dispose() {
      if (disposed) return;
      disposed = true;
      reset();
      for (const off of unbind) off();
    },
  };
}

module.exports = { createAgyBridge };

