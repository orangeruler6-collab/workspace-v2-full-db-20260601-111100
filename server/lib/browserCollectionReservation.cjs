const fs = require('fs');
const path = require('path');

function reservationFile(root) {
  return path.join(root, 'data', 'browser-collection-reservation.json');
}

function processAlive(pid) {
  const value = Number(pid) || 0;
  if (!value) return false;
  try {
    process.kill(value, 0);
    return true;
  } catch (_) {
    return false;
  }
}

function readBrowserCollectionReservation(root) {
  try {
    return JSON.parse(fs.readFileSync(reservationFile(root), 'utf8'));
  } catch (_) {
    return null;
  }
}

function activeBrowserCollectionReservation(root) {
  const reservation = readBrowserCollectionReservation(root);
  if (!reservation || !reservation.owner) return null;
  const expiresAt = Date.parse(reservation.expiresAt || '');
  if (Number.isFinite(expiresAt) && expiresAt <= Date.now()) return null;
  if (reservation.pid && !processAlive(reservation.pid)) return null;
  return reservation;
}

function reserveBrowserCollection(root, input) {
  const existing = activeBrowserCollectionReservation(root);
  if (existing && existing.owner !== input.owner) {
    return { ok: false, reservation: existing };
  }
  const now = new Date();
  const ttlMs = Math.max(30 * 60 * 1000, Number(input.ttlMs) || 8 * 60 * 60 * 1000);
  const reservation = {
    owner: input.owner,
    label: input.label || '数据看板采集',
    pid: Number(input.pid) || 0,
    startedAt: input.startedAt || now.toISOString(),
    expiresAt: new Date(now.getTime() + ttlMs).toISOString()
  };
  const file = reservationFile(root);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(reservation, null, 2), 'utf8');
  fs.renameSync(temp, file);
  return { ok: true, reservation };
}

function releaseBrowserCollection(root, owner) {
  const current = readBrowserCollectionReservation(root);
  if (!current || current.owner !== owner) return false;
  try {
    fs.unlinkSync(reservationFile(root));
    return true;
  } catch (_) {
    return false;
  }
}

module.exports = {
  activeBrowserCollectionReservation,
  reserveBrowserCollection,
  releaseBrowserCollection
};
