'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { IPC, EVT, WINDOW_ROLES } = require('../src/shared/ipc-channels');
const { createAppContext } = require('../src/main/app-context');
const { createAuthManager } = require('../src/main/auth-manager');
const { createAgyBridge } = require('../src/main/agy-bridge');

const origin = 'https://mcn.changwankeji.com';
const request = { requestId: 'q1', scope: 'work:copy.abc-1', prompt: '这段要短一点。\n换个开头。' };
const fakeSession = id => ({ token: 'unit-test-' + id, user: { id } });
const line = data => JSON.stringify(data) + '\n';

async function fixture(t, options = {}) {
  const dir = fs.mkdtempSync(path.join(__dirname, 'agy-test-'));
  const children = [];
  const ctx = createAppContext({
    userDataDir: dir, allowInsecureTestFallback: true,
    fetchImpl: async () => { throw new Error('Tests must not issue network requests'); },
  });
  ctx.apiFetch = async () => ({ ok: true });
  ctx.auth = createAuthManager(ctx);
  const spawnChild = (bin, args, opts) => {
    const child = Object.assign(new EventEmitter(), {
      bin, args, opts, killed: false, input: '', stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(),
      kill() { child.killed = true; },
      finish(id, text = '完成', status = 'SUCCESS') {
        child.stdout.write(JSON.stringify({ event: 'result', result: { conversation_id: id, response: text, status } }));
        child.emit('close', 0);
      },
      delta(text) { child.stdout.write(line({ event: 'step_update', step_update: { step_type: 'agent_response', text_delta: text } })); },
    });
    child.stdin.on('data', chunk => { child.input += chunk; });
    children.push(child);
    return child;
  };
  ctx.modules.agy = createAgyBridge(ctx, { spawnChild, findCli: () => 'fake-agy.exe', tmpDir: dir, ...options });
  t.after(() => {
    ctx.disposeAll();
    assert.equal(path.dirname(dir), __dirname);
    assert.ok(path.basename(dir).startsWith('agy-test-'));
    fs.rmSync(dir, { force: true, recursive: true });
  });

  let nextId = 0;
  function newFrame(role = WINDOW_ROLES.WEB, url = origin + '/assistant') {
    const events = [];
    const senderFrame = { url, send: (channel, payload) => events.push({ channel, payload }) };
    const sender = Object.assign(new EventEmitter(), {
      mainFrame: senderFrame, id: ++nextId, isDestroyed: () => false, getURL: () => url, send() {},
    });
    ctx.registry.register(sender, { role });
    const e = { sender, senderFrame };
    return {
      e, events, run: data => ctx.ipc.invokeForTest(IPC.AGY.RUN, e, { ...request, ...data }),
      status: () => ctx.ipc.invokeForTest(IPC.AGY.STATUS, e),
      cancel: (requestId = request.requestId) => ctx.ipc.invokeForTest(IPC.AGY.CANCEL, e, { requestId }),
    };
  }
  const page = newFrame();
  await ctx.auth.syncSession(fakeSession('demo1'));
  return { children, ctx, page, newFrame, dir };
}

test('真实 IPC 权限矩阵只允许受信主站顶层、登录账号，禁止子 frame 或伪造身份', async t => {
  const { ctx, page, children, newFrame } = await fixture(t);
  assert.equal((await page.status()).available, true);
  for (const viewer of [
    newFrame(WINDOW_ROLES.SHELL), newFrame(WINDOW_ROLES.PET),
    newFrame(WINDOW_ROLES.WEB, 'https://open.work.weixin.qq.com/login'),
    newFrame(WINDOW_ROLES.WEB, 'https://mcn.changwankeji.com.evil.invalid/'),
  ]) await assert.rejects(viewer.run(), /IPC_/);
  const frame = { sender: page.e.sender, senderFrame: { url: origin + '/assistant' } };
  await assert.rejects(ctx.ipc.invokeForTest(IPC.AGY.RUN, frame, request), /主窗口/);
  for (const wrong of [{ requestId: '*' }, { scope: '../a' }, { scope: '0'.repeat(200) }, { prompt: '  ' }, { transient: 'true' }]) {
    await assert.rejects(page.run(wrong), /参数/);
  }
  await ctx.auth.logout();
  await assert.rejects(page.run({ accountHash: 'f'.repeat(16) }), /登录/);
  assert.equal(children.length, 0);
});

