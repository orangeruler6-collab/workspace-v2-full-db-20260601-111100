import { randomUUID } from "node:crypto";
import { parseOpenCliCommandOutput, releaseOpenCliTaskSession } from "../../lib/openCliTaskSession.cjs";
import { ensureDouyinAccountSearchProfile, withWorkbenchBrowserScope } from "./opencli";
import { asArray, buildOpenCliBrowserArgs, parseJsonish, runOpenCli, withOpenCliProfile } from "./opencli-runtime";
import { DOUYIN_RELATED_VIDEO_EXTRACT_JS } from "./opencli-douyin-scripts";
import type { PublishCopyReference, PublishCopyResult } from "./publish-copy-types";

type SearchOptions = { signal?: AbortSignal };
type Cli = typeof runOpenCli;

export function publicSearchTopic(value: unknown) {
  if (typeof value !== "string") throw new Error("请提供一个可公开搜索的主题。");
  const topic = value.trim();
  if (!topic || topic.length > 58 || /[\r\n]|https?:\/\/|[\w.%-]+@\S+|1[3-9]\d{9}|密码|密钥|机密|保密|未公开|身份证|内部资料|客户预算/i.test(topic)) {
    throw new Error("请用简短可公开的关键词搜索，去掉链接、隐私和内部资料。");
  }
  return topic;
}

// Read the public video cards only. Do not infer views or use a number in the title as a metric.
const readCards = `(() => {
  const rows = (${DOUYIN_RELATED_VIDEO_EXTRACT_JS.trim().replace(/;$/, "")});
  const authorFor = id => {
    const root = document.getElementById("waterfall_item_" + id) ||
      Array.from(document.querySelectorAll("a[href*='/video/']")).find(a => a.href.split("?")[0].endsWith("/video/" + id))?.closest("li");
    if (!root) return "";
    const author = root.querySelector("a[href*='/user/']")?.innerText ||
      (root.innerText || "").split("\\n").map(s => s.trim()).find(s => s.startsWith("@")) || "";
    return author.replace(/^@/, "").split("\\n")[0].trim().slice(0, 60);
  };
  const body = document.body?.innerText || "";
  return {
    challenge: !rows.length && /安全验证|请完成验证|请登录后|登录后查看|拖动滑块|验证后继续|登录后搜索/.test(body),
    empty: !rows.length && /暂无搜索结果|没有找到相关|未找到相关|暂无相关视频|暂时没有搜索结果|没有搜索到相关/.test(body),
    ready: document.readyState === 'complete' && location.pathname.startsWith("/search/"),
    rows: rows.map(row => ({ id:row.id, title:row.title, author:authorFor(row.id) }))
  };
})()`;

export function sampleCards(rows: unknown[], query: string): PublishCopyReference[] {
  const references: PublishCopyReference[] = [];
  const seen = new Set<string>();
  for (const item of rows) {
    const row = item as Record<string, unknown> | null;
    if (!row || typeof row.id !== "string" || !/^\d{10,24}$/.test(row.id) || seen.has(row.id)) continue;
    const title = typeof row.title === "string" ? row.title.replace(/\s+/g, " ").trim().slice(0, 420) : "";
    if (!title || /^(?:相关搜索|生成回答|展开回答|搜索结果|关注|广告|点击播放|视频|作品|精选|更多|查看更多|查看全部|视频合集|搜索|综合|来自抖音|展开|直播中|图文|问一问|合集|大家都在搜|猜你想搜|换一换|重新加载|播放视频)$/.test(title)) continue;
    seen.add(row.id);
    references.push({
      id: `douyin:${row.id}`, platform: "douyin", query, title, caption: title,
      author: typeof row.author === "string" ? row.author.trim().slice(0, 60) : "",
      url: `https://www.douyin.com/video/${row.id}`, score: 0
    });
    if (references.length >= 12) break;
  }
  return references;
}

export async function searchInTask(query: string, options: SearchOptions, execute: Cli = runOpenCli) {
  const session = `assistant-samples-${randomUUID()}`;
  const url = `https://www.douyin.com/search/${encodeURIComponent(query)}?type=general`;
  const { signal } = options;
  const pages: string[] = [];
  signal?.throwIfAborted();
  try {
    const receipt = parseJsonish(await execute(buildOpenCliBrowserArgs(session, "tab", ["new", url], { window: "background" }), {
      timeout: 30_000, signal
    })) as { page?: unknown };
    if (typeof receipt?.page !== "string" || !receipt.page.trim()) throw new Error("搜索窗口未就绪，请稍后重试。");
    const tab = receipt.page.trim();
    pages.push(tab);
    for (let attempt = 0; attempt < 5; attempt++) {
      signal?.throwIfAborted();
      await execute(buildOpenCliBrowserArgs(session, "wait", ["time", "2"], { tab }), { timeout: 12_000, signal });
      const data = parseJsonish(await execute(buildOpenCliBrowserArgs(session, "eval", [readCards], { tab }), {
        timeout: 15_000, signal
      })) as { challenge?: boolean; rows?: unknown; empty?: boolean; ready?: boolean };
      const hits = sampleCards(asArray(data?.rows), query);
      if (hits.length) return hits;
      if (data?.challenge) throw new Error("抖音需要重新登录或安全验证。");
      if (data?.ready && data?.empty) return [];
    }
    throw new Error("抖音搜索页加载较慢，尚未读到作品。可以重试或粘贴视频链接。");
  } finally {
    // Cleanup is deliberately independent of the request's cancellation signal.
    const cleanup = await releaseOpenCliTaskSession(async (args: string[]) => {
      const output = await execute(["browser", session, ...args], { timeout: 15_000 });
      return parseOpenCliCommandOutput(args, output, parseJsonish);
    }, pages);
    if (!cleanup.ok) console.warn("[assistant-samples] task cleanup incomplete", { session, warnings: cleanup.warnings.length });
  }
}

export async function researchDouyin(value: unknown, options: SearchOptions = {}): Promise<PublishCopyResult> {
  const topic = publicSearchTopic(value);
  const references = await withWorkbenchBrowserScope(async () => {
    const profile = await ensureDouyinAccountSearchProfile(options.signal);
    return withOpenCliProfile(profile, () => searchInTask(topic, options));
  }, options);
  options.signal?.throwIfAborted();
  return {
    generatedAt: new Date().toISOString(), platform: "douyin", sourceSummary: topic,
    queryPlan: { topic, queries: [topic], querySource: "local" },
    research: { usedQueries: [topic], failedQueries: [], referenceCount: references.length, references },
    frameworks: [], candidates: [], usedModel: "", fallback: false
  };
}
