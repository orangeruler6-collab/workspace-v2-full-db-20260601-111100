import { runtimeFetch } from "./runtime-network";
import { clampText } from "./utils";

const TENCENT_DOC_URL_PATTERN = /https?:\/\/docs\.qq\.com\/(?:sheet|doc|slide|mind|smartsheet|smartcanvas)\/[^\s<>"']+/gi;
const DEFAULT_MCP_URL = "https://docs.qq.com/openapi/mcp";

export type TencentFetchedDocument = {
  url: string;
  title?: string;
  content?: string;
  error?: string;
};

export function uniqueTencentDocRefs(input: string) {
  const refs: string[] = [];
  for (const match of input.matchAll(TENCENT_DOC_URL_PATTERN)) {
    const url = trimUrl(match[0]);
    if (url) refs.push(url);
  }
  return [...new Map(refs.map((url) => [url.toLowerCase(), url])).values()];
}

export function hasTencentDocLink(input?: string) {
  return uniqueTencentDocRefs(input || "").length > 0;
}

export async function fetchTencentSupportDocuments(
  input: string,
  options: { signal?: AbortSignal } = {}
): Promise<TencentFetchedDocument[]> {
  const refs = uniqueTencentDocRefs(input).slice(0, 4);
  if (!refs.length) return [];
  const token = String(process.env.TENCENT_DOCS_TOKEN || process.env.TENCENT_DOCS_KEY || "").trim();
  if (!token) {
    return refs.map((url) => ({
      url,
      error: "未配置腾讯文档 Token。请在 .env 中填写 TENCENT_DOCS_TOKEN 后重启服务。"
    }));
  }
  return Promise.all(refs.map((url) => fetchTencentDocument(url, token, options.signal)));
}

async function fetchTencentDocument(
  url: string,
  token: string,
  signal?: AbortSignal
): Promise<TencentFetchedDocument> {
  try {
    const fileId = extractFileId(url);
    if (!fileId) throw new Error("腾讯文档链接中没有可用的 file_id");
    const client = new TencentDocsMcpClient(token, signal);
    await client.initialize();
    const result = await client.callTool("get_content", { file_id: fileId });
    const content = extractToolText(result).trim();
    if (!content) throw new Error("腾讯文档接口没有返回正文");
    return {
      url,
      title: extractTitle(content) || fileId,
      content: clampText(content, 12_000)
    };
  } catch (error) {
    if (signal?.aborted) throw error;
    return { url, error: summarizeTencentDocsError(error) };
  }
}

class TencentDocsMcpClient {
  private readonly endpoint = String(process.env.TENCENT_DOCS_MCP_URL || DEFAULT_MCP_URL).trim();
  private sessionId = "";
  private requestId = 0;

  constructor(
    private readonly token: string,
    private readonly signal?: AbortSignal
  ) {}

  async initialize() {
    await this.request("initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "usagi-style-writer", version: "1.0.0" }
    });
    await this.notify("notifications/initialized", {});
  }

  async callTool(name: string, args: Record<string, unknown>) {
    return this.request("tools/call", { name, arguments: args });
  }

  private async request(method: string, params: Record<string, unknown>) {
    const id = ++this.requestId;
    const response = await this.post({ jsonrpc: "2.0", id, method, params });
    if (response.error) {
      const message = typeof response.error === "object" && response.error
        ? String((response.error as Record<string, unknown>).message || JSON.stringify(response.error))
        : String(response.error);
      throw new Error(message);
    }
    return response.result;
  }

  private async notify(method: string, params: Record<string, unknown>) {
    await this.post({ jsonrpc: "2.0", method, params }, true);
  }

  private async post(payload: Record<string, unknown>, notification = false) {
    const headers: Record<string, string> = {
      Authorization: this.token,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream"
    };
    if (this.sessionId) headers["Mcp-Session-Id"] = this.sessionId;
    const response = await runtimeFetch(this.endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: this.signal
    });
    this.sessionId = response.headers.get("mcp-session-id") || this.sessionId;
    const text = await response.text();
    if (!response.ok) throw new Error(`腾讯文档接口 HTTP ${response.status}: ${text.slice(0, 300)}`);
    if (notification || !text.trim()) return {};
    return parseMcpResponse(text);
  }
}

function parseMcpResponse(text: string) {
  const trimmed = text.trim();
  if (trimmed.startsWith("{")) return JSON.parse(trimmed);
  const events = trimmed
    .split(/\r?\n\r?\n/)
    .flatMap((block) => block.split(/\r?\n/))
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim())
    .filter((line) => line && line !== "[DONE]");
  for (let index = events.length - 1; index >= 0; index -= 1) {
    try {
      return JSON.parse(events[index]);
    } catch {
      // Try the preceding event.
    }
  }
  throw new Error("腾讯文档接口返回了无法识别的数据");
}

function extractToolText(value: unknown): string {
  if (typeof value === "string") return normalizeMaybeJson(value);
  if (!value || typeof value !== "object") return "";
  if (Array.isArray(value)) return value.map(extractToolText).filter(Boolean).join("\n");
  const object = value as Record<string, unknown>;
  const content = extractToolText(object.content);
  if (content) return content;
  for (const key of ["text", "markdown", "data", "result"]) {
    const found = extractToolText(object[key]);
    if (found) return found;
  }
  return "";
}

function normalizeMaybeJson(value: string) {
  const text = value.trim();
  if (!/^[{[]/.test(text)) return text;
  try {
    return extractToolText(JSON.parse(text)) || text;
  } catch {
    return text;
  }
}

function extractFileId(url: string) {
  try {
    const parsed = new URL(url);
    return parsed.pathname.split("/").filter(Boolean).pop() || "";
  } catch {
    return "";
  }
}

function extractTitle(content: string) {
  const match = content.match(/(?:^|\n)(?:标题|title)\s*[:：]\s*([^\n]+)/i);
  return match?.[1]?.trim() || "";
}

function trimUrl(value: string) {
  return value.trim().replace(/[)\]}>，。！？、；;,.!?）】]+$/g, "");
}

function summarizeTencentDocsError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error || "");
  if (/400006|鉴权|unauthorized|401/i.test(message)) return "腾讯文档 Token 无效或已过期";
  if (/400007|VIP/i.test(message)) return "当前腾讯文档账号没有 MCP/VIP 权限";
  if (/403|permission|forbidden|无权|权限/i.test(message)) return "当前腾讯文档 Token 没有该文档的读取权限";
  if (/404|not found|不存在/i.test(message)) return "腾讯文档不存在，或链接中的 file_id 无效";
  if (/timeout|timed out/i.test(message)) return "腾讯文档读取超时";
  return message.replace(/\s+/g, " ").trim().slice(0, 500) || "腾讯文档读取失败";
}
