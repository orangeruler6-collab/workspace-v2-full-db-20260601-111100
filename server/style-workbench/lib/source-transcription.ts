import { extractRewriteSourceMaterial, RewriteSourceExtraction, SourceMaterial } from "./source-extraction";
import { isSupportedVideoSourceLink, transcribeLinkSource, LinkTranscriptionResult } from "./transcription";
import { getVideoComparableKey } from "./platform-links";

type ResolveRewriteSourceMaterialOptions = {
  linkMode?: "all" | "video-only";
  signal?: AbortSignal;
};

export async function resolveRewriteSourceMaterial(
  input: string,
  options: ResolveRewriteSourceMaterialOptions = {}
): Promise<RewriteSourceExtraction> {
  const extracted = extractRewriteSourceMaterial(input);
  if (!extracted.materials.some((material) => material.urls.length)) return extracted;

  const videosByKey = new Map<string, string>();
  for (const url of extracted.materials.flatMap((material) => material.urls)) {
    if (!isSupportedVideoSourceLink(url)) continue;
    const key = getVideoComparableKey(url) || url.toLowerCase();
    if (!videosByKey.has(key)) videosByKey.set(key, url);
  }
  const videoUrls = [...videosByKey.values()];
  const outcomes = new Map<string, { result?: LinkTranscriptionResult; error?: string }>();
  await mapWithConcurrency(videoUrls, 2, async (url) => {
    throwIfAborted(options.signal);
    const titleHint = extracted.materials.find((material) => material.urls.includes(url))?.text;
    try {
      const result = await transcribeLinkSource({ url, titleHint, signal: options.signal });
      if (result.source === "metadata" || !result.text.trim()) {
        throw new Error(result.fallbackReason || "只解析到视频标题，没有取得可用视频文稿。");
      }
      outcomes.set(getVideoComparableKey(url) || url.toLowerCase(), { result });
    } catch (error) {
      if (isAbortError(error, options.signal)) throw error;
      outcomes.set(getVideoComparableKey(url) || url.toLowerCase(), { error: error instanceof Error ? error.message : "链接转写失败" });
    }
  });

  const materials = extracted.materials.map((material) => {
    const transcriptBlocks: string[] = [];
    const errors: string[] = [];
    for (const url of material.urls) {
      const outcome = outcomes.get(getVideoComparableKey(url) || url.toLowerCase());
      if (outcome?.result) transcriptBlocks.push(formatLinkTranscript(outcome.result));
      if (outcome?.error) errors.push(`${url}：${outcome.error}`);
    }
    return {
      ...material,
      transcribedText: transcriptBlocks.join("\n\n").trim(),
      transcriptionError: errors.join("\n")
    } satisfies SourceMaterial;
  });

  const linkMaterials = materials.filter((material) => material.urls.some((url) => isSupportedVideoSourceLink(url)));
  const attemptedLinkMaterials = linkMaterials.filter((material) => material.transcribedText?.trim() || material.transcriptionError?.trim());
  const successfulLinkMaterials = linkMaterials.filter((material) => material.transcribedText?.trim());
  if (attemptedLinkMaterials.length && !successfulLinkMaterials.length) {
    const detail = attemptedLinkMaterials
      .map((material) => material.transcriptionError)
      .filter(Boolean)
      .join("\n");
    throw new Error(`链接视频文稿转写失败${detail ? `：${detail}` : ""}`);
  }

  return {
    ...extracted,
    materials,
    normalizedText: buildResolvedSourceText(materials, input),
    textMaterialCount: materials.filter((material) => (material.transcribedText || material.text).trim()).length
  };
}

function throwIfAborted(signal?: AbortSignal) {
  if (!signal?.aborted) return;
  const error = new Error("任务已停止");
  error.name = "AbortError";
  throw error;
}

function isAbortError(error: unknown, signal?: AbortSignal) {
  if (signal?.aborted) return true;
  return error instanceof Error && (error.name === "AbortError" || /任务已停止|aborted/i.test(error.message));
}

function buildResolvedSourceText(materials: SourceMaterial[], fallback: string) {
  const trimmedFallback = fallback.trim();
  if (!materials.length) return trimmedFallback;

  return materials
    .map((material) => {
      const lines = [`素材 ${material.index}：`];
      if (material.transcribedText) {
        lines.push(material.transcribedText);
      } else {
        if (material.text) lines.push(material.text);
        if (material.urls.length) {
          if (material.transcriptionError) {
            lines.push("链接转写失败，未取得可用视频文稿。");
            lines.push(material.transcriptionError);
          } else if (!material.text) {
            lines.push(`原始链接：${material.urls.join(" ")}`);
          }
        }
      }
      if (material.urls.length) lines.push(`来源链接：${material.urls.join(" ")}`);
      return lines.join("\n");
    })
    .join("\n\n---\n\n");
}

function formatLinkTranscript(result: LinkTranscriptionResult) {
  const lines = [];
  if (result.title) lines.push(`标题：${result.title}`);
  lines.push(`视频文稿：\n${result.text}`);
  if (result.fallbackReason) lines.push(`转写说明：${result.fallbackReason}`);
  return lines.join("\n");
}

async function mapWithConcurrency<T>(items: T[], limit: number, worker: (item: T) => Promise<void>) {
  let cursor = 0;
  async function run() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      await worker(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
}
