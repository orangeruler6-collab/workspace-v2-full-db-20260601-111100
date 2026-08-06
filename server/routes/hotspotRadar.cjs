const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const THREE_DAYS_MS = 72 * 60 * 60 * 1000;
const SOURCE_ITEM_LIMIT = 30;
const COARSE_ITEM_LIMIT = 100;
const MODEL_BATCH_CONCURRENCY = Math.max(1, Math.min(3, Number(process.env.HOTSPOT_RADAR_MODEL_CONCURRENCY || 2) || 2));
const PRIORITY_GRADES = new Set(['吊爆了', '有点东西']);
const HOTSPOT_RADAR_MODEL = process.env.HOTSPOT_RADAR_MODEL || process.env.CHAT_MODEL || process.env.FHL_DEFAULT_MODEL || process.env.OPENAI_STYLE_MODEL || 'gpt-5.5';

const REFERENCE_ITEMS = [
  { title: '《恋与深空》取消新男主敖尹上线，承诺不再新增男主', url: 'https://www.nbd.com.cn/articles/2026-06-30/4442537.html', summary: '新男主引发持续争议后，叠纸宣布取消上线与开发安排，话题冲上热搜。', publishedAt: '2026-06-30T12:00:00+08:00' },
  { title: '《深空之眼》官宣停更并公布退款方案', url: 'https://www.gamersky.com/news/202607/2168917.shtml', summary: '游戏停止后续版本内容更新但保留服务器，引发二游玩家对长线运营的集中讨论。', publishedAt: '2026-07-09T11:27:00+08:00' },
  { title: 'BLG时隔777天再次战胜T1', url: 'https://www.ithome.com/0/972/624.htm', summary: 'BLG在MSI五局大战中3比2击败T1，赛果、BP泄露与宿敌叙事同时发酵。', publishedAt: '2026-07-04T18:41:00+08:00' },
  { title: 'HLE 3比2击败BLG夺得2026 MSI冠军', url: 'https://www.gamersky.com/news/202607/2170382.shtml', summary: 'HLE从败者组完成复仇，Zeus与Bin的对位成为赛后清算核心。', publishedAt: '2026-07-12T20:00:00+08:00' },
  { title: '9z问鼎XPL广州2026，TYLOO止步八强', url: 'https://www.ithome.com/0/976/054.htm', summary: '9z淘汰赛一路逆袭并横扫夺冠，赛事草台班子话题与最终赛果形成反差。', publishedAt: '2026-07-13T16:09:00+08:00' },
  { title: '《怪物猎人：荒野》8月4日起Steam永久降价', url: 'https://www.ithome.com/0/976/676.htm', summary: '卡普空调整商品结构、停售部分套装并永久降价，首发玩家与观望玩家形成两种情绪。', publishedAt: '2026-07-14T18:03:00+08:00' },
  { title: '米哈游AI互动桌宠《BSide: Olivia Lin》登上Steam', url: 'https://www.4gamers.com.tw/news/detail/80183/mihoyo-new-project-bside-olivia-lin-steam-china-exclusive', summary: '米哈游试水AI互动、音乐与桌面陪伴，玩家围绕“AI女友”和产品边界展开讨论。', publishedAt: '2026-06-22T14:29:00+08:00' },
  { title: 'S9冠军辅助刘青松复出加盟LGD', url: 'https://post.smzdm.com/p/a3mgk287/', summary: '刘青松去向从WBG传闻反转为LGD，转会选择和“为了钱也不寒碜”成为评论方向。', publishedAt: '2026-07-15T08:00:00+08:00' },
];

const SOURCES = [
  { id: 'mrs-today', name: '游戏热点聚合', url: 'https://mrs-today-bases-personality.trycloudflare.com/all.php', type: 'mrs', tier: '社区情绪源', scope: '中文游戏热点 / 社区与媒体汇总' },
  { id: 'vlr', name: 'VLR.gg', url: 'https://www.vlr.gg/rss', type: 'rss', tier: '赛事首发源', scope: '无畏契约赛事 / 选手与转会' },
  { id: '5eplay-cs2', name: '5EPlay CS2', url: 'https://csgo.5eplay.com/', type: '5eplay', tier: '赛事首发源', scope: 'CS2 赛事 / 选手动态 / 社区梗' },
  { id: 'dianjinghu-lol', name: '电竞虎·八卦撸圈', url: 'https://lol.dianjinghu.com/news/bagua/', type: 'dianjinghu', tier: '趣味发现源', scope: 'LPL / 选手动态 / 圈内梗与清算' },
  { id: 'dotesports', name: 'Dot Esports', url: 'https://dotesports.com/feed', type: 'rss', tier: '赛事核验源', scope: '国际电竞 / 选手故事 / 赛后话题' },
  { id: 'gamersky', name: '游民星空', url: 'https://www.gamersky.com/news/', type: 'gamersky', tier: '中文核验源', scope: '国内玩家热点 / 综合游戏资讯' },
  { id: 'ithome-games', name: 'IT之家游戏', url: 'https://www.ithome.com/rss/', type: 'rss', tier: '中文核验源', scope: '游戏官宣 / 运营争议 / 厂商动态' },
  { id: '17173-news', name: '17173 游戏新闻', url: 'https://news.17173.com/', type: '17173', tier: '趣味发现源', scope: '玩家圈事件 / 运营事故 / 离谱新闻' },
  { id: '3dm-news', name: '3DM 游戏新闻', url: 'https://www.3dmgame.com/news/', type: '3dm', tier: '趣味发现源', scope: '玩家争议 / 厂商翻车 / 单机与二游话题', itemLimit: 20 },
  { id: 'sina-esports', name: '新浪电竞', url: 'https://dj.sina.com.cn/', type: 'sina-esports', tier: '赛事核验源', scope: 'CS2 / DOTA2 / LOL 赛事与选手动态', itemLimit: 20 },
  { id: 'dota2-cn', name: 'DOTA2 国服赛事', url: 'https://www.dota2.com.cn/news/competition/index.htm', type: 'dota2-cn', tier: '官方核验源', scope: 'DOTA2 国服 / TI / 赛事与社区活动', itemLimit: 15 },
  { id: 'honor-of-kings-cn', name: '王者荣耀官网', url: 'https://pvp.qq.com/web201706/newsindex.shtml', type: 'qq-news', tier: '官方核验源', scope: '王者荣耀 / 运营处罚 / 版本与社区事件', itemLimit: 15 },
  { id: 'ali213-news', name: '游侠网新闻', url: 'https://www.ali213.net/news/', type: 'generic-news', tier: '趣味发现源', scope: '单机游戏 / 玩家社区 / 厂商与平台事件', itemLimit: 18 },
  { id: 'gamelook', name: 'GameLook', url: 'http://www.gamelook.com.cn/feed', type: 'rss', tier: '产业核验源', scope: '游戏产业 / 厂商经营 / 产品与市场异动' },
  { id: 'gematsu', name: 'Gematsu', url: 'https://www.gematsu.com/feed', type: 'rss', scope: '综合游戏资讯' },
  { id: 'gamesindustry', name: 'GamesIndustry.biz', url: 'https://www.gamesindustry.biz/feed', type: 'rss', scope: '游戏产业 / 商业' },
  { id: 'ign-global', name: 'IGN Global', url: 'https://feeds.feedburner.com/ign/games-all', type: 'rss', scope: '国际综合游戏资讯' },
  { id: 'gamespot', name: 'GameSpot', url: 'https://www.gamespot.com/feeds/mashup/', type: 'rss', scope: '游戏内容 / 硬件' },
  { id: 'vgc', name: 'VGC', url: 'https://www.videogameschronicle.com/feed/', type: 'rss', scope: '综合游戏资讯 / 独家报道' },
  { id: 'nintendolife', name: 'Nintendo Life', url: 'https://www.nintendolife.com/feeds/latest', type: 'rss', scope: '任天堂生态' },
  { id: 'pcgamer', name: 'PC Gamer', url: 'https://www.pcgamer.com/rss/', type: 'rss', scope: 'PC 游戏 / 硬件' },
  { id: 'kotaku', name: 'Kotaku', url: 'https://kotaku.com/rss', type: 'rss', scope: '游戏文化 / 综合资讯' },
  { id: 'gamesradar', name: 'GamesRadar+', url: 'https://www.gamesradar.com/rss/', type: 'rss', scope: '综合游戏内容' },
  { id: 'dexerto', name: 'Dexerto', url: 'https://www.dexerto.com/feed/', type: 'rss', tier: '社区情绪源', scope: '主播 / 玩家争议 / 游戏与网络文化' },
  { id: 'eurogamer', name: 'Eurogamer', url: 'https://www.eurogamer.net/feed', type: 'rss', scope: '欧洲游戏新闻 / 玩家文化 / 深度报道' },
  { id: 'pcgamesn', name: 'PCGamesN', url: 'https://www.pcgamesn.com/mainrss.xml', type: 'rss', tier: '趣味发现源', scope: 'PC 游戏 / Steam 社区 / 玩家奇闻' },
  { id: 'esports-gg', name: 'Esports.gg', url: 'https://esports.gg/feed/', type: 'rss', tier: '赛事核验源', scope: '国际电竞 / 赛事现场 / 选手与主播' },
  { id: 'pushsquare', name: 'Push Square', url: 'https://www.pushsquare.com/feeds/latest', type: 'rss', scope: 'PlayStation 生态 / 玩家社区' },
  { id: 'siliconera', name: 'Siliconera', url: 'https://www.siliconera.com/feed/', type: 'rss', tier: '趣味发现源', scope: '日本游戏 / ACG / 二次元社区' },
  { id: 'automaton-en', name: 'Automaton', url: 'https://automaton-media.com/en/feed/', type: 'rss', tier: '趣味发现源', scope: '日本游戏圈 / 开发者与玩家奇闻' },
  { id: 'playstation-blog', name: 'PlayStation Blog', url: 'https://blog.playstation.com/feed/', type: 'rss', tier: '官方核验源', scope: 'PlayStation 官方公告 / 产品与社区活动' },
  { id: 'windowscentral', name: 'Windows Central', url: 'https://www.windowscentral.com/feeds.xml', type: 'rss', scope: 'Windows 硬件 / 游戏生态' },
  { id: 'nintendoeverything', name: 'Nintendo Everything', url: 'https://nintendoeverything.com/feed/', type: 'rss', scope: '任天堂游戏生态' },
  { id: '4gamers', name: '4Gamers', url: 'https://www.4gamers.com.tw/rss/latest-news', type: 'rss', scope: '华语玩家社区 / 游戏报道' },
  { id: 'famitsu', name: 'Famitsu', url: 'https://www.famitsu.com/category/new-article/page/1', type: 'famitsu', scope: '日本游戏圈' },
  { id: 'xiaoheihe', name: '小黑盒社区', url: 'https://www.xiaoheihe.cn/app/bbs/home', type: 'xiaoheihe', tier: '社区情绪源', scope: '玩家奇闻 / 游戏梗 / 社区争议 / 实测体验', itemLimit: 20 },
  { id: 'sample-web-seeds', name: '样本新闻补录', url: '', type: 'reference', tier: '临时补录源', scope: '企微表样本反查网页；只用于本次初始化' }
];

