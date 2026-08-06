const path = require('path');

const root = path.join(__dirname, '..');
require('../server/env.cjs').loadEnv(root);

const createLlmRuntime = require('../server/lib/llm.cjs');
const createHotspotRadarRoutes = require('../server/routes/hotspotRadar.cjs');

const llm = createLlmRuntime({ root });
const routes = createHotspotRadarRoutes({ root, callMiniMaxChat: llm.callMiniMaxChat });

routes['/api/hotspot-radar/refresh']({}, function(result) {
  if (result && result.error) {
    console.error(result.error);
    process.exit(1);
    return;
  }
  const hotspots = Array.isArray(result && result.hotspots) ? result.hotspots : [];
  console.log(JSON.stringify({
    generatedAt: result && result.generatedAt,
    method: result && result.analysis && result.analysis.method,
    coarseMethod: result && result.analysis && result.analysis.coarseMethod,
    fineError: result && result.analysis && result.analysis.fineError,
    coarseError: result && result.analysis && result.analysis.coarseError,
    signals: Array.isArray(result && result.signals) ? result.signals.length : 0,
    hotspots: hotspots.length,
    priority: hotspots.filter(function(item) { return ['吊爆了', '有点东西'].includes(item.gradeLabel); }).length,
    retained: hotspots.filter(function(item) { return item.retainedFromPrevious; }).length
  }));
  process.exit(0);
});
