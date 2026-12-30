'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { initPetModule } = require('../src/pet');
const { createWordCountService, createRemindersService } = require('../src/main/reminders-wordcount');
const { createToolsService } = require('../src/main/tools-service');
const { IPC, EVT, BUS_EVENTS } = require('../src/shared/ipc-channels');

class TestWindow extends EventEmitter {
  constructor({ x = 0, y = 0, width, height, show = true }) {
    super();
    this.bounds = { x, y, width, height };
    this.visible = show;
    this.events = [];
    this.webContents = Object.assign(new EventEmitter(), {
      isDestroyed: () => false,
      isLoading: () => false,
      send: (channel, payload) => this.events.push({ channel, payload }),
    });
  }
  loadFile() {}
  setAlwaysOnTop() {}
  setIgnoreMouseEvents() {}
  getBounds() { return { ...this.bounds }; }
  setBounds(b) { this.bounds = { ...b }; }
  isVisible() { return this.visible; }
  isDestroyed() { return false; }
  showInactive() { this.visible = true; }
  show() { this.showInactive(); }
  hide() { this.visible = false; this.emit('hide'); }
  focus() { this.focused = true; }
  destroy() { this.emit('closed'); }
}

const accountA = { accountHash: '1234abcd', user: { display_name: '甲' } };
const accountB = { accountHash: '2345abcd', user: { display_name: '乙' } };

function desktop(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pet-sync17-'));
  const handlers = new Map();
  const bus = new EventEmitter();
  const primary = { id: 1, workArea: { x: 0, y: 0, width: 1440, height: 900 } };
  const secondary = { id: 2, workArea: { x: -1280, y: 0, width: 1280, height: 560 } };
  const screen = Object.assign(new EventEmitter(), {
    getPrimaryDisplay: () => primary,
    getAllDisplays: () => [primary, secondary],
    getDisplayNearestPoint: ({ x }) => x < 0 ? secondary : primary,
  });
  let main;
  let current;
  let cfg = { dndEnabled: false, clipboardEnabled: true };
  const sent = [];
  const ctx = {
    electron: { app: { isReady: () => true }, BrowserWindow: TestWindow, screen, dialog: {} },
    paths: { userDataDir: dir, getAccountDir: (hash) => path.join(dir, 'accounts', hash) },
    windows: { getMainWindow: () => main },
    auth: { getState: () => current, getToken: () => null },
    modules: {},
    ipc: { handle: (name, fn) => handlers.set(name, fn) },
    bus,
    broadcast: (channel, payload, options) => sent.push({ channel, payload, options }),
    config: {
      get: () => cfg,
      patch: (patch) => {
        cfg = { ...cfg, ...patch };
        bus.emit(BUS_EVENTS.SETTINGS_CHANGED, cfg, patch);
        return cfg;
      },
    },
  };
  ctx.modules.wordCount = createWordCountService(ctx);
  ctx.modules.reminders = createRemindersService(ctx, { pollIntervalMs: 0, scanIntervalMs: 0 });
  ctx.modules.tools = createToolsService(ctx);
  const pet = ctx.modules.pet = initPetModule(ctx);
  const win = pet.getPetWindow();
  main = new TestWindow({ x: 100, y: 50, width: 1100, height: 750 });
  pet.controller.syncFromStore();
  win.webContents.emit('did-finish-load');
  t.after(() => {
    ctx.modules.tools.dispose();
    ctx.modules.reminders.dispose();
    pet.dispose();
    assert.equal(screen.listenerCount('display-added'), 0);
    assert.equal(main.listenerCount('resize'), 0);
    // 仅处理此测试新建的临时目录。
    if (path.dirname(dir) === path.resolve(os.tmpdir()) && path.basename(dir).startsWith('pet-sync17-')) {
      fs.rmSync(dir, { force: true, recursive: true });
    }
  });
  function login(account) {
    current = account;
    for (const name of ['reminders', 'wordCount', 'tools', 'pet']) ctx.modules[name].onAccountChanged(account);
    bus.emit(BUS_EVENTS.AUTH_CHANGED, account);
  }
  const invoke = (channel, args, sender = win.webContents) => handlers.get(channel)({ sender }, args);
  const prefs = (patch) => invoke(IPC.PET.SET_PREFS, patch);
  const action = (name) => invoke(IPC.PET.OPEN_MENU, { action: name, keepOpen: true });
  return { ctx, bus, sent, main, win, pet, invoke, prefs, login, action, ...ctx.modules };
}

test('账号切换同步真实透明窗可见性、尺度、贴边位置和主窗跟随', (t) => {
  const { prefs, main, win, login, pet } = desktop(t);
  login(accountA);
  prefs({ scale: 125, dockSide: 'right', visible: false });
  assert.equal(win.isVisible(), false);
  login(accountB);
  assert.equal(win.isVisible(), true);
  assert.equal(win.getBounds().width, 260);
  prefs({ mode: 'docked', scale: 0.7 });
  assert.equal(win.getBounds().x, 1200 - 182 - 28);
  main.bounds.x += 80;
  main.emit('move');
  assert.equal(win.getBounds().x, 1280 - 182 - 28);
  login(accountA);
  assert.equal(win.isVisible(), false);
  assert.equal(pet.getState().dockSide, 'right');
  prefs({ visible: true });
  assert.equal(win.getBounds().width, 325);
  assert.equal(win.getBounds().x, 1440 - 325);
  prefs({ tucked: true });
  prefs({ peek: false });
  assert.equal(pet.getState().tucked, false);
});