test('文本经 stdin 传递、严格隔离启动、逐行解析 UTF-8 并只推送到原窗口', async t => {
  const { page, children, newFrame, dir } = await fixture(t);
  const another = newFrame();
  const done = page.run({ cwd: '/', args: ['--dangerously-skip-permissions'], conversationId: 'spoof' });
  const child = children[0];
  child.stdout.write(line({event:'init'}));
  child.stdout.write(line({event:'step_update',step_update:{step_type:'user_input'}}));
  assert.ok(!child.killed);
  assert.equal(child.bin, 'fake-agy.exe');
  assert.equal(child.opts.shell, false);
  assert.equal(child.opts.windowsHide, true);
  assert.equal(path.dirname(child.opts.cwd), dir);
  assert.equal(child.opts.env.NODE_OPTIONS, undefined);
  const args = child.args;
  for (const flag of ['--sandbox', '--disable-slash-commands', '--no-server', '--settings']) assert.ok(args.includes(flag));
  for (const bad of ['--dangerously-skip-permissions', '--add-dir', '-r', request.prompt]) assert.ok(!args.includes(bad));
  const settings = args[args.indexOf('--settings') + 1];
  assert.equal(path.dirname(settings), child.opts.cwd);
  assert.equal(JSON.parse(fs.readFileSync(settings, 'utf8')).toolPermission, 'strict');
  assert.ok(JSON.parse(child.input).message.content.endsWith(request.prompt));
  assert.equal(child.stdin.writableEnded, true);
  child.emit('spawn');
  child.stdout.write(line({ event: 'step_update', step_update: { step_type: 'thinking', text_delta: 'internal' } }));
  const data = Buffer.from(line({ event: 'step_update', step_update: { step_type: 'agent_response', text_delta: '中' } }));
  const i = data.indexOf('中') + 1;
  child.stdout.write(data.subarray(0, i));
  child.stdout.write(data.subarray(i));
  child.delta('文');
  child.finish('cli-1', '中文。');
  assert.deepEqual(await done, { text: '中文。' });
  assert.deepEqual(page.events.map(entry => entry.payload.kind), ['progress', 'delta', 'delta']);
  assert.deepEqual(page.events.at(-1), { channel: EVT.AGY.EVENT, payload: { kind: 'delta', requestId: 'q1', text: '文' } });
  assert.equal(page.events[1].payload.text, '中');
  assert.equal(another.events.length, 0);
  assert.equal(page.e.sender.listenerCount('did-start-navigation'), 0);
});

test('同账号相同 scope 才续聊，临时任务既不读取也不覆盖主会话，切号清空', async t => {
  const { ctx, page, children, newFrame } = await fixture(t);
  async function turn(view, patch, newId, expectId) {
    const pending = view.run(patch);
    const child = children.at(-1);
    const idx = child.args.indexOf('-r');
    assert.equal(idx < 0 ? null : child.args[idx + 1], expectId);
    child.finish(newId);
    await pending;
  }
  await turn(page, {}, 'thread1', null);
  await turn(page, { transient: true }, 'temporary', null);
  await turn(page, { scope: 'work:copy.abc-2' }, 'thread2', null);
  await turn(newFrame(WINDOW_ROLES.WEB, 'http://127.0.0.1:5555/'), {}, 'local', null);
  await turn(newFrame(), {}, 'thread1', 'thread1');
  await ctx.auth.syncSession(fakeSession('demo2'));
  await turn(page, {}, 'different', null);
  await ctx.auth.logout();
  await ctx.auth.syncSession(fakeSession('demo1'));
  await turn(page, {}, 'fresh', null);
});