module.exports = function createHotspotRadarRoutes(deps) {
  const root = deps.root || path.join(__dirname, '..', '..');
  const callMiniMaxChat = deps.callMiniMaxChat;
  const snapshotPath = path.join(root, 'data', 'style-library', 'hotspots', 'radar-snapshot.json');
  const feedbackPath = path.join(root, 'data', 'style-library', 'hotspots', 'radar-feedback.json');
  const scheduleHour = Math.max(0, Math.min(23, Number(process.env.HOTSPOT_RADAR_SCHEDULE_HOUR || 8) || 8));
  let scheduleTimer = null;
  let refreshPromise = null;

  function emptySnapshot() {
    return {
      generatedAt: '', scouts: sourcePlaceholders(), signals: [], hotspots: [],
      summary: summaryFor(sourcePlaceholders(), [], []),
      refresh: { requested: SOURCES.length, completed: 0, failed: 0, sources: [] },
      dataState: 'empty'
    };
  }

  function readSnapshot(viewerKey, viewerName) {
    if (!fs.existsSync(snapshotPath)) return emptySnapshot();
    const snapshot = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
    return attachFeedback(sanitizeSnapshot(Object.assign({}, snapshot, {
      scouts: mergeConfiguredSources(snapshot.scouts),
      dataState: 'snapshot',
      snapshotPath: 'data/style-library/hotspots/radar-snapshot.json'
    })), readFeedback(feedbackPath), viewerKey, viewerName);
  }

  async function refreshSnapshot() {
    const checkedAt = new Date().toISOString();
    const previousSnapshot = readSnapshot();
    const results = await mapLimit(SOURCES, 4, async function(source) {
      try {
        if (source.type === 'reference') {
          return { source, items: REFERENCE_ITEMS.map(function(item) { return makeSignal(source, item.title, item.url, item.summary, item.publishedAt); }).filter(isRecentVerifiedSignal), status: 'running', checkedAt };
        }
        if (source.type === 'xiaoheihe') {
          const items = (await collectXiaoheihe(root, source)).filter(isRecentVerifiedSignal);
          if (!items.length) return { source, items: [], status: 'idle', error: '近 3 天暂无已确认时间的社区帖子', checkedAt };
          return { source, items: items.slice(0, Math.max(1, Number(source.itemLimit) || SOURCE_ITEM_LIMIT)), status: 'running', checkedAt };
        }
        const content = await fetchText(source.url);
        const parsedItems = source.type === 'mrs'
          ? parseMrs(content, source)
          : source.type === 'famitsu'
            ? parseFamitsu(content, source)
            : source.type === 'gamersky'
              ? parseGamersky(content, source)
              : source.type === '5eplay'
                ? parse5EPlay(content, source)
                : source.type === '17173'
                  ? parse17173(content, source)
                  : source.type === '3dm'
                    ? parse3DM(content, source)
                    : source.type === 'sina-esports'
                      ? parseSinaEsports(content, source)
                      : source.type === 'dota2-cn'
                        ? parseDota2CN(content, source)
                        : source.type === 'qq-news'
                          ? parseQQNews(content, source)
                      : source.type === 'generic-news'
                        ? parseGenericNewsPage(content, source)
                  : source.type === 'dianjinghu'
                    ? parseDianjinghu(content, source)
            : parseRss(content, source);
        const sourceItemLimit = Math.max(1, Math.min(SOURCE_ITEM_LIMIT, Number(source.itemLimit) || SOURCE_ITEM_LIMIT));
        const candidates = filterSourceItems(parsedItems, source).slice(0, sourceItemLimit);
        if (!candidates.length) throw new Error('没有解析到文章');
        const items = (await verifyPublishedDates(candidates)).filter(isRecentVerifiedSignal);
        if (!items.length) return { source, items: [], status: 'idle', error: '近 3 天暂无已确认时间的新文章', checkedAt };
        return { source, items: items.slice(0, sourceItemLimit), status: 'running', checkedAt };
      } catch (error) {
        return { source, items: [], status: 'failed', error: shortError(error), checkedAt };
      }
    });

    const scouts = results.map(function(result) {
      return {
        id: result.source.id,
        board: 'game',
        name: result.source.name,
        scope: result.source.scope,
        tier: result.source.tier || sourceTier(result.source),
        cadence: '每日 ' + String(scheduleHour).padStart(2, '0') + ':00 自动刷新',
        sources: [result.source.type === 'rss' ? 'RSS' : '公开页面'],
        url: result.source.url,
        status: result.status,
        coverage: result.status === 'failed' ? 0 : 100,
        itemCount: result.items.length,
        lastCheckedAt: result.checkedAt,
        error: result.error || ''
      };
    });
    const signals = dedupeSimilarSignals(uniqueByUrl(results.flatMap(function(result) { return result.items; }))
      .filter(isRecentVerifiedSignal)
      .sort(function(a, b) { return dateValue(b.publishedAt) - dateValue(a.publishedAt); }));
    const completed = scouts.filter(function(item) { return item.status !== 'failed'; }).length;
    if (!completed) throw new Error('全部信息源均不可用，已保留上一次成功快照');
    const feedback = readFeedback(feedbackPath);
    const feedbackProfile = buildFeedbackProfile(feedback);
    const coarseResult = await modelCoarseFilter(signals, callMiniMaxChat, feedbackProfile);
    const coarseCandidates = coarseResult.items;
    const fineResult = await fineAnalyzeV2(coarseCandidates, callMiniMaxChat, feedbackProfile);
    const fineItems = applyEditorialFeedback(fineResult.items, feedback);
    const hotspots = mergePriorityHotspots(previousSnapshot, fineItems, checkedAt, feedback);
    const snapshot = {
      generatedAt: checkedAt,
      scouts,
      signals,
      hotspots,
      dailyReport: fineResult.report,
      feedback: feedbackProfile,
      summary: summaryFor(scouts, signals, hotspots),
      analysis: {
        method: fineResult.method,
        coarseMethod: coarseResult.method,
        coarseError: coarseResult.error || '',
        fineError: fineResult.error || '',
        rawCount: signals.length,
        coarseCount: coarseCandidates.length,
        fineCount: fineItems.length,
        selectedCount: hotspots.length,
        retainedCount: hotspots.filter(function(item) { return item.retainedFromPrevious; }).length,
        discardedCount: Math.max(0, signals.length - coarseCandidates.length),
        stages: [
          { id: 'raw', label: '原始采集', count: signals.length, note: '聚合公开信息源，保留原文证据' },
          { id: 'coarse', label: '模型粗筛', count: coarseCandidates.length, note: '先剔除普通新闻与无趣信息' },
          { id: 'fine', label: '模型细筛', count: fineItems.length, note: '简体整理、梯度、为什么热与评论方向' },
          { id: 'selected', label: '编辑复核池', count: hotspots.length, note: '按口语梯度复核，优先有意思的内容' }
        ]
      },
      refresh: {
        requested: scouts.length,
        completed,
        failed: scouts.length - completed,
        sources: scouts.map(function(item) {
          return { id: item.id, name: item.name, status: item.status === 'failed' ? 'failed' : 'completed', itemCount: item.itemCount, error: item.error || '' };
        })
      }
    };
    fs.mkdirSync(path.dirname(snapshotPath), { recursive: true });
    fs.writeFileSync(snapshotPath, JSON.stringify(snapshot, null, 2), 'utf8');
    return attachFeedback(Object.assign({}, snapshot, { dataState: 'refreshed' }), feedback);
  }

  function runRefresh() {
    if (refreshPromise) return refreshPromise;
    refreshPromise = refreshSnapshot().finally(function() { refreshPromise = null; });
    return refreshPromise;
  }

  function nextScheduleDelay(now) {
    const base = now || new Date();
    const next = new Date(base);
    next.setHours(scheduleHour, 0, 0, 0);
    if (next.getTime() <= base.getTime()) next.setDate(next.getDate() + 1);
    return next.getTime() - base.getTime();
  }

  function scheduleNextRefresh() {
    if (scheduleTimer) clearTimeout(scheduleTimer);
    scheduleTimer = setTimeout(function() {
      runRefresh()
        .then(function(result) {
          console.log('[hotspot-radar] scheduled refresh done:', result.analysis && result.analysis.fineCount || 0);
        })
        .catch(function(error) {
          console.warn('[hotspot-radar] scheduled refresh failed:', shortError(error));
        })
        .finally(scheduleNextRefresh);
    }, nextScheduleDelay());
    if (scheduleTimer.unref) scheduleTimer.unref();
  }

  function getRoute(body, cb) {
    const viewer = feedbackViewer(body);
    try { cb(readSnapshot(viewer.key, viewer.name)); }
    catch (error) { cb({ error: '热点雷达快照读取失败：' + shortError(error) }); }
  }

  function feedbackRoute(body, cb) {
    try {
      const rating = cleanText(body && body.rating);
      if (!['吊爆了', '还行', '不行'].includes(rating)) return cb({ error: '评分只支持：吊爆了、还行、不行' });
      const viewer = feedbackViewer(body);
      if (!viewer.key) return cb({ error: '未识别到当前登录用户，请重新登录后评分' });
      const current = readSnapshot(viewer.key, viewer.name);
      const hotspotId = cleanText(body && body.hotspotId);
      const item = (current.hotspots || []).find(function(row) { return row.id === hotspotId; });
      if (!item) return cb({ error: '选题不存在或已过期，请刷新后再评分' });
      const feedback = saveFeedback(feedbackPath, item, rating, viewer);
      const adjusted = attachFeedback(current, feedback, viewer.key, viewer.name);
      cb({
        ok: true,
        hotspotId,
        rating,
        feedback: adjusted.feedback,
        hotspots: adjusted.hotspots,
        summary: adjusted.summary,
        analysis: adjusted.analysis
      });
    } catch (error) {
      cb({ error: '热点评分保存失败：' + shortError(error) });
    }
  }

  function refreshRoute(body, cb) {
    const viewer = feedbackViewer(body);
    runRefresh()
      .then(function(result) { cb(attachFeedback(result, readFeedback(feedbackPath), viewer.key, viewer.name)); })
      .catch(function(error) { cb({ error: '热点雷达重新筛选失败：' + shortError(error) }); });
  }

  if (process.env.HOTSPOT_RADAR_REFRESH_ON_START === '1') {
    const bootstrapTimer = setTimeout(function() {
      runRefresh()
        .then(function(result) {
          console.log('[hotspot-radar] one-time startup refresh done:', result.analysis && result.analysis.fineCount || 0);
        })
        .catch(function(error) {
          console.warn('[hotspot-radar] one-time startup refresh failed:', shortError(error));
        });
    }, 500);
    if (bootstrapTimer.unref) bootstrapTimer.unref();
  }
  scheduleNextRefresh();

  return {
    '/api/hotspot-radar': getRoute,
    '/api/hotspot-radar/': getRoute,
    '/api/hotspot-radar/refresh': refreshRoute,
    '/api/hotspot-radar/feedback': feedbackRoute
  };
};

