import { execFileSync } from "child_process";
import { fetch as undiciFetch, ProxyAgent } from "undici";

let cachedWindowsProxy: string | undefined;
let cachedProxyAgent: ProxyAgent | undefined;
let cachedProxyAgentUrl = "";

export function normalizeProxyUrl(value?: string) {
  let raw = String(value || "").trim();
  if (!raw) return "";
  if (raw.includes("=")) {
    for (const part of raw.split(";")) {
      const [name, ...rest] = part.split("=");
      const candidate = rest.join("=").trim();
      if (/^(?:http|https)$/i.test(name.trim()) && candidate) {
        raw = candidate;
        break;
      }
    }
  }
  return /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
}

export function windowsSystemProxyUrl() {
  if (process.platform !== "win32") return "";
  if (cachedWindowsProxy !== undefined) return cachedWindowsProxy;
  cachedWindowsProxy = "";
  try {
    const key = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings";
    const enabled = execFileSync("reg", ["query", key, "/v", "ProxyEnable"], { encoding: "utf8", windowsHide: true });
    if (!/ProxyEnable\s+REG_DWORD\s+0x1/i.test(enabled)) return cachedWindowsProxy;
    const output = execFileSync("reg", ["query", key, "/v", "ProxyServer"], { encoding: "utf8", windowsHide: true });
    cachedWindowsProxy = normalizeProxyUrl(output.match(/ProxyServer\s+REG_SZ\s+(.+)$/im)?.[1]);
  } catch {
    cachedWindowsProxy = "";
  }
  return cachedWindowsProxy;
}

export function runtimeProxyUrl(env: NodeJS.ProcessEnv = process.env) {
  return normalizeProxyUrl(
    env.USAGI_PROXY_URL ||
      env.HTTPS_PROXY ||
      env.HTTP_PROXY ||
      env.ALL_PROXY ||
      env.https_proxy ||
      env.http_proxy ||
      env.all_proxy ||
      windowsSystemProxyUrl()
  );
}

export function buildRuntimeProxyEnv(base: NodeJS.ProcessEnv = process.env) {
  const env = { ...base };
  const proxyUrl = runtimeProxyUrl(env);
  if (proxyUrl) {
    env.HTTP_PROXY ||= proxyUrl;
    env.HTTPS_PROXY ||= proxyUrl;
    env.ALL_PROXY ||= proxyUrl;
    env.http_proxy ||= proxyUrl;
    env.https_proxy ||= proxyUrl;
    env.all_proxy ||= proxyUrl;
  }
  env.NO_PROXY ||= env.no_proxy || "127.0.0.1,localhost,::1";
  env.no_proxy ||= env.NO_PROXY;
  return env;
}

function shouldBypassProxy(targetUrl: string, env: NodeJS.ProcessEnv = process.env) {
  let host = "";
  try {
    host = new URL(targetUrl).hostname.toLowerCase();
  } catch {
    return false;
  }
  return String(env.NO_PROXY || env.no_proxy || "127.0.0.1,localhost,::1")
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean)
    .some((pattern) => {
      if (pattern === "*") return true;
      if (pattern.startsWith(".")) return host.endsWith(pattern);
      return host === pattern || host.endsWith(`.${pattern}`);
    });
}

function proxyDispatcher(targetUrl: string) {
  if (shouldBypassProxy(targetUrl)) return undefined;
  const proxyUrl = runtimeProxyUrl();
  if (!proxyUrl) return undefined;
  if (!cachedProxyAgent || cachedProxyAgentUrl !== proxyUrl) {
    cachedProxyAgent = new ProxyAgent(proxyUrl);
    cachedProxyAgentUrl = proxyUrl;
  }
  return cachedProxyAgent;
}

export function runtimeFetch(url: string, init: Record<string, unknown> = {}) {
  return undiciFetch(url, {
    ...init,
    dispatcher: proxyDispatcher(url)
  } as never);
}
