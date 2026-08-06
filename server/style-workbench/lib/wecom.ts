import { execFile } from "child_process";
import { existsSync } from "fs";
import path from "path";
import { promisify } from "util";
import { buildRuntimeProxyEnv } from "./runtime-network";
import { clampText } from "./utils";

const execFileAsync = promisify(execFile);
const HIDDEN_CHILD_PROCESS_OPTIONS = { windowsHide: true };
const WECOM_DOC_URL_PATTERN = /https?:\/\/doc\.weixin\.qq\.com\/[^\s<>"']+/gi;

export type WecomFetchedDocument = {
  url: string;
  title?: string;
  content?: string;
  error?: string;
};

type WecomRuntime = {
  command: string;
  env: NodeJS.ProcessEnv;
  configDir: string;
};

export function uniqueWecomDocRefs(input: string) {
  const refs: string[] = [];
  for (const match of input.matchAll(WECOM_DOC_URL_PATTERN)) {
    const url = trimUrl(match[0]);
    if (url) refs.push(url);
  }
  return [...new Map(refs.map((url) => [url.toLowerCase(), url])).values()];
}

export function hasWecomDocLink(input?: string) {
  return uniqueWecomDocRefs(input || "").length > 0;
}

export async function fetchWecomSupportDocuments(
  input: string,
  options: { signal?: AbortSignal } = {}
) {
  throwIfAborted(options.signal);
  const refs = uniqueWecomDocRefs(input).slice(0, 4);
  if (!refs.length) return [];
  const runtime = resolveWecomRuntime();
  return mapWithConcurrency(refs, 2, (url) => fetchWecomDocument(runtime, url, options));
}

export async function checkWecomRuntime() {
  const runtime = resolveWecomRuntime();
  return {
    configured: existsSync(runtime.command),
    available: existsSync(runtime.command),
    command: runtime.command,
    configDir: runtime.configDir,
    identityConfigured: existsSync(path.join(runtime.configDir, "bots", "default.enc"))
  };
}

function resolveWecomRuntime(): WecomRuntime {
  const root = path.resolve(__dirname, "..", "..", "..");
  const isWindows = process.platform === "win32";
  const nativeBinary = path.join(
    root,
    "node_modules",
    "@liangdi",
    isWindows ? "wecom-pro-win32-x64" : "wecom-pro",
    "bin",
    isWindows ? "wecom-pro.exe" : "wecom-pro"
  );
  const localBinary = path.join(root, "node_modules", ".bin", isWindows ? "wecom-pro.cmd" : "wecom-pro");
  const command =
    process.env.WECOM_PRO_BIN?.trim() ||
    process.env.WECOM_CLI_BIN?.trim() ||
    (existsSync(nativeBinary) ? nativeBinary : existsSync(localBinary) ? localBinary : isWindows ? "wecom-pro.cmd" : "wecom-pro");

  const appData = process.env.APPDATA || path.join(process.env.USERPROFILE || "", "AppData", "Roaming");
  const preferredConfigDir = path.join(appData, "account-style-library", "wecom");
  const fallbackConfigDir = path.join(appData, "workspace-v2", "wecom-profit");
  const configDir = process.env.WECOM_CLI_CONFIG_DIR?.trim() ||
    (existsSync(path.join(preferredConfigDir, "bots", "default.enc")) ? preferredConfigDir : fallbackConfigDir);
  const env = buildRuntimeProxyEnv({ ...process.env, WECOM_CLI_CONFIG_DIR: configDir });
  const accessId = process.env.WECOM_PROFIT_SHEET_ACCESS_ID || process.env.WECOM_ACCESS_ID || "";
  const accessSecret = process.env.WECOM_PROFIT_SHEET_ACCESS_SECRET || process.env.WECOM_ACCESS_SECRET || "";
  if (accessId) {
    env.WECOM_ACCESS_ID ||= accessId;
    env.WECOM_APP_ID ||= accessId;
  }
  if (accessSecret) {
    env.WECOM_ACCESS_SECRET ||= accessSecret;
    env.WECOM_APP_SECRET ||= accessSecret;
  }
  return { command, env, configDir };
}

async function fetchWecomDocument(
  runtime: WecomRuntime,
  url: string,
  options: { signal?: AbortSignal }
): Promise<WecomFetchedDocument> {
  const deadline = Date.now() + 120_000;
  try {
    let payload = await runWecomDocContent(runtime, url, "", options, deadline);
    let taskId = stringField(payload, "task_id");
    let attempt = 0;
    while (taskId && isPending(payload)) {
      throwIfAborted(options.signal);
      if (Date.now() >= deadline) throw new Error("企业微信文档读取任务超时");
      await wait(attempt < 2 ? 1000 : 2000, options.signal);
      payload = await runWecomDocContent(runtime, url, taskId, options, deadline);
      taskId = stringField(payload, "task_id") || taskId;
      attempt += 1;
    }

    const error = extractWecomError(payload);
    if (error) throw new Error(error);
    const content = extractWecomContent(payload).trim();
    if (!content) throw new Error("企业微信文档读取为空，请确认访问码和文档权限");
    return {
      url,
      title: extractWecomTitle(payload),
      content: clampText(content, 8000)
    };
  } catch (error) {
    if (isAbortError(error, options.signal)) throw error;
    return {
      url,
      error: summarizeWecomError(error)
    };
  }
}

async function runWecomDocContent(
  runtime: WecomRuntime,
  url: string,
  taskId: string,
  options: { signal?: AbortSignal },
  deadline: number
) {
  throwIfAborted(options.signal);
  const input = { url, type: 2, ...(taskId ? { task_id: taskId } : {}) };
  const timeout = Math.max(1000, Math.min(60_000, deadline - Date.now()));
  const { stdout } = await execFileAsync(runtime.command, ["doc", "get_doc_content", JSON.stringify(input)], {
    ...HIDDEN_CHILD_PROCESS_OPTIONS,
    encoding: "utf8",
    maxBuffer: 1024 * 1024 * 30,
    timeout,
    signal: options.signal,
    env: runtime.env
  });
  return parseWecomOutput(stdout);
}

function parseWecomOutput(output: string): unknown {
  const text = String(output || "").trim();
  if (!text) return {};
  const outer = parseJsonish(text);
  if (outer && typeof outer === "object" && !Array.isArray(outer)) {
    const content = (outer as Record<string, unknown>).content;
    if (Array.isArray(content)) {
      for (const item of content) {
        const candidate = item && typeof item === "object" ? String((item as Record<string, unknown>).text || "").trim() : "";
        if (candidate) return parseJsonish(candidate) || candidate;
      }
    }
  }
  return outer;
}

function parseJsonish(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    const start = [value.indexOf("{"), value.indexOf("[")].filter((index) => index >= 0).sort((a, b) => a - b)[0];
    if (start === undefined) return value;
    try {
      return JSON.parse(value.slice(start));
    } catch {
      return value;
    }
  }
}