function coarseFilter(signals) {
  const popular = /英雄联盟|league of legends|lol\b|cs2|counter-strike|valorant|无畏契约|王者荣耀|逆水寒|米哈游|原神|崩坏|星穹铁道|恋与深空|叠纸|乙游|二游|任天堂|nintendo|playstation|xbox|steam|gta|怪物猎人|monster hunter|腾讯|网易|faker|t1\b|blg|edg|tes|donk|niko|kojima|小岛秀夫/i;
  const people = /选手|主播|教练|战队|俱乐部|player|streamer|coach|team|creator|director|producer|ceo|明星|夺冠|冠军|转会|退役|回应|道歉/i;
  const conflict = /争议|翻车|离谱|炸裂|逆天|草台班子|乌龙|公关|节奏|差评|投诉|爆冷|惨败|淘汰|封禁|下架|停更|停服|关服|泄露|取消|延迟|故障|漏洞|外挂|抄袭|起诉|罚款|抵制|道歉|controvers|ban\b|banned|lawsuit|delay|cancel|shutdown|outage|leak|cheat|apolog|backlash|upset/i;
  const announcement = /官宣|公布|发布|上线|测试|联动|更新|降价|销量|纪录|announc|release|launch|update|collab|sales|record/i;
  return signals.filter(function(signal) {
    return !isLowValueRoutineSports(signal);
  }).map(function(signal) {
    const text = [signal.title, signal.summary, signal.category].join(' ');
    const hours = signal.publishedAt ? Math.max(0, (Date.now() - dateValue(signal.publishedAt)) / 3600000) : 120;
    let score = Math.max(0, 30 - Math.min(hours, 144) / 6);
    const reasons = [];
    if (signal.sourceId === 'mrs-today') { score += 24; reasons.push('中文人工聚合源'); }
    if (signal.sourceId === 'sample-web-seeds') { score += 30; reasons.push('人工样本反查网页'); }
    if (popular.test(text)) { score += 20; reasons.push('国内玩家有认知'); }
    if (people.test(text)) { score += 18; reasons.push('有人物或赛事主体'); }
    if (conflict.test(text)) { score += 22; reasons.push('存在冲突/反差/舆论点'); }
    if (announcement.test(text)) { score += 9; reasons.push('存在明确事件节点'); }
    if (signal.summary && signal.url) { score += 8; reasons.push('原文素材完整'); }
    if (!/[\u3400-\u9fff]/.test(signal.title || '')) { score -= 8; reasons.push('需翻译和本土化'); }
    if (hours > 96) { score -= 24; reasons.push('时效偏弱'); }
    return Object.assign({}, signal, { coarseScore: Math.max(0, Math.round(score)), coarseReasons: reasons });
  }).filter(function(item) {
    return item.coarseScore >= 34;
  }).sort(function(a, b) {
    return b.coarseScore - a.coarseScore || dateValue(b.publishedAt) - dateValue(a.publishedAt);
  });
}

async function loadAccountProfiles(root) {
  let catalog = [];
  try { catalog = accountCatalog.publishAccountCatalog(); } catch (error) {}
  const byName = new Map();
  catalog.forEach(function(account) {
    byName.set(account.name, {
      id: account.id,
      name: account.name,
      groupName: account.groupName || '',
      description: account.description || '',
      styleHint: account.styleHint || '',
      positioning: '',
      topics: ''
    });
  });
  const styles = await readConfirmedStyles(path.join(root, 'data', 'account_styles.db'));
  styles.forEach(function(style) {
    const card = style.styleCard || {};
    const existing = byName.get(style.name) || { id: style.id, name: style.name, groupName: '', description: '', styleHint: '' };
    existing.positioning = card.positioning || '';
    existing.topics = card.topics || '';
    existing.styleHint = [existing.styleHint, card.tone, card.titleStyle].filter(Boolean).join('；').slice(0, 500);
    byName.set(style.name, existing);
  });
  return Array.from(byName.values());
}

function readConfirmedStyles(dbPath) {
  return new Promise(function(resolve) {
    if (!fs.existsSync(dbPath)) return resolve([]);
    const db = new sqlite3.Database(dbPath);
    db.get("SELECT payload FROM account_style_state WHERE id='library'", function(error, row) {
      db.close();
      if (error || !row) return resolve([]);
      try {
        resolve(JSON.parse(row.payload || '[]').filter(function(style) { return style && style.styleCard && style.styleCard.confirmed; }));
      } catch (e) { resolve([]); }
    });
  });
}

async function fineAnalyze(candidates, accounts, callMiniMaxChat) {
  if (!candidates.length) return { method: 'rules-empty', items: [] };
  if (typeof callMiniMaxChat !== 'function') return fallbackFine(candidates, accounts, 'rules-fallback');
  const accountLines = accounts.map(function(account) {
    const usefulDescription = /等待补充|既有内容风格/.test(account.description) ? '' : account.description;
    return [account.name, account.groupName, usefulDescription, account.positioning, account.topics].filter(Boolean).join('｜').slice(0, 420);
  });
  const candidatePayload = candidates.slice(0, 28).map(function(item) {
    return {
      id: item.id,
      source: item.source,
      title: item.title,
      summary: item.summary.slice(0, 240),
      publishedAt: item.publishedAt,
      coarseScore: item.coarseScore,
      coarseReasons: item.coarseReasons
    };
  });
  const system = [
    '你是游戏短视频公司的资深选题总监。只返回严格 JSON，不要 Markdown。',
    '目标不是做新闻摘要，而是从候选资讯中找能被国内玩家看懂、能落成短视频、适合现有账号的选题。',
    '人工选题表的规律：优先人物/选手/主播/俱乐部、赛果清算、离谱反差、舆论冲突、官方事故、玩家梗；普通新品、泛硬件、单纯销量、国外小众资讯要降级。',
    '所有英文、日文、繁体中文必须整理为自然简体中文，不能直译腔。不得编造原文没有的事实。',
    '优先级参考：T1=立刻跟，T1.5=高优先，T2=值得做，T2.5=可做，T3=观察；只输出 select 或 watch，不输出低价值项。',
    '账号匹配必须使用给定账号名；不确定时宁可少匹配。每条最多匹配3个账号。'
  ].join('\n');
  const user = [
    '现有账号：\n' + accountLines.join('\n'),
    '候选资讯：\n' + JSON.stringify(candidatePayload),
    '返回格式：{"items":[{"signalId":"原id","titleZh":"简体选题标题","summaryZh":"两句内整理","type":"赛事电竞|官方官宣|突发运营|娱乐破圈","priority":"T1|T1.5|T2|T2.5|T3","aiScore":0,"decision":"select|watch","whyWorth":"为什么值得做","hook":"短视频切口/开头钩子","accountFits":[{"accountName":"现有账号名","reason":"匹配原因","angle":"该账号具体讲法"}],"materialNeeds":["需要补的素材"],"risk":"核实或表达风险"}]}。最多16条，其中select最多10条，按价值降序。'
  ].join('\n\n');
  try {
    const reply = await callMiniMaxChat(system, user, 9000, { model: HOTSPOT_RADAR_MODEL, temperature: 0.15, timeoutMs: 180000 });
    const parsed = parseJsonObject(reply);
    const rows = Array.isArray(parsed.items) ? parsed.items : [];
    const byId = new Map(candidates.map(function(item) { return [item.id, item]; }));
    const accountNames = new Set(accounts.map(function(item) { return item.name; }));
    const items = rows.map(function(row) {
      const signal = byId.get(String(row.signalId || ''));
      if (!signal || !['select', 'watch'].includes(row.decision)) return null;
      const fits = (Array.isArray(row.accountFits) ? row.accountFits : []).filter(function(fit) { return accountNames.has(fit.accountName); }).slice(0, 3);
      const score = Math.max(0, Math.min(100, Number(row.aiScore) || signal.coarseScore));
      return {
        id: 'hotspot:' + hash(signal.url || signal.title),
        signalId: signal.id,
        board: 'game',
        title: cleanText(row.titleZh || signal.title),
        rawTitle: signal.title,
        summary: cleanText(row.summaryZh || signal.summary),
        url: signal.url,
        publishedAt: signal.publishedAt,
        source: signal.source,
        type: cleanText(row.type || '游戏综合'),
        category: signal.category,
        decision: row.decision,
        status: row.decision === 'select' ? 'ready' : 'watch',
        priorityLabel: cleanText(row.priority || (row.decision === 'select' ? 'T2' : 'T3')),
        score,
        coarseScore: signal.coarseScore,
        coarseReasons: signal.coarseReasons,
        freshness: freshness(signal.publishedAt),
        whyWorth: cleanText(row.whyWorth),
        hook: cleanText(row.hook),
        accountFits: fits.map(function(fit) { return { accountName: fit.accountName, reason: cleanText(fit.reason), angle: cleanText(fit.angle) }; }),
        materialNeeds: (Array.isArray(row.materialNeeds) ? row.materialNeeds : []).map(cleanText).filter(Boolean).slice(0, 5),
        risk: cleanText(row.risk),
        evidence: [signal.source + '：' + signal.title]
      };
    }).filter(Boolean).slice(0, 16);
    if (!items.length) throw new Error('AI 未返回有效候选');
    return { method: 'ai-account-fit', items };
  } catch (error) {
    const fallback = fallbackFine(candidates, accounts, 'rules-fallback');
    fallback.error = shortError(error);
    return fallback;
  }
}

function fallbackFine(candidates, accounts, method) {
  const names = new Set(accounts.map(function(item) { return item.name; }));
  return {
    method,
    items: candidates.slice(0, 12).map(function(signal, index) {
      const item = toHotspot(signal, index);
      item.decision = index < 6 ? 'select' : 'watch';
      item.status = item.decision === 'select' ? 'ready' : 'watch';
      item.priorityLabel = index < 3 ? 'T2' : 'T3';
      item.coarseScore = signal.coarseScore;
      item.coarseReasons = signal.coarseReasons;
      item.whyWorth = signal.coarseReasons.join('、');
      item.hook = '待 AI 进一步整理切口';
      item.accountFits = names.has('最游话说') ? [{ accountName: '最游话说', reason: '通用游戏热点账号', angle: '从玩家最关心的反差点切入' }] : [];
      item.materialNeeds = ['核对原文', '补充国内社区讨论或视频素材'];
      item.risk = '当前为规则粗筛结果，需人工复核';
      return item;
    })
  };
}

function parseJsonObject(value) {
  let text = String(value || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start >= 0 && end > start) text = text.slice(start, end + 1);
  return JSON.parse(text);
}

async function callRadarModel(callMiniMaxChat, system, user, maxTokens, options) {
  let lastError;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      return await callMiniMaxChat(system, user, maxTokens, options);
    } catch (error) {
      lastError = error;
      const retryable = /HTTP (?:408|409|425|429|5\d\d)|ECONNRESET|ETIMEDOUT|socket|temporarily unavailable|524/i.test(shortError(error));
      if (!retryable || attempt === 2) throw error;
      await new Promise(function(resolve) { setTimeout(resolve, attempt * 2000); });
    }
  }
  throw lastError;
}

