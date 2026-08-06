const fs = require('fs');
const path = require('path');

module.exports = function createTeamReminderRoutes(deps) {
  const dataDir = path.join(deps.root, 'data');
  const storePath = path.join(dataDir, 'team-reminders.json');
  fs.mkdirSync(dataDir, { recursive: true });

  function readStore() {
    try {
      const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      if (error && error.code !== 'ENOENT') throw error;
      return [];
    }
  }

  function writeStore(items) {
    const tempPath = storePath + '.tmp';
    fs.writeFileSync(tempPath, JSON.stringify(items, null, 2), 'utf8');
    fs.renameSync(tempPath, storePath);
  }

  function userKey(body) {
    const user = body && body._auth;
    return String(user && (user.id || user.username || user.display_name) || '');
  }

  function isAdmin(body) {
    return Boolean(body && body._auth && body._auth.role === 'admin');
  }

  function cleanText(value, maxLength) {
    return String(value || '').replace(/\s+/g, ' ').trim().slice(0, maxLength);
  }

  function cleanLink(value) {
    const link = String(value || '').trim().slice(0, 1200);
    if (!link) return '';
    if (/^https?:\/\//i.test(link) || /^module:[A-Za-z0-9_-]+$/.test(link) || /^\/(?!\/)/.test(link)) return link;
    return '';
  }

  function isCurrentlyVisible(item, now) {
    if (item.active === false) return false;
    if (item.starts_at && Date.parse(item.starts_at) > now) return false;
    if (item.ends_at && Date.parse(item.ends_at) < now) return false;
    return true;
  }

  function publicItem(item, key) {
    return {
      id: item.id,
      title: item.title,
      content: item.content,
      link: item.link || '',
      action_label: item.action_label || '去看看',
      kind: item.kind || 'notice',
      pinned: item.pinned !== false,
      active: item.active !== false,
      starts_at: item.starts_at || '',
      ends_at: item.ends_at || '',
      created_at: item.created_at || '',
      updated_at: item.updated_at || '',
      read: Boolean(key && Array.isArray(item.read_by) && item.read_by.includes(key))
    };
  }

  return {
    '/api/team-reminders/list': function(body, cb) {
      try {
        const key = userKey(body);
        const now = Date.now();
        const items = readStore().sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
        const active = items
          .filter(item => isCurrentlyVisible(item, now))
          .map(item => publicItem(item, key));
        cb({ ok: true, reminders: active, all: isAdmin(body) ? items.map(item => publicItem(item, key)) : undefined });
      } catch (error) {
        cb({ error: error.message });
      }
    },

    '/api/team-reminders/read': function(body, cb) {
      try {
        const key = userKey(body);
        const id = cleanText(body.id, 80);
        if (!key || !id) return cb({ error: '缺少提醒或用户信息' });
        const items = readStore();
        const item = items.find(entry => entry.id === id);
        if (!item) return cb({ error: '提醒不存在' });
        item.read_by = Array.from(new Set([...(Array.isArray(item.read_by) ? item.read_by : []), key]));
        writeStore(items);
        cb({ ok: true });
      } catch (error) {
        cb({ error: error.message });
      }
    },

    '/api/team-reminders/save': function(body, cb) {
      try {
        if (!isAdmin(body)) return cb({ error: '仅管理员可以发布提醒' });
        const title = cleanText(body.title, 80);
        const content = cleanText(body.content, 240);
        if (!title) return cb({ error: '请填写提醒标题' });
        const now = new Date().toISOString();
        const items = readStore();
        const id = cleanText(body.id, 80) || ('reminder-' + Date.now().toString(36));
        const existing = items.find(entry => entry.id === id);
        const next = {
          id,
          title,
          content,
          link: cleanLink(body.link),
          action_label: cleanText(body.action_label, 16) || '去看看',
          kind: ['notice', 'todo', 'warm'].includes(body.kind) ? body.kind : 'notice',
          pinned: body.pinned !== false,
          active: body.active !== false,
          starts_at: cleanText(body.starts_at, 40),
          ends_at: cleanText(body.ends_at, 40),
          created_at: existing && existing.created_at || now,
          updated_at: now,
          created_by: userKey(body),
          read_by: existing && Array.isArray(existing.read_by) ? existing.read_by : []
        };
        const index = items.findIndex(entry => entry.id === id);
        if (index >= 0) items.splice(index, 1, next);
        else items.push(next);
        writeStore(items);
        cb({ ok: true, reminder: publicItem(next, userKey(body)) });
      } catch (error) {
        cb({ error: error.message });
      }
    },

    '/api/team-reminders/delete': function(body, cb) {
      try {
        if (!isAdmin(body)) return cb({ error: '仅管理员可以结束提醒' });
        const id = cleanText(body.id, 80);
        const items = readStore();
        const index = items.findIndex(entry => entry.id === id);
        if (index < 0) return cb({ error: '提醒不存在' });
        items[index].active = false;
        items[index].updated_at = new Date().toISOString();
        writeStore(items);
        cb({ ok: true });
      } catch (error) {
        cb({ error: error.message });
      }
    }
  };
};