test('退出、主文档跳转、渲染器崩溃、销毁、取消均立即终止，已发出的迟到结果不复活', async t => {
  const { ctx, children, newFrame } = await fixture(t);
  const other = newFrame();
  for (const reason of ['cancel', 'navigate', 'render-process-gone', 'destroyed', 'dispose']) {
    const page = newFrame();
    const pending = page.run();
    const child = children.at(-1);
    assert.ok(!child.args.includes('-r'));
    const stopped = assert.rejects(pending, /停止/);
    if (reason === 'cancel') {
      assert.equal((await other.cancel()).canceled, false);
      await assert.rejects(page.run(), /正在处理|仍在处理/);
      await assert.rejects(other.run({ requestId: 'another-id' }), /仍在处理/);
      assert.equal(child.killed, false);
      assert.equal((await page.cancel()).canceled, true);
    } else if (reason === 'navigate') {
      page.e.sender.emit('did-start-navigation', {}, { isMainFrame: false });
      assert.equal(child.killed, false);
      page.e.sender.emit('did-start-navigation', {}, { isMainFrame: true, isSameDocument: false });
    } else if (reason === 'dispose') {
      ctx.disposeAll();
      assert.equal(ctx.ipc.isHandled(IPC.AGY.RUN), false);
    } else page.e.sender.emit(reason);
    await stopped;
    assert.ok(child.killed);
    child.delta('late');
    child.finish('late');
    assert.equal(page.events.length, 0);
  }
});

test('七步切号在等待草稿写入前就中止在途请求，切换完毕才接收新消息', async t => {
  const { ctx, page, children } = await fixture(t);
  let flush;
  ctx.windows = { flushAllDrafts: () => new Promise(resolve => { flush = resolve; }) };
  const pending = assert.rejects(page.run(), /停止/);
  const switching = ctx.auth.syncSession(fakeSession('demo2'));
  assert.equal(children[0].killed, true);
  await pending;
  children[0].delta('上一账号的迟到消息');
  await assert.rejects(page.run(), /登录/);
  flush();
  await switching;
  const current = page.run();
  children[0].finish('stale');
  assert.deepEqual(page.events, []);
  children[1].finish('new', '欢迎');
  assert.deepEqual(await current, { text: '欢迎' });
});

test('拒绝工具请求及原生命令审批，不向网页泄露失败细节或把部分输出视为成功', async t => {
  const { page, children } = await fixture(t);
  for (const packet of [{ event: 'permission_request' }, { event: 'step_update', step_update: { step_type: 'tool', tool_name: 'read_file' } }]) {
    const pending = page.run();
    const child = children.at(-1);
    child.stdout.write(line(packet));
    await assert.rejects(pending, /拒绝/);
    assert.ok(child.killed);
  }
  const interrupted = page.run();
  children.at(-1).delta('半句');
  children.at(-1).stderr.write('unknown file path SECRET');
  children.at(-1).emit('close', 0);
  await assert.rejects(interrupted, e => /完整/.test(e.message) && !e.message.includes('SECRET'));
  const failed = page.run();
  children.at(-1).finish('id', 'not an answer', 'ERROR');
  await assert.rejects(failed, /完整/);
});

test('无客户端和超时均明确失败，绝不自动换用远端', async t => {
  const { page, children } = await fixture(t, { findCli: () => '' });
  assert.equal((await page.status()).available, false);
  await assert.rejects(page.run(), /未检测/);
  assert.equal(children.length, 0);
  const other = await fixture(t, { idleMs: 15 });
  await assert.rejects(other.page.run(), /无响应/);
  assert.ok(other.children[0].killed);
});

test('预加载层仅对受信主文档暴露 agy，订阅可正常解绑', async () => {
  const contents = fs.readFileSync(path.resolve(__dirname, '../src/preload/web-bridge.js'), 'utf8');
  function open(url, isMainFrame) {
    let api;
    const ipc = new EventEmitter();
    ipc.invoke = (channel, payload) => ({ ok: true, data: { channel, payload } });
    const electron = { ipcRenderer: ipc, contextBridge: { exposeInMainWorld(name, value) { api = value; } } };
    vm.runInNewContext(contents, { require: () => electron, process: { isMainFrame, argv: [] }, window: { location: { origin: url } } });
    return { api, ipc };
  }
  assert.equal(open('https://open.work.weixin.qq.com', true).api, undefined);
  assert.equal(open(origin, false).api.agy, undefined);
  const { api, ipc } = open(origin, true);
  assert.equal((await api.agy.status()).channel, IPC.AGY.STATUS);
  assert.equal((await api.agy.run(request)).channel, IPC.AGY.RUN);
  assert.equal((await api.agy.cancel(request)).channel, IPC.AGY.CANCEL);
  let count = 0;
  const off = api.agy.onEvent(() => { count++; });
  ipc.emit(EVT.AGY.EVENT, {}, {});
  off();
  ipc.emit(EVT.AGY.EVENT, {}, {});
  assert.equal(count, 1);
});