async function modelCoarseFilter(signals, callMiniMaxChat, feedbackProfile) {
  const eligibleSignals = signals.filter(function(signal) { return !isLowValueRoutineSports(signal); });
  const prefilteredSignals = coarseFilter(signals).slice(0, COARSE_ITEM_LIMIT);
  const modelSignals = prefilteredSignals.length ? prefilteredSignals : eligibleSignals.slice(0, COARSE_ITEM_LIMIT);
  const fallback = function(method) {
    return { method: method, items: modelSignals };
  };
  if (typeof callMiniMaxChat !== 'function') return fallback('rules-fallback');
  const payload = modelSignals.map(function(item) {
    return {
      id: item.id,
      source: item.source,
      title: item.title,
      summary: item.summary.slice(0, 150),
      publishedAt: item.publishedAt
    };
  });
  const system = [
    '你是游戏短视频团队的第一轮选题编辑。只返回严格 JSON。',
    '这一步只做粗筛，不写成稿。你会分批收到全量资讯，每批留下约20%真正有继续细看价值的内容。',
    '参考人工选题习惯：优先选手、主播、战队、俱乐部、赛事赛果与清算、离谱事故、玩家冲突、官方骚操作、舆论反差、能形成评论区争论或梗的内容。',
    '同时重点保留二游、乙游和玩家社群里的大型公关事故或群体事件，例如“恋与深空新男主争议”这类多轮反转、官方回应、玩家站队同时存在的内容。',
    '普通新品、常规更新、单纯销量、折扣、国外小众人物、没有国内玩家认知的行业小新闻应淘汰，除非反差或故事性非常强。',
    '游戏外的中外奇闻、荒诞社会事件、擦边或两性话题，只要有强反差、争议、人物故事或评论空间，也可以保留。普通体育赛果、排名和常规赛程如果没有故事性才淘汰。',
    '不要因为来源权威就保留，也不要按媒体热度排序；核心判断是短视频是否好讲、好玩、能引发评论。',
    '前期宁可稍宽，不要错杀：粗筛池最多保留100条。',
    feedbackPrompt(feedbackProfile)
  ].join('\n');
  try {
    const batches = chunkArray(payload, 50);
    const batchResults = await mapLimit(batches, MODEL_BATCH_CONCURRENCY, async function(batch, index) {
      const user = '第' + (index + 1) + '/' + batches.length + '批资讯：\n' + JSON.stringify(batch) + '\n\n返回 {"items":[{"signalId":"原id","coarseReason":"一句话说明为什么值得细看"}]}。前期放宽，本批可保留15到25条，但普通流水账仍淘汰。';
      try {
        const reply = await callRadarModel(callMiniMaxChat, system, user, 3200, { model: HOTSPOT_RADAR_MODEL, temperature: 0.1, timeoutMs: 120000 });
        const parsed = parseJsonObject(reply);
        return { rows: Array.isArray(parsed.items) ? parsed.items : [], error: '' };
      } catch (error) {
        return { rows: [], error: '第' + (index + 1) + '批：' + shortError(error) };
      }
    });
    const byId = new Map(modelSignals.map(function(item) { return [item.id, item]; }));
    const seen = new Set();
    const items = dedupeSimilarSignals(batchResults.flatMap(function(result) { return result.rows; }).map(function(row) {
      const signal = byId.get(String(row.signalId || ''));
      if (!signal || seen.has(signal.id)) return null;
      seen.add(signal.id);
      return Object.assign({}, signal, { modelCoarseReason: cleanText(row.coarseReason) });
    }).filter(Boolean)).slice(0, COARSE_ITEM_LIMIT);
    if (!items.length) throw new Error('模型粗筛未返回有效候选');
    return { method: 'ai-coarse-batched', items, error: batchResults.map(function(result) { return result.error; }).filter(Boolean).join('；') };
  } catch (error) {
    const result = fallback('rules-fallback');
    result.error = shortError(error);
    return result;
  }
}

async function fineAnalyzeV2(candidates, callMiniMaxChat, feedbackProfile) {
  if (!candidates.length) return { method: 'ai-fine-empty', items: [] };
  if (typeof callMiniMaxChat !== 'function') return fallbackFineV2(candidates, 'rules-fallback');
  const payload = candidates.map(function(item) {
    return {
      id: item.id,
      source: item.source,
      title: item.title,
      summary: item.summary.slice(0, 320),
      publishedAt: item.publishedAt,
      coarseReason: item.modelCoarseReason || item.coarseReasons && item.coarseReasons.join('、') || ''
    };
  });
  const system = [
    '你是游戏短视频团队的第二轮资深选题编辑。只返回严格 JSON，不要Markdown。',
    '逐条判断粗筛候选，所有真正值得人工看的选题都可以留下，不设总条数上限。所有英文、日文、繁体中文都整理为自然简体中文，不能保留翻译腔。',
    '最终字段要贴近人工选题表：为什么热、评论方向、切入点。内容必须好玩、能讲、能引发玩家评论，而不是新闻摘要。',
    '新闻只是事实底座。优先选择带有荒诞感、戏剧性、群体对立、官方乌龙、人物反差或连续反转的事件；大型二游/乙游公关事件可进入最高档。',
    '不要把范围机械限制成纯游戏。中外奇闻、荒诞社会事件、擦边或两性话题可以进入娱乐破圈；只淘汰没有人物故事、反差、争议或评论空间的普通体育赛果与常规新闻。',
    '为什么热：说明当下节点、人物/玩家认知、冲突或传播原因。',
    '评论方向：写观众可能讨论、站队、玩梗或争论的具体方向，不写空泛的“引发热议”。',
    '切入点：给一句能开视频的角度，要有反差、人物、梗或疑问感，但不能编造事实。',
    '任何字段都不允许出现乱码占位符“�”；如原文有外文或繁体，必须重写成完整自然的简体中文。',
    '选题梯度只使用五档口语：吊爆了=现在就值得跟；有点东西=优先细看；能做=角度成立；还行=有条件可做；先看看=放观察池。',
    '不要输出热度分、账号建议、素材缺口或风险字段。重复事件只留角度更完整的一条。',
    '每批条数不设硬限制；值得看的都留下，不值得的不要为了凑数保留。',
    feedbackPrompt(feedbackProfile)
  ].join('\n');
  try {
    const batches = chunkArray(payload, 12);
    async function analyzeBatch(batch, index, isRetry) {
      const user = '第' + (index + 1) + '/' + batches.length + '批粗筛候选：\n' + JSON.stringify(batch) + '\n\n返回 {"items":[{"signalId":"原id","titleZh":"简体选题标题","summaryZh":"两句内事件整理","type":"赛事电竞|官方官宣|突发运营|娱乐破圈","grade":"吊爆了|有点东西|能做|还行|先看看","whyHot":"为什么热","commentDirection":"具体评论方向","entryPoint":"好玩的切入点"}]}。本批不限制保留数，逐条判断。';
      try {
        const reply = await callRadarModel(callMiniMaxChat, system, user, 3600, { model: HOTSPOT_RADAR_MODEL, temperature: 0.22, timeoutMs: 75000 });
        const parsed = parseJsonObject(reply);
        return { rows: Array.isArray(parsed.items) ? parsed.items : [], error: '' };
      } catch (error) {
        return { rows: [], error: '第' + (index + 1) + '批' + (isRetry ? '重试' : '') + '：' + shortError(error) };
      }
    }
    const batchResults = await mapLimit(batches, MODEL_BATCH_CONCURRENCY, function(batch, index) {
      return analyzeBatch(batch, index, false);
    });
    for (let index = 0; index < batchResults.length; index += 1) {
      if (!batchResults[index].rows.length) batchResults[index] = await analyzeBatch(batches[index], index, true);
    }
    const byId = new Map(candidates.map(function(item) { return [item.id, item]; }));
    const seen = new Set();
    const grades = new Set(['吊爆了', '有点东西', '能做', '还行', '先看看']);
    const analyzedItems = batchResults.flatMap(function(result) { return result.rows; }).map(function(row) {
      const signal = byId.get(String(row.signalId || ''));
      if (!signal || seen.has(signal.id)) return null;
      seen.add(signal.id);
      const grade = grades.has(String(row.grade || '').trim()) ? String(row.grade).trim() : '先看看';
      return {
        id: 'hotspot:' + hash(signal.url || signal.title),
        signalId: signal.id,
        board: 'game',
        title: cleanText(row.titleZh || signal.title),
        rawTitle: signal.title,
        summary: cleanText(row.summaryZh || signal.summary),
        url: signal.url,
        publishedAt: signal.publishedAt,
        source: signal.source,
        type: normalizeBoardType(row.type, signal),
        category: signal.category,
        gradeLabel: grade,
        freshness: freshness(signal.publishedAt),
        whyHot: cleanText(row.whyHot),
        commentDirection: cleanText(row.commentDirection),
        entryPoint: cleanText(row.entryPoint),
        coarseReason: signal.modelCoarseReason || '',
        evidence: [signal.source + '：' + signal.title]
      };
    }).filter(Boolean);
    const repairedItems = await repairCorruptHotspots(analyzedItems, callMiniMaxChat);
    const items = sortHotspots(applyEditorialGuardrails(repairedItems));
    if (!items.length) throw new Error('模型细筛未返回有效候选');
    const report = await generateDailyReport(items, callMiniMaxChat);
    return { method: 'ai-two-pass-batched', items, report, error: batchResults.map(function(result) { return result.error; }).filter(Boolean).join('；') };
  } catch (error) {
    const result = fallbackFineV2(candidates, 'rules-fallback');
    result.error = shortError(error);
    return result;
  }
}

async function repairCorruptHotspots(items, callMiniMaxChat) {
  const corrupt = items.filter(hasCorruptHotspotText);
  if (!corrupt.length || typeof callMiniMaxChat !== 'function') return items.map(sanitizeHotspotText);
  const replacements = new Map();
  const batches = chunkArray(corrupt, 12);
  await mapLimit(batches, MODEL_BATCH_CONCURRENCY, async function(batch) {
    const payload = batch.map(function(item) {
      return {
        id: item.id, rawTitle: item.rawTitle, source: item.source, publishedAt: item.publishedAt,
        title: item.title, summary: item.summary, type: item.type, whyHot: item.whyHot,
        commentDirection: item.commentDirection, entryPoint: item.entryPoint
      };
    });
    const system = [
      '你是中文游戏选题编辑，只返回严格JSON。',
      '下面卡片在传输中出现了乱码占位符“�”。结合原始标题和上下文，把六个内容字段完整重写为自然简体中文。',
      '不得保留“�”、翻译腔或繁体字，不得编造原文没有的事实；type只能是赛事电竞、官方官宣、突发运营、娱乐破圈之一。'
    ].join('\n');
    const user = JSON.stringify(payload) + '\n返回 {"items":[{"id":"原id","title":"完整简体标题","summary":"两句内整理","type":"四选一","whyHot":"为什么热","commentDirection":"评论方向","entryPoint":"好玩的切入点"}]}。';
    try {
      const reply = await callRadarModel(callMiniMaxChat, system, user, 7000, { model: HOTSPOT_RADAR_MODEL, temperature: 0.12, timeoutMs: 120000 });
      const parsed = parseJsonObject(reply);
      (Array.isArray(parsed.items) ? parsed.items : []).forEach(function(row) {
        if (!row || !row.id) return;
        const cleaned = {
          title: cleanText(row.title), summary: cleanText(row.summary), type: cleanText(row.type),
          whyHot: cleanText(row.whyHot), commentDirection: cleanText(row.commentDirection), entryPoint: cleanText(row.entryPoint)
        };
        if (!Object.values(cleaned).some(hasReplacementCharacter)) replacements.set(String(row.id), cleaned);
      });
    } catch (error) {}
  });
  return items.map(function(item) {
    const repaired = replacements.get(item.id);
    return sanitizeHotspotText(repaired ? Object.assign({}, item, repaired, { type: normalizeBoardType(repaired.type, item) }) : item);
  });
}

function hasReplacementCharacter(value) {
  return String(value || '').includes('\uFFFD');
}

function hasCorruptHotspotText(item) {
  return ['title', 'summary', 'type', 'whyHot', 'commentDirection', 'entryPoint', 'coarseReason'].some(function(key) { return hasReplacementCharacter(item && item[key]); });
}