test('单项偏好实时发送一次，雷达与专注快捷键跟随配置，自动暂停和恢复原有免打扰', (t) => {
  const { ctx, sent, win, bus, pet, prefs, action, login } = desktop(t);
  login(accountA);
  win.events.length = 0;
  sent.length = 0;
  prefs({ muted: true, quiet: true, volume: 65 });
  const states = win.events.filter((e) => e.channel === EVT.PET.STATE_CHANGED);
  assert.equal(states.length, 1);
  assert.equal(states[0].payload.volume, 0.65);
  assert.equal(states[0].payload.quiet, true);
  assert.equal(states[0].payload.muted, true);
  assert.deepEqual(sent.find((e) => e.channel === EVT.PET.STATE_CHANGED).options.roles, ['shell']);
  action('toggle-clipboard');
  assert.equal(ctx.config.get().clipboardEnabled, false);
  ctx.config.patch({ clipboardEnabled: true });
  assert.equal(pet.getState().clipboardEnabled, true);
  bus.emit(BUS_EVENTS.CLIPBOARD_DETECTED, { cardId: 'temp', platform: 'douyin' });
  assert.equal(pet.activity.snapshot().state, 'think');
  action('toggle-clipboard');
  assert.equal(pet.activity.snapshot().state, 'idle');
  assert.equal(pet.getState().activeNotice, null);
  bus.emit(BUS_EVENTS.CLIPBOARD_DETECTED, { cardId: 'stale' });
  assert.equal(pet.getState().activeNotice, null);
  pet.setDnd(true);
  action('toggle-pomodoro');
  assert.equal(pet.getState().pomodoro.status, 'focus');
  action('toggle-pomodoro');
  assert.equal(pet.getState().pomodoro.status, 'paused');
  assert.equal(pet.activity.snapshot().state, 'idle');
  action('toggle-pomodoro');
  ctx.modules.tools.controlPomodoro('reset');
  assert.equal(pet.getState().dnd, true);
  login(accountB);
  assert.equal(ctx.config.get().dndEnabled, false);
  login(accountA);
  assert.equal(ctx.config.get().dndEnabled, true);
});

test('今日手写统计和本地待办离线恢复，延后和完成后同步收起提醒', async (t) => {
  const { wordCount, reminders, pet, login } = desktop(t);
  login(accountA);
  const now = Date.now();
  const due = reminders.addLocal({ title: '发初稿', dueAt: now }).item;
  const next = new Date(now);
  next.setDate(next.getDate() + 1);
  reminders.addLocal({ title: '明日交接', dueAt: next.getTime() });
  wordCount.reportManualDelta({ isTrusted: true, delta: 17, module: 'WorkStudio' });
  wordCount.setDailyGoal(1800);
  assert.equal(pet.getState().todayRemindersCount, 1);
  login(accountB);
  assert.equal(pet.getState().todayRemindersCount, 0);
  assert.equal(pet.getState().wordCount.todayCount, 0);
  login(accountA);
  assert.deepEqual(pet.getState().wordCount, { todayCount: 17, dailyGoal: 1800 });
  assert.equal(pet.getState().todayRemindersCount, 1);
  reminders.scanDueItems();
  assert.equal(pet.activity.snapshot().state, 'review');
  reminders.snooze('local', due.id, 10);
  assert.equal(pet.noticeManager.snapshot().active, null);
  assert.equal(pet.activity.snapshot().state, 'idle');
  assert.equal((await reminders.complete('local', due.id)).ok, true);
  assert.equal(pet.getState().todayRemindersCount, 0);
});

test('副屏缩放下菜单高度受工作区限制，原生文件框失焦不会吞掉结果，切换账号关闭菜单', async (t) => {
  const { login, pet, ctx, invoke } = desktop(t);
  login(accountA);
  pet.openContextMenu({ x: -10, y: 500 });
  const menu = pet.controller.getMenuWindow();
  pet.controller.resizeMenu(620);
  assert.equal(menu.getBounds().height, 548);
  assert.equal(menu.getBounds().x + menu.getBounds().width, -6);
  ctx.electron.dialog.showOpenDialog = async (parent) => {
    assert.equal(parent, menu);
    menu.emit('blur');
    return { canceled: true };
  };
  const result = await invoke(IPC.PET.IMPORT_PACK, undefined, menu.webContents);
  assert.equal(result.error.code, 'CANCELED');
  assert.equal(menu.isVisible(), true);
  login(accountB);
  assert.equal(menu.isVisible(), false);
});

test('异步拉取的旧账号排期待办不能写入新账号', async (t) => {
  const { login, ctx, reminders, pet } = desktop(t);
  login(accountA);
  ctx.auth.getToken = () => true;
  let finish;
  ctx.apiFetch = () => new Promise((resolve) => { finish = resolve; });
  const pending = reminders.syncFromServer();
  ctx.auth.getToken = () => null;
  login(accountB);
  finish({ ok: true, json: async () => ({ myTodos: [{ id: 99, title: '旧任务' }] }) });
  await pending;
  assert.equal(pet.getState().todayRemindersCount, 0);
  assert.deepEqual(reminders.getTodaySnapshot().myTodos, []);
});