function extractWecomContent(value: unknown): string {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return "";
  const object = value as Record<string, unknown>;
  for (const key of ["content", "text", "markdown"]) {
    const candidate = object[key];
    if (typeof candidate === "string" && candidate.trim()) return candidate;
  }
  for (const key of ["data", "document", "result"]) {
    const candidate = extractWecomContent(object[key]);
    if (candidate) return candidate;
  }
  return "";
}

function extractWecomTitle(value: unknown) {
  if (!value || typeof value !== "object") return "";
  const object = value as Record<string, unknown>;
  const direct = object.title || object.name || object.doc_name;
  if (typeof direct === "string") return direct.trim();
  return extractWecomTitle(object.data) || extractWecomTitle(object.document) || "";
}

function extractWecomError(value: unknown) {
  if (!value || typeof value !== "object") return "";
  const object = value as Record<string, unknown>;
  const errcode = Number(object.errcode || object.code || 0);
  if (Number.isFinite(errcode) && errcode !== 0) {
    return String(object.errmsg || object.message || object.error || `企业微信接口返回错误：${errcode}`);
  }
  if (object.error && typeof object.error === "string") return object.error;
  return "";
}

function stringField(value: unknown, key: string) {
  if (!value || typeof value !== "object") return "";
  return String((value as Record<string, unknown>)[key] || "").trim();
}

function isPending(value: unknown) {
  return Boolean(value && typeof value === "object" && (value as Record<string, unknown>).task_done === false);
}

function trimUrl(value: string) {
  return value.trim().replace(/[)\]}>，。！？、；;,.!?）】]+$/g, "");
}

function summarizeWecomError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error || "");
  if (/timeout|timed out|超时/i.test(message)) return "企业微信文档读取超时";
  if (/permission|forbidden|unauthorized|无权限|权限|访问码/i.test(message)) return "当前企微身份没有文档权限，或访问码已失效";
  if (/ENOENT|not found/i.test(message)) return "没有找到 wecom-pro，请检查企微 CLI 安装";
  return message.replace(/\s+/g, " ").trim().slice(0, 500) || "企业微信文档读取失败";
}

function throwIfAborted(signal?: AbortSignal) {
  if (!signal?.aborted) return;
  const error = new Error("任务已停止");
  error.name = "AbortError";
  throw error;
}

function isAbortError(error: unknown, signal?: AbortSignal) {
  return Boolean(signal?.aborted || error instanceof Error && /AbortError|aborted|任务已停止/i.test(`${error.name} ${error.message}`));
}

function wait(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(Object.assign(new Error("任务已停止"), { name: "AbortError" }));
      return;
    }
    const timer = setTimeout(done, ms);
    const abort = () => {
      clearTimeout(timer);
      cleanup();
      reject(Object.assign(new Error("任务已停止"), { name: "AbortError" }));
    };
    function cleanup() {
      signal?.removeEventListener("abort", abort);
    }
    function done() {
      cleanup();
      resolve();
    }
    signal?.addEventListener("abort", abort, { once: true });
  });
}

async function mapWithConcurrency<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>) {
  const results = new Array<R>(items.length);
  let cursor = 0;
  async function run() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}