function sanitizeHotspotText(item) {
  const clean = Object.assign({}, item);
  ['title', 'summary', 'whyHot', 'commentDirection', 'entryPoint', 'coarseReason'].forEach(function(key) {
    clean[key] = cleanText(String(clean[key] || '').replace(/\uFFFD+/g, '')).trim();
  });
  clean.type = normalizeBoardType(clean.type, clean);
  return clean;
}

function normalizeBoardType(value, signal) {
  const text = cleanText(value).replace(/\uFFFD+/g, '');
  const allowed = ['赛事电竞', '官方官宣', '突发运营', '娱乐破圈'];
  const exact = allowed.find(function(item) { return text === item; });
  if (exact) return exact;
  if (/赛事|电竞/.test(text)) return '赛事电竞';
  if (/官宣|官方/.test(text)) return '官方官宣';
  if (/突发|运营/.test(text)) return '突发运营';
  if (/娱乐|破圈/.test(text)) return '娱乐破圈';
  return classifyBoard(signal || { title: '', summary: '' });
}

async function generateDailyReport(items, callMiniMaxChat) {
  const fallback = function() { return normalizeDailyReport(null, items); };
  if (!items.length || typeof callMiniMaxChat !== 'function') return fallback();
  const payload = items.map(function(item) {
    return { title: item.title, type: item.type, grade: item.gradeLabel, whyHot: item.whyHot, commentDirection: item.commentDirection };
  });
  const system = [
    '你是“乌萨奇汇报”的值班编辑。只返回严格JSON。',
    '根据已经完成两轮筛选的选题写每日日报。口吻像一只认真值班、偶尔惊掉胡萝卜的小兔子：可爱、短促、有梗，但不幼稚，不堆颜文字，事实准确。',
    '总结今天真正有意思的主线，不要逐条复述新闻。'
  ].join('\n');
  const user = '今日选题：\n' + JSON.stringify(payload) + '\n\n返回 {"headline":"今日一句话标题","overview":"80到140字总览","signals":["最值得看的三条结论"],"communityMood":"今天玩家情绪一句话","tomorrowWatch":["明天继续盯的2到4件事"]}。';
  try {
    const reply = await callMiniMaxChat(system, user, 2200, { model: HOTSPOT_RADAR_MODEL, temperature: 0.35, timeoutMs: 90000 });
    return normalizeDailyReport(parseJsonObject(reply), items);
  } catch (error) {
    return fallback();
  }
}

function chunkArray(items, size) {
  const chunks = [];
  for (let index = 0; index < items.length; index += size) chunks.push(items.slice(index, index + size));
  return chunks;
}

function fallbackFineV2(candidates, method) {
  const boardOrder = ['赛事电竞', '突发运营', '官方官宣', '娱乐破圈'];
  const grouped = new Map(boardOrder.map(function(board) { return [board, []]; }));
  const deduped = dedupeSimilarSignals(candidates);
  const substantive = deduped.filter(function(signal) { return !isPlainNews(signal); });
  substantive.forEach(function(signal) { grouped.get(classifyBoard(signal)).push(signal); });
  const selected = [];
  const maxDepth = Math.max(0, ...Array.from(grouped.values()).map(function(rows) { return rows.length; }));
  for (let round = 0; round < maxDepth; round += 1) {
    boardOrder.forEach(function(board) {
      const signal = grouped.get(board)[round];
      if (signal) selected.push(signal);
    });
  }
  const fallbackCandidates = selected.slice(0, 30);
  const items = sortHotspots(applyEditorialGuardrails(fallbackCandidates.map(function(signal, index) {
      const board = classifyBoard(signal);
      const judgement = fallbackJudgement(signal, board);
      return {
        id: 'hotspot:' + hash(signal.url || signal.title), signalId: signal.id, board: 'game',
        title: signal.title, rawTitle: signal.title, summary: signal.summary, url: signal.url,
        publishedAt: signal.publishedAt, source: signal.source, type: board, category: signal.category,
        gradeLabel: judgement.grade, freshness: freshness(signal.publishedAt),
        whyHot: judgement.whyHot, commentDirection: judgement.commentDirection,
        entryPoint: judgement.entryPoint, coarseReason: signal.modelCoarseReason || (signal.coarseReasons || []).join('、')
      };
    })));
  return { method, items, report: normalizeDailyReport(null, items) };
}

function classifyBoard(signal) {
  const text = [signal.title, signal.summary].join(' ');
  if (/比赛|赛事|赛果|夺冠|冠军|淘汰|决赛|半决赛|小组赛|战胜|击败|不敌|战队|选手|教练|转会|退役|msi|ewc|xpl|kpl|lpl|cs2|valorant|esports|tournament|final\b/i.test(text)) return '赛事电竞';
  if (/争议|翻车|事故|乌龙|公关|道歉|抵制|投诉|差评|封禁|删号|停更|停服|关服|泄露|外挂|漏洞|故障|取消|下架|处罚|罚款|抄袭|骚扰|危机|backlash|ban\b|outage|controvers/i.test(text)) return '突发运营';
  if (/官宣|宣布|公布|发布|上线|发售|更新|联动|测试|降价|免费|新作|预告|版本|开放|推出|launch|release|announce|update|collab/i.test(text)) return '官方官宣';
  return '娱乐破圈';
}

function fallbackJudgement(signal, board) {
  const text = [signal.title, signal.summary].join(' ');
  const explosive = /争议|翻车|乌龙|删号|停更|关服|罚款|抵制|道歉|爆冷|惨败|3比2|3-2|冠军|夺冠|首次|首个|反转|离谱|泄露/i.test(text);
  const interesting = explosive || /选手|主播|教练|玩家|俱乐部|米哈游|腾讯|网易|t1|blg|edg|faker|donk|恋与深空/i.test(text);
  const grade = isPlainNews(signal) ? '先看看' : explosive ? '吊爆了' : interesting ? '有点东西' : signal.sourceId === 'sample-web-seeds' ? '能做' : '还行';
  const templates = {
    '赛事电竞': {
      whyHot: '赛果和人物关系都明确，赢输之后天然会出现清算、护队和玩梗，国内玩家不需要额外理解成本。',
      commentDirection: '围绕谁打得最好、谁该背锅、赛前预测是否被打脸，以及下一场还能不能延续展开。',
      entryPoint: '别只报比分，从“比赛结束后第一个要被清算的人是谁”切进去。'
    },
    '突发运营': {
      whyHot: '官方操作与玩家预期发生正面冲突，事件还有回应、反转或后续处理，评论区容易迅速站队。',
      commentDirection: '讨论官方到底是及时止损还是越描越黑，玩家反应是否过头，以及换成自己会不会退坑。',
      entryPoint: '从“本来只是一条公告，怎么最后把整个玩家圈都点着了”切进去。'
    },
    '官方官宣': {
      whyHot: '信息节点明确，涉及熟悉IP、价格、版本或厂商动作，重点在公告背后的玩家得失和反差。',
      commentDirection: '老玩家看诚意，新玩家看值不值得入坑，同时对比官宣前后的预期落差。',
      entryPoint: '不念公告，先问一句：这次到底是谁赚了、谁成了大冤种？'
    },
    '娱乐破圈': {
      whyHot: '事件本身有反差、人物感或跨圈认知，即使不熟悉游戏也能听懂笑点。',
      commentDirection: '让玩家补充同类名场面、判断这是偶然还是传统艺能，并围绕人物反差玩梗。',
      entryPoint: '把它当游戏圈今日怪事讲：正常人想不到，但玩家一看就懂。'
    }
  };
  return Object.assign({ grade }, templates[board]);
}

function isPlainNews(signal) {
  const text = signal.title || '';
  const routine = /常规更新|多款游戏更新|版本更新|登陆|上架|发售|开放预购|永久降价|折扣|销量|配置要求|补丁|新增角色|新预告|实机预告|发布.*预告|开启公测|现已推出|available now|launches|release date/i.test(text);
  const story = /争议|翻车|离谱|乌龙|公关|道歉|抵制|投诉|差评|封禁|删号|停更|停服|关服|泄露|取消|下架|处罚|罚款|抄袭|反转|爆冷|惨败|冠军|夺冠|纪录|首次|首个/i.test(text);
  return routine && !story;
}

function isLowValueRoutineSports(item) {
  const text = cleanText([item && item.title, item && item.rawTitle, item && item.summary, item && item.category].filter(Boolean).join(' '));
  const realWorldSports = /世界杯|美加墨|足球国家队|男足|女足|英超|欧冠|西甲|意甲|德甲|法甲|中超|亚冠|NBA|CBA|篮球联赛|网球公开赛|温网|法网|美网|澳网|奥运会|世界锦标赛|F1|一级方程式/i;
  const gamingAnchor = /游戏|电竞|电子竞技|选手|战队|俱乐部|主播|玩家|赛事版本|英雄联盟|league of legends|\blol\b|cs2|counter-strike|valorant|无畏契约|王者荣耀|和平精英|dota|steam|xbox|playstation|switch|任天堂|ea sports|fifa\s*\d|足球经理|实况足球|nba\s*2k/i;
  const storyAnchor = /离谱|荒诞|奇闻|乌龙|争议|冲突|丑闻|反转|翻车|道歉|天价|账单|票价|退钱哥|出轨|恋情|两性|色情|情色|擦边|成人|裸照|裸体|性感|性暗示|onlyfans|porn|sex|nude|scandal|controvers|backlash/i;
  return realWorldSports.test(text) && !gamingAnchor.test(text) && !storyAnchor.test(text);
}

function applyEditorialGuardrails(items) {
  const guarded = items.filter(function(item) {
    return !isLowValueRoutineSports(item);
  }).map(function(item) {
    const plain = isPlainNews({ title: item.rawTitle || '' }) || isPlainNews({ title: item.title || '' });
    return plain ? Object.assign({}, item, { gradeLabel: '先看看' }) : item;
  });
  const seenClusters = new Set();
  const kept = [];
  guarded.forEach(function(item) {
    const cluster = editorialEventCluster([item.title, item.rawTitle, item.summary].join(' '));
    if (cluster && seenClusters.has(cluster)) return;
    const duplicate = kept.some(function(existing) {
      return sameEvent(item.title, existing.title, item.publishedAt, existing.publishedAt)
        || sameEvent(item.rawTitle, existing.rawTitle, item.publishedAt, existing.publishedAt);
    });
    if (duplicate) return;
    if (cluster) seenClusters.add(cluster);
    kept.push(item);
  });
  return kept;
}

function editorialEventCluster(value) {
  const text = cleanText(value).toLowerCase();
  if (/小岛秀夫|hideo kojima/i.test(text) && /电影|电影院|影院|cinema|movie/i.test(text) && /死|去世|临终|death|die/i.test(text)) return 'hideo-kojima-cinema-death-wish';
  if (/(微软|microsoft|xbox)/i.test(text) && /(删号|清空|被盗|blocks? another user|own nothing|game library|onedrive|数字游戏.*归谁)/i.test(text)) return 'microsoft-account-library-deletion';
  if (/(英雄联盟|league of legends|\blol\b)/i.test(text) && /(经典|怀旧|classic|season\s*3|初期環境)/i.test(text)) return 'lol-classic-mode';
  if (/glen schofield/i.test(text) && /(退休|退役|retir)/i.test(text)) return 'glen-schofield-retirement';
  if (/(怪物猎人[：:]?荒野|monster hunter wilds)/i.test(text) && /(永久降价|降价|price cut)/i.test(text)) return 'monster-hunter-wilds-price-cut';
  return '';
}

