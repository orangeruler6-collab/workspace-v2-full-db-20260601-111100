const path = require('path');

const root = path.join(__dirname, '..');
require('../server/env.cjs').loadEnv(root);
process.env.STYLE_LIBRARY_DIR = process.env.STYLE_LIBRARY_DIR || path.join(root, 'data', 'style-library');
require('tsx/cjs');

const { refreshDouyinHotlist } = require('../server/style-workbench/lib/douyin-hotlist.ts');

const startedAt = Date.now();
refreshDouyinHotlist({
  limit: Number(process.env.DOUYIN_HOTLIST_REFRESH_LIMIT || 40),
  windowKey: process.env.DOUYIN_HOTLIST_WINDOW || '3d'
}).then(function(result) {
  console.log(JSON.stringify({
    ok: true,
    elapsedMs: Date.now() - startedAt,
    generatedAt: result.generatedAt,
    items: Array.isArray(result.items) ? result.items.length : 0,
    refresh: result.refresh,
    summary: result.summary
  }));
}).catch(function(error) {
  console.error(error && error.stack || error);
  process.exitCode = 1;
});
