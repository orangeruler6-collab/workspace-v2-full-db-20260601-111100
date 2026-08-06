const fs = require('fs');
const path = require('path');

function isChromeForTesting(binary) {
  return /chrome-for-testing/i.test(String(binary || ''));
}

function officialChromePaths(env = process.env) {
  return [
    path.join(env.PROGRAMFILES || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe')
  ].filter(Boolean);
}

function normalizedPath(value) {
  return path.resolve(String(value || '')).replace(/\\/g, '/').toLowerCase();
}

function isInstalledOfficialChrome(binary, env = process.env) {
  if (!binary || !path.isAbsolute(binary) || isChromeForTesting(binary)) return false;
  const wanted = normalizedPath(binary);
  return officialChromePaths(env)
    .some(candidate => normalizedPath(candidate) === wanted && fs.existsSync(candidate));
}

function resolveProductionChrome(preferred = [], env = process.env) {
  const candidates = [...preferred, ...officialChromePaths(env)].filter(Boolean);
  return candidates.find(binary => isInstalledOfficialChrome(binary, env)) || '';
}

function assertProductionChrome(binary) {
  if (isChromeForTesting(binary)) {
    throw new Error('Chrome for Testing is disabled for all production modules. Use the installed Google Chrome browser.');
  }
  return binary;
}

function requireProductionChrome(preferred = [], env = process.env) {
  const binary = resolveProductionChrome(preferred, env);
  if (!binary) {
    throw new Error('No installed official Google Chrome was found. Chrome for Testing and PATH-only chrome.exe are disabled for production collection.');
  }
  return binary;
}

module.exports = {
  assertProductionChrome,
  isInstalledOfficialChrome,
  isChromeForTesting,
  requireProductionChrome,
  resolveProductionChrome
};