function sortHotspots(items) {
  const rank = { '吊爆了': 0, '有点东西': 1, '能做': 2, '还行': 3, '先看看': 4 };
  return items.slice().sort(function(a, b) {
    return (rank[a.gradeLabel] == null ? 5 : rank[a.gradeLabel]) - (rank[b.gradeLabel] == null ? 5 : rank[b.gradeLabel]) || dateValue(b.publishedAt) - dateValue(a.publishedAt);
  });
}

function priorityRetentionStart(item, snapshotGeneratedAt) {
  return dateValue(item && (item.prioritySince || item.selectedAt)) || dateValue(snapshotGeneratedAt) || dateValue(item && item.publishedAt);
}

function isPriorityRetentionActive(item, snapshotGeneratedAt, nowValue) {
  if (!item || !PRIORITY_GRADES.has(item.gradeLabel)) return false;
  const start = priorityRetentionStart(item, snapshotGeneratedAt);
  if (!start) return false;
  const age = (nowValue || Date.now()) - start;
  return age >= -6 * 60 * 60 * 1000 && age <= THREE_DAYS_MS;
}

function mergePriorityHotspots(previousSnapshot, currentItems, checkedAt, feedback) {
  const previousItems = applyEditorialFeedback(Array.isArray(previousSnapshot && previousSnapshot.hotspots) ? previousSnapshot.hotspots : [], feedback);
  const previousById = new Map(previousItems.map(function(item) { return [item.id, item]; }));
  const checkedTime = dateValue(checkedAt) || Date.now();
  const current = (currentItems || []).map(function(item) {
    const previous = previousById.get(item.id);
    if (!PRIORITY_GRADES.has(item.gradeLabel)) return item;
    const previousPrioritySince = previous && PRIORITY_GRADES.has(previous.gradeLabel)
      ? priorityRetentionStart(previous, previousSnapshot && previousSnapshot.generatedAt)
      : 0;
    const prioritySince = new Date(previousPrioritySince || checkedTime).toISOString();
    return Object.assign({}, item, {
      prioritySince,
      retainedUntil: new Date(dateValue(prioritySince) + THREE_DAYS_MS).toISOString()
    });
  });
  const currentIds = new Set(current.map(function(item) { return item.id; }));
  const retained = previousItems.filter(function(item) {
    return !currentIds.has(item.id)
      && isPriorityRetentionActive(item, previousSnapshot && previousSnapshot.generatedAt, checkedTime);
  }).map(function(item) {
    const prioritySince = new Date(priorityRetentionStart(item, previousSnapshot && previousSnapshot.generatedAt)).toISOString();
    return Object.assign({}, item, {
      prioritySince,
      retainedUntil: new Date(dateValue(prioritySince) + THREE_DAYS_MS).toISOString(),
      retainedFromPrevious: true,
      freshness: freshness(item.publishedAt)
    });
  });
  return sortHotspots(current.concat(retained));
}

function normalizeDailyReport(report, items) {
  const value = report && typeof report === 'object' ? report : {};
  const top = items.slice(0, 3);
  return {
    title: '乌萨奇汇报',
    headline: cleanText(value.headline || (top.length ? '今天的游戏圈，胡萝卜差点拿不稳了' : '今天暂时风平浪静')),
    overview: cleanText(value.overview || (top.length ? '今天收进来的内容已经完成两轮筛选。赛事清算、官方操作和玩家争议仍是最容易长出好选题的地方，先看下面三件，再决定今晚追哪只瓜。' : '今天还没有足够的有效内容，乌萨奇继续蹲守。')),
    signals: (Array.isArray(value.signals) ? value.signals : top.map(function(item) { return item.title; })).map(cleanText).filter(Boolean).slice(0, 3),
    communityMood: cleanText(value.communityMood || '玩家今天的统一态度：新闻可以普通，操作不能无聊。'),
    tomorrowWatch: (Array.isArray(value.tomorrowWatch) ? value.tomorrowWatch : items.slice(3, 6).map(function(item) { return item.title; })).map(cleanText).filter(Boolean).slice(0, 4)
  };
}

function sourcePlaceholders() {
  return SOURCES.map(function(source) {
    return { id: source.id, board: 'game', name: source.name, scope: source.scope, tier: source.tier || sourceTier(source), url: source.url, status: 'pending', itemCount: 0 };
  });
}

function mergeConfiguredSources(savedScouts) {
  const saved = new Map((Array.isArray(savedScouts) ? savedScouts : []).map(function(item) { return [item.id, item]; }));
  return sourcePlaceholders().map(function(item) {
    return saved.has(item.id) ? Object.assign({}, item, saved.get(item.id)) : item;
  });
}

function summaryFor(scouts, signals, hotspots) {
  const completed = scouts.filter(function(item) { return item.status !== 'failed' && item.status !== 'pending'; }).length;
  const ready = hotspots.filter(function(item) { return ['吊爆了', '有点东西', '能做'].includes(item.gradeLabel); }).length;
  const average = 0;
  return {
    sourceCount: scouts.length,
    completedSourceCount: completed,
    failedSourceCount: scouts.filter(function(item) { return item.status === 'failed'; }).length,
    signalCount: signals.length,
    hotspotCount: hotspots.length,
    readyCount: ready,
    averageScore: average,
    boardStats: [{ board: 'game', sourceCount: scouts.length, completedSourceCount: completed, signalCount: signals.length, hotspotCount: hotspots.length, readyCount: ready, averageScore: average }]
  };
}

function sanitizeSnapshot(snapshot) {
  const signals = (snapshot.signals || []).filter(isRecentVerifiedSignal);
  const hotspots = applyEditorialGuardrails((snapshot.hotspots || []).filter(function(item) {
    return isRecentVerifiedSignal(item) || isPriorityRetentionActive(item, snapshot.generatedAt);
  }).map(function(item) {
    const normalized = Object.assign({}, item, { freshness: freshness(item.publishedAt) });
    if (hasReplacementCharacter(normalized.title) && normalized.rawTitle && !hasReplacementCharacter(normalized.rawTitle)) normalized.title = normalized.rawTitle;
    return sanitizeHotspotText(normalized);
  }));
  return Object.assign({}, snapshot, {
    signals,
    hotspots,
    summary: summaryFor(snapshot.scouts || [], signals, hotspots)
  });
}

function emptyFeedback() {
  return { version: 1, updatedAt: '', ratings: {}, history: [] };
}

function readFeedback(feedbackPath) {
  try {
    if (!fs.existsSync(feedbackPath)) return emptyFeedback();
    const value = JSON.parse(fs.readFileSync(feedbackPath, 'utf8'));
    const ratings = normalizeFeedbackRatings(value);
    return Object.assign(emptyFeedback(), value, {
      version: 2,
      ratings,
      history: Array.isArray(value && value.history) ? value.history : []
    });
  } catch (error) {
    return emptyFeedback();
  }
}

function normalizeFeedbackRatings(feedback) {
  const latest = {};
  const candidates = [];
  if (Array.isArray(feedback && feedback.history)) {
    feedback.history.forEach(function(record) { candidates.push({ record, fallbackKey: '' }); });
  }
  Object.entries(feedback && feedback.ratings && typeof feedback.ratings === 'object' ? feedback.ratings : {}).forEach(function(entry) {
    candidates.push({ record: entry[1], fallbackKey: entry[0] });
  });
  candidates.forEach(function(candidate) {
    const record = candidate.record;
    if (!record || typeof record !== 'object') return;
    const viewerKey = cleanText(record.userKey)
      || (cleanText(record.userName) ? 'name:' + cleanText(record.userName).toLowerCase() : 'legacy:unknown');
    const hotspotId = cleanText(record.hotspotId || candidate.fallbackKey);
    if (!hotspotId) return;
    const key = feedbackStorageKey(viewerKey, hotspotId);
    const normalized = Object.assign({}, record, { userKey: viewerKey, hotspotId });
    if (!latest[key] || dateValue(normalized.ratedAt) >= dateValue(latest[key].ratedAt)) latest[key] = normalized;
  });
  return latest;
}

function feedbackViewer(body) {
  const auth = body && body._auth || {};
  const id = cleanText(auth.id || auth.user_id || auth.userId || body && body.userId);
  const username = cleanText(auth.username || auth.account || '');
  const name = cleanText(auth.display_name || auth.real_name || username || body && body.userName);
  return {
    key: id ? 'id:' + id : username ? 'username:' + username.toLowerCase() : name ? 'name:' + name.toLowerCase() : '',
    name: name || username
  };
}

function feedbackStorageKey(viewerKey, hotspotId) {
  return String(viewerKey || '') + '::' + String(hotspotId || '');
}

function saveFeedback(feedbackPath, item, rating, viewer) {
  const feedback = readFeedback(feedbackPath);
  const now = new Date().toISOString();
  const record = {
    hotspotId: item.id,
    signalId: item.signalId || '',
    rating,
    userKey: viewer.key,
    userName: viewer.name || '',
    title: item.title,
    rawTitle: item.rawTitle || '',
    source: item.source || '',
    type: item.type || '',
    whyHot: item.whyHot || '',
    commentDirection: item.commentDirection || '',
    entryPoint: item.entryPoint || '',
    url: item.url || '',
    publishedAt: item.publishedAt || '',
    ratedAt: now
  };
  feedback.updatedAt = now;
  feedback.ratings[feedbackStorageKey(viewer.key, item.id)] = record;
  feedback.history.push(record);
  feedback.history = feedback.history.slice(-1000);
  fs.mkdirSync(path.dirname(feedbackPath), { recursive: true });
  const temporaryPath = feedbackPath + '.tmp';
  fs.writeFileSync(temporaryPath, JSON.stringify(feedback, null, 2), 'utf8');
  fs.renameSync(temporaryPath, feedbackPath);
  return feedback;
}

function buildFeedbackProfile(feedback) {
  const latest = Object.values(feedback && feedback.ratings || {});
  const counts = { '吊爆了': 0, '还行': 0, '不行': 0 };
  const sourceScores = {};
  latest.forEach(function(item) {
    if (counts[item.rating] != null) counts[item.rating] += 1;
    if (!item.source) return;
    if (!sourceScores[item.source]) sourceScores[item.source] = { source: item.source, score: 0, rated: 0 };
    sourceScores[item.source].rated += 1;
    sourceScores[item.source].score += item.rating === '吊爆了' ? 1 : item.rating === '不行' ? -1 : 0;
  });
  const sourceSignals = Object.values(sourceScores).sort(function(a, b) { return b.score - a.score; }).slice(0, 12);
  const examples = latest.sort(function(a, b) { return dateValue(b.ratedAt) - dateValue(a.ratedAt); }).slice(0, 40).map(function(item) {
    return { rating: item.rating, title: item.title, rawTitle: item.rawTitle, type: item.type, source: item.source, whyHot: item.whyHot, entryPoint: item.entryPoint };
  });
  return {
    total: latest.length,
    counts,
    examples,
    sourceSignals,
    updatedAt: feedback && feedback.updatedAt || '',
    mode: latest.length < 15 ? 'warmup' : 'learning',
    note: latest.length < 15 ? '反馈样本较少，当前只做温和加权，不会据此大批淘汰。' : 'AI 粗筛与细筛已读取近期人工反馈。'
  };
}

function feedbackPrompt(profile) {
  if (!profile || !profile.examples || !profile.examples.length) return '目前没有人工评分样本，保持偏宽筛选，等待编辑反馈。';
  return [
    '人工三档反馈用于学习选题特征，不要机械模仿标题，也不要按来源一刀切。',
    '“不行”是明确负样本：识别其中的普通新闻、圈外内容、缺少冲突或没有评论空间等模式，遇到相似模式应淘汰。',
    '“吊爆了”是明确正样本：学习其故事性、反差、人物关系和评论空间，不代表同一来源的其他内容自动入选。',
    '“还行”只代表可观察，不应据此升为最高两档。',
    JSON.stringify({ counts: profile.counts, sourceSignals: profile.sourceSignals, examples: profile.examples })
  ].join('\n');
}

function feedbackRecordFor(item, feedback, viewerKey, viewerName) {
  if (!viewerKey && !viewerName) return null;
  const ratings = feedback && feedback.ratings || {};
  const records = Object.values(ratings);
  const normalizedViewerName = cleanText(viewerName).toLowerCase();
  const mine = records.filter(function(record) {
    if (viewerKey && record.userKey === viewerKey) return true;
    return normalizedViewerName && cleanText(record.userName).toLowerCase() === normalizedViewerName;
  }).sort(function(a, b) { return dateValue(b.ratedAt) - dateValue(a.ratedAt); });
  return mine.find(function(record) {
    return record.hotspotId === item.id;
  }) || mine.find(function(record) {
    return item.signalId && record.signalId && item.signalId === record.signalId;
  }) || mine.find(function(record) {
    return item.url && record.url && item.url === record.url;
  });
}

function applyEditorialFeedback(items, feedback, viewerKey, viewerName) {
  return (items || []).map(function(item) {
    const record = feedbackRecordFor(item, feedback, viewerKey, viewerName);
    if (!record) return Object.assign({}, item, { userRating: '' });
    return Object.assign({}, item, {
      userRating: record.rating,
      humanAdjusted: true
    });
  });
}

function attachFeedback(snapshot, feedback, viewerKey, viewerName) {
  const hotspots = sortHotspots(applyEditorialFeedback(snapshot.hotspots || [], feedback, viewerKey, viewerName));
  const analysis = Object.assign({}, snapshot.analysis || {}, {
    selectedCount: hotspots.length,
    retainedCount: hotspots.filter(function(item) { return item.retainedFromPrevious; }).length
  });
  if (Array.isArray(analysis.stages)) {
    analysis.stages = analysis.stages.map(function(stage) {
      return stage.id === 'selected' ? Object.assign({}, stage, { count: hotspots.length }) : stage;
    });
  }
  return Object.assign({}, snapshot, {
    hotspots,
    summary: summaryFor(snapshot.scouts || [], snapshot.signals || [], hotspots),
    analysis,
    feedback: buildFeedbackProfile(feedback)
  });
}

function isRecentVerifiedSignal(item) {
  const time = dateValue(item && item.publishedAt);
  if (!time) return false;
  const age = Date.now() - time;
  return age >= -6 * 60 * 60 * 1000 && age <= THREE_DAYS_MS;
}

async function verifyPublishedDates(items) {
  return mapLimit(items, 6, async function(item) {
    if (dateValue(item.publishedAt)) return item;
    try {
      const html = await fetchText(item.url);
      const publishedAt = extractArticleDate(html, item.url);
      return Object.assign({}, item, { publishedAt });
    } catch (error) {
      return item;
    }
  });
}

function extractArticleDate(html, url) {
  const patterns = [
    /["']datePublished["']\s*:\s*["']([^"']+)["']/i,
    /<meta\b[^>]*(?:property|name)=["'](?:article:published_time|pubdate|publishdate|date)["'][^>]*content=["']([^"']+)["']/i,
    /<meta\b[^>]*content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:article:published_time|pubdate|publishdate|date)["']/i,
    /<time\b[^>]*datetime=["']([^"']+)["']/i,
    /(20\d{2}-\d{1,2}-\d{1,2}\s+\d{1,2}:\d{2}(?::\d{2})?)/,
    /(20\d{2}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日(?:\s*\d{1,2}:\d{2})?)/
  ];
  for (const pattern of patterns) {
    const match = String(html || '').match(pattern);
    const normalized = normalizeDate(match && match[1]);
    if (normalized) return normalized;
  }
  const urlDate = String(url || '').match(/(?:\/|^)(20\d{2})[\/-]?(\d{2})[\/-]?(\d{2})(?:\/|$)/);
  if (urlDate) return normalizeDate(urlDate[1] + '-' + urlDate[2] + '-' + urlDate[3]);
  return '';
}

function collectXiaoheihe(root, source) {
  const scriptPath = path.join(root, 'scripts', 'collect-xiaoheihe-hotspots.cjs');
  const cachePath = path.join(root, 'data', 'style-library', 'hotspots', 'xiaoheihe-feed.json');
  return new Promise(function(resolve, reject) {
    execFile(process.execPath, [scriptPath, '--output', cachePath], {
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024,
      timeout: 45000,
      windowsHide: true
    }, function(error, stdout, stderr) {
      let payload = null;
      if (!error) {
        try { payload = JSON.parse(stdout); } catch (parseError) { payload = null; }
      }
      if (!payload && fs.existsSync(cachePath)) {
        try { payload = JSON.parse(fs.readFileSync(cachePath, 'utf8')); } catch (parseError) { payload = null; }
      }
      if (!payload) return reject(new Error((stderr || error && error.message || '小黑盒采集失败').trim()));
      const items = (payload.items || []).map(function(item) {
        const signal = makeSignal(source, item.title, item.url, item.summary, item.publishedAt);
        signal.originalSource = cleanText(item.topic);
        signal.engagement = {
          comments: Math.max(0, Number(item.comments) || 0),
          likes: Math.max(0, Number(item.likes) || 0)
        };
        return signal;
      });
      resolve(items);
    });
  });
}

function fetchText(url) {
  const proxy = process.env.HOTSPOT_RADAR_PROXY || process.env.FHL_PROXY_URL || process.env.GPT_IMAGE2_PROXY || '';
  const args = [];
  if (proxy) args.push('-x', proxy);
  args.push('-L', '-sS', '--fail', '--max-time', '24', '--connect-timeout', '8', '--compressed', '-A', 'Mozilla/5.0 (compatible; UsagiHotspotRadar/1.0)', url);
  return new Promise(function(resolve, reject) {
    execFile('curl.exe', args, { encoding: 'utf8', maxBuffer: 12 * 1024 * 1024, windowsHide: true }, function(error, stdout, stderr) {
      if (error && process.platform === 'win32') {
        return fetchTextWithPowerShell(url).then(resolve, reject);
      }
      if (error) return reject(new Error((stderr || error.message || '请求失败').trim()));
      resolve(stdout || '');
    });
  });
}

function fetchTextWithPowerShell(url) {
  const safeUrl = String(url || '').replace(/'/g, "''");
  const command = [
    "$ProgressPreference='SilentlyContinue'",
    '[Console]::OutputEncoding=[Text.UTF8Encoding]::new()',
    "$response=Invoke-WebRequest -UseBasicParsing -Uri '" + safeUrl + "' -TimeoutSec 24 -Headers @{'User-Agent'='Mozilla/5.0 (compatible; UsagiHotspotRadar/1.0)'}",
    '$response.Content'
  ].join('; ');
  return new Promise(function(resolve, reject) {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { encoding: 'utf8', maxBuffer: 12 * 1024 * 1024, windowsHide: true }, function(error, stdout, stderr) {
      if (error) return reject(new Error((stderr || error.message || 'PowerShell 请求失败').trim()));
      resolve(stdout || '');
    });
  });
}

function parseRss(xml, source) {
  const blocks = xml.match(/<(?:item|entry)\b[\s\S]*?<\/(?:item|entry)>/gi) || [];
  return blocks.map(function(block) {
    const title = field(block, ['title']);
    let url = field(block, ['link', 'guid']);
    const href = block.match(/<link\b[^>]*href=["']([^"']+)["']/i);
    if (href) url = href[1];
    const summary = field(block, ['description', 'summary', 'content:encoded', 'content']);
    const publishedAt = field(block, ['pubDate', 'published', 'updated', 'dc:date']);
    if (!title || !url) return null;
    return makeSignal(source, title, url, summary, publishedAt);
  }).filter(Boolean);
}

function filterSourceItems(items, source) {
  if (source.id !== 'ithome-games') return items;
  const gameTerms = /游戏|电竞|玩家|主机|掌机|steam|xbox|playstation|ps5|switch|任天堂|育碧|暴雪|微软游戏|索尼互动娱乐|ea sports|英雄联盟|王者荣耀|无畏契约|cs2|gta|怪物猎人|米哈游|腾讯游戏|网易游戏/i;
  return items.filter(function(item) { return gameTerms.test(item.title); });
}

function parseMrs(html, source) {
  const blocks = html.match(/<article\s+class=["']waterfall-card["'][\s\S]*?<\/article>/gi) || [];
  return blocks.map(function(block) {
    const titleMatch = block.match(/<a\s+href=["']([^"']+)["']\s+class=["']card-title["'][^>]*>([\s\S]*?)<\/a>/i);
    if (!titleMatch) return null;
    const sourceMatch = block.match(/class=["']card-source["'][^>]*>([\s\S]*?)<\/span>/i);
    const summaryMatch = block.match(/class=["']card-summary["'][^>]*>([\s\S]*?)<\/p>/i);
    const dateMatch = block.match(/class=["']card-time["'][^>]*>([\s\S]*?)<\/span>/i);
    const scoreMatch = block.match(/class=["'][^"']*card-score[^"']*["'][^>]*>(\d+)/i);
    const item = makeSignal(source, titleMatch[2], new URL(titleMatch[1], source.url).href, summaryMatch ? summaryMatch[1] : '', dateMatch ? dateMatch[1] : '');
    item.originalSource = cleanText(sourceMatch ? sourceMatch[1] : '');
    item.score = scoreMatch ? Number(scoreMatch[1]) : undefined;
    return item;
  }).filter(Boolean);
}

function parseFamitsu(html, source) {
  const seen = new Set();
  const items = [];
  const pattern = /<a\b[^>]*aria-label=["']([^"']+)["'][^>]*href=["'](\/article\/(?:\d+\/)?\d+)["'][^>]*>/gi;
  let match;
  while ((match = pattern.exec(html)) && items.length < 20) {
    const url = new URL(match[2], source.url).href;
    if (seen.has(url)) continue;
    seen.add(url);
    items.push(makeSignal(source, match[1], url, '', ''));
  }
  return items;
}

function parseGamersky(html, source) {
  const seen = new Set();
  const items = [];
  const pattern = /<a\b[^>]*href=["'](https?:\/\/www\.gamersky\.com\/(?:news|hardware)\/\d+\/\d+\.shtml)["'][^>]*title=["']([^"']+)["'][^>]*>/gi;
  let match;
  while ((match = pattern.exec(html)) && items.length < 30) {
    if (seen.has(match[1])) continue;
    seen.add(match[1]);
    items.push(makeSignal(source, match[2], match[1], '', ''));
  }
  return items;
}

function parse5EPlay(html, source) {
  const seen = new Set();
  const items = [];
  const pattern = /<a\b[^>]*href=["'](https?:\/\/csgo\.5eplay\.com\/article\/[a-z0-9]+)["'][^>]*title=["']([^"']+)["'][^>]*>/gi;
  let match;
  while ((match = pattern.exec(html)) && items.length < 35) {
    if (seen.has(match[1])) continue;
    seen.add(match[1]);
    items.push(makeSignal(source, match[2], match[1], '', ''));
  }
  return items;
}

function parse17173(html, source) {
  const seen = new Set();
  const items = [];
  const pattern = /<a\b[^>]*href=["']((?:https?:)?\/\/news\.17173\.com\/content\/[^"']+\.shtml)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = pattern.exec(html)) && items.length < 35) {
    const title = cleanText(match[2]);
    const url = new URL(match[1], source.url).href;
    if (title.length < 8 || seen.has(url)) continue;
    seen.add(url);
    items.push(makeSignal(source, title, url, '', ''));
  }
  return items;
}

function parseDianjinghu(html, source) {
  const seen = new Set();
  const items = [];
  const pattern = /<a\b[^>]*href=["'](\/news\/\d+\.html)["'][^>]*>/gi;
  let match;
  while ((match = pattern.exec(html)) && items.length < 35) {
    const card = html.slice(pattern.lastIndex, pattern.lastIndex + 1200);
    const titleMatch = card.match(/<h4\b[^>]*class=["'][^"']*tit[^"']*["'][^>]*>([\s\S]*?)<\/h4>/i);
    const title = cleanText(titleMatch ? titleMatch[1] : '');
    const url = new URL(match[1], source.url).href;
    if (title.length < 8 || seen.has(url)) continue;
    seen.add(url);
    items.push(makeSignal(source, title, url, '', ''));
  }
  return items;
}

function parse3DM(html, source) {
  return parseAnchoredNews(html, source, function(url) {
    return /^https:\/\/www\.3dmgame\.com\/news\/20\d{4}\//i.test(url);
  });
}

function parseSinaEsports(html, source) {
  return parseAnchoredNews(html, source, function(url) {
    return /^https:\/\/dj\.sina\.com\.cn\/article\//i.test(url);
  });
}

function parseDota2CN(html, source) {
  return parseAnchoredNews(html, source, function(url) {
    return /^https:\/\/www\.dota2\.com\.cn\/article\/details\//i.test(url);
  });
}

function parseQQNews(html, source) {
  return parseAnchoredNews(html, source, function(url) {
    return /^https:\/\/pvp\.qq\.com\/web201706\/newsdetail\.shtml\?tid=\d+/i.test(url);
  });
}

function parseGenericNewsPage(html, source) {
  const host = new URL(source.url).hostname.replace(/^www\./i, '');
  return parseAnchoredNews(html, source, function(url) {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./i, '') === host && /\/news\//i.test(parsed.pathname);
  });
}

function parseAnchoredNews(html, source, acceptUrl) {
  const seen = new Set();
  const items = [];
  const pattern = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = pattern.exec(html)) && items.length < 80) {
    let url = '';
    try { url = new URL(match[1], source.url).href; } catch (error) { continue; }
    if (!acceptUrl(url) || seen.has(url)) continue;
    const title = cleanText(match[2]);
    if (title.length < 8) continue;
    seen.add(url);
    items.push(makeSignal(source, title, url, '', ''));
  }
  return items;
}

function sourceTier(source) {
  if (source.id === 'vlr' || /5eplay|official|ign-global|famitsu|nintendolife|nintendoeverything/i.test(source.id)) return '赛事/权威源';
  if (/mrs|17173|3dm|ali213|dianjinghu|gamersky|4gamers|dexerto|pcgamesn|siliconera|automaton/i.test(source.id)) return '社区情绪源';
  return '媒体核验源';
}

function field(block, names) {
  for (const name of names) {
    const escaped = name.replace(':', '\\:');
    const match = block.match(new RegExp('<' + escaped + '\\b[^>]*>([\\s\\S]*?)<\\/' + escaped + '>', 'i'));
    if (match) return cleanText(match[1]);
  }
  return '';
}

function cleanText(value) {
  return decodeEntities(String(value || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

function decodeEntities(value) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return value.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos|nbsp);/gi, function(all, token) {
    if (token[0] === '#') {
      const hex = token[1].toLowerCase() === 'x';
      const code = parseInt(token.slice(hex ? 2 : 1), hex ? 16 : 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : all;
    }
    return named[token.toLowerCase()] || all;
  });
}

function makeSignal(source, title, url, summary, publishedAt) {
  const cleanTitle = cleanText(title);
  const cleanUrl = cleanText(url);
  return {
    id: 'signal:' + source.id + ':' + hash(cleanUrl || cleanTitle),
    board: 'game',
    sourceId: source.id,
    source: source.name,
    originalSource: '',
    title: cleanTitle,
    summary: cleanText(summary).slice(0, 360),
    url: cleanUrl,
    category: source.scope,
    publishedAt: normalizeDate(publishedAt),
    collectedAt: new Date().toISOString()
  };
}

function toHotspot(signal, index) {
  const ageHours = signal.publishedAt ? Math.max(0, (Date.now() - dateValue(signal.publishedAt)) / 3600000) : 96;
  const score = signal.score || Math.max(55, Math.min(92, Math.round(88 - Math.min(ageHours, 120) / 4 - index / 25)));
  const ready = score >= 78;
  const sourceLabel = signal.originalSource ? signal.source + ' · ' + signal.originalSource : signal.source;
  return {
    id: 'hotspot:' + hash(signal.url || signal.title),
    board: 'game',
    monitorType: 'media',
    monitorLabel: signal.category,
    title: signal.title,
    category: signal.category,
    url: signal.url,
    publishedAt: signal.publishedAt,
    status: ready ? 'ready' : 'watch',
    priorityLabel: ready ? 'P1 可跟进' : 'P2 观察',
    score,
    freshness: freshness(signal.publishedAt),
    sources: 1,
    summary: signal.summary || ('来自 ' + sourceLabel + ' 的最新报道。'),
    evidence: [sourceLabel + '：' + signal.title],
    angles: ['核对原文与二次信源', '提炼玩家最关心的变化', '判断是否适合快讯或深度选题'],
    displayInfo: { facts: ['来源：' + sourceLabel, '方向：' + signal.category] },
    signalIds: [signal.id]
  };
}

function freshness(value) {
  const time = dateValue(value);
  if (!time) return '时间待确认';
  const hours = Math.max(0, Math.floor((Date.now() - time) / 3600000));
  if (hours < 1) return '1 小时内';
  if (hours < 24) return hours + ' 小时内';
  return Math.floor(hours / 24) + ' 天内';
}

function normalizeDate(value) {
  const text = cleanText(value);
  if (!text) return '';
  const now = new Date();
  let relative = text.match(/(\d+)\s*分钟(?:前|内)/);
  if (relative) return new Date(now.getTime() - Number(relative[1]) * 60000).toISOString();
  relative = text.match(/(\d+)\s*小时(?:前|内)/);
  if (relative) return new Date(now.getTime() - Number(relative[1]) * 3600000).toISOString();
  relative = text.match(/(\d+)\s*天(?:前|内)/);
  if (relative) return new Date(now.getTime() - Number(relative[1]) * 86400000).toISOString();
  if (/刚刚|片刻前/.test(text)) return now.toISOString();
  if (/昨天/.test(text)) {
    const clock = text.match(/(\d{1,2}):(\d{2})/);
    const date = new Date(now);
    date.setDate(date.getDate() - 1);
    if (clock) date.setHours(Number(clock[1]), Number(clock[2]), 0, 0);
    return date.toISOString();
  }
  const chinese = text.match(/(20\d{2})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日(?:\s*(\d{1,2}):(\d{2}))?/);
  if (chinese) return new Date(Number(chinese[1]), Number(chinese[2]) - 1, Number(chinese[3]), Number(chinese[4] || 12), Number(chinese[5] || 0)).toISOString();
  const short = text.match(/(?:^|\s)(\d{1,2})[\/-](\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (short && !/20\d{2}[\/-]/.test(text)) return new Date(now.getFullYear(), Number(short[1]) - 1, Number(short[2]), Number(short[3] || 12), Number(short[4] || 0)).toISOString();
  const time = Date.parse(text);
  return Number.isFinite(time) ? new Date(time).toISOString() : '';
}

function dateValue(value) {
  const time = Date.parse(value || '');
  return Number.isFinite(time) ? time : 0;
}

function uniqueByUrl(items) {
  const seen = new Set();
  return items.filter(function(item) {
    const key = (item.url || item.title).toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function hash(value) {
  return crypto.createHash('sha1').update(String(value || '')).digest('hex').slice(0, 12);
}

function shortError(error) {
  return String(error && error.message || error || '未知错误').replace(/\s+/g, ' ').slice(0, 180);
}

async function mapLimit(items, limit, worker) {
  const result = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const index = next++;
      result[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return result;
}

function dedupeSimilarSignals(items, titleGetter) {
  const getTitle = typeof titleGetter === 'function' ? titleGetter : function(item) { return item.title || ''; };
  const kept = [];
  items.forEach(function(item) {
    const title = getTitle(item);
    const duplicate = kept.some(function(existing) {
      return sameEvent(title, getTitle(existing), item.publishedAt, existing.publishedAt);
    });
    if (!duplicate) kept.push(item);
  });
  return kept;
}

function sameEvent(left, right, leftDate, rightDate) {
  const a = normalizeEventText(left);
  const b = normalizeEventText(right);
  if (!a || !b) return false;
  const at = dateValue(leftDate), bt = dateValue(rightDate);
  if (at && bt && Math.abs(at - bt) > 4 * 86400000) return false;
  if (a === b || (Math.min(a.length, b.length) >= 12 && (a.includes(b) || b.includes(a)))) return true;
  const aTokens = eventTokens(a), bTokens = eventTokens(b);
  const intersection = Array.from(aTokens).filter(function(token) { return bTokens.has(token); }).length;
  const union = new Set(Array.from(aTokens).concat(Array.from(bTokens))).size || 1;
  if (intersection / union >= 0.52) return true;
  const aEntities = eventEntities(a), bEntities = eventEntities(b);
  const sharedEntities = Array.from(aEntities).filter(function(token) { return bEntities.has(token); }).length;
  const sharedEventWord = /冠军|夺冠|问鼎|停更|道歉|取消|降价|处罚|罚款|战胜|击败|不敌|淘汰|签约|加盟/.test(a) && /冠军|夺冠|问鼎|停更|道歉|取消|降价|处罚|罚款|战胜|击败|不敌|淘汰|签约|加盟/.test(b);
  return sharedEntities >= 3 && sharedEventWord;
}

function normalizeEventText(value) {
  return cleanText(value).toLowerCase().replace(/《|》|“|”|「|」|【|】/g, '').replace(/[^a-z0-9\u3400-\u9fff]+/g, '');
}

function eventTokens(text) {
  const tokens = new Set(text.match(/[a-z0-9]{2,}/g) || []);
  const chinese = text.replace(/[a-z0-9]+/g, '');
  for (let index = 0; index < chinese.length - 1; index += 1) tokens.add(chinese.slice(index, index + 2));
  return tokens;
}

function eventEntities(text) {
  const entities = new Set(text.match(/[a-z]+\d*|\d+[a-z]+|\d{4}/g) || []);
  const known = ['广州', '恋与深空', '怪物猎人', '深空之眼', '英雄联盟', '无畏契约', '王者荣耀', '米哈游', '叠纸', '天禄', '小蜜蜂', '刘青松'];
  known.forEach(function(name) { if (text.includes(name.toLowerCase())) entities.add(name); });
  return entities;
}
