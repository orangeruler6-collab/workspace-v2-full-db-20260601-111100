import { execFile } from "child_process";
import { randomUUID } from "crypto";
import { existsSync, promises as fs } from "fs";
import os from "os";
import path from "path";
import { promisify } from "util";
import { buildRuntimeProxyEnv } from "./runtime-network";
import type { Platform } from "./types";

const execFileAsync = promisify(execFile);

export type PlatformScriptTranscription = {
  text: string;
  title?: string;
  author?: string;
  source?: string;
  error?: string;
};

export async function transcribeWithPlatformScript(input: {
  platform: Extract<Platform, "douyin" | "bilibili">;
  url: string;
  signal?: AbortSignal;
}) {
  const root = path.resolve(__dirname, "..", "..", "..");
  const script = path.join(root, "server", input.platform === "bilibili" ? "transcribe_bilibili.py" : "transcribe_douyin.py");
  if (!existsSync(script)) throw new Error(`${input.platform === "bilibili" ? "B站" : "抖音"}转写脚本不存在`);

  const inputPath = path.join(os.tmpdir(), `usagi-link-${input.platform}-${randomUUID()}.json`);
  await fs.writeFile(inputPath, JSON.stringify({ action: "transcribe", params: { url: input.url } }), "utf8");
  try {
    const candidates = pythonCandidates(root);
    let lastError: unknown;
    for (const python of candidates) {
      try {
        const { stdout, stderr } = await execFileAsync(python, [script, inputPath], {
          encoding: "utf8",
          windowsHide: true,
          maxBuffer: 1024 * 1024 * 20,
          timeout: input.platform === "bilibili" ? 420_000 : 300_000,
          signal: input.signal,
          env: buildPythonEnv(root)
        });
        const payload = parseJsonish(stdout);
        if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
          throw new Error(stderr.trim() || "转写脚本没有返回有效结果");
        }
        const object = payload as Record<string, unknown>;
        return {
          text: String(object.text || "").trim(),
          title: String(object.title || "").trim() || undefined,
          author: String(object.author || "").trim() || undefined,
          source: String(object.source || "").trim() || undefined,
          error: String(object.error || "").trim() || undefined
        } satisfies PlatformScriptTranscription;
      } catch (error) {
        lastError = error;
        if (!isMissingCommand(error)) throw error;
      }
    }
    throw lastError || new Error("没有找到可用的 Python 运行时");
  } finally {
    await fs.rm(inputPath, { force: true }).catch(() => undefined);
  }
}

function pythonCandidates(root: string) {
  const isWindows = process.platform === "win32";
  const candidates = [
    process.env.PYTHON,
    process.env.PYTHON_BIN,
    process.env.PYTHON_EXECUTABLE,
    path.join(root, ".venv", isWindows ? "Scripts\\python.exe" : "bin/python"),
    isWindows ? "python" : "python3",
    "python"
  ];
  return [...new Set(candidates.filter((candidate): candidate is string => Boolean(candidate)))];
}

function buildPythonEnv(root: string) {
  const env = buildRuntimeProxyEnv({ ...process.env, PYTHONIOENCODING: "utf-8" });
  env.DOUYIN_DOWNLOADER_ROOT ||= path.join(root, "tools", "douyin-downloader");
  env.BILIBILI_CLI_ROOT ||= path.join(root, "tools", "bilibili-cli");
  const bilibiliPython = path.join(root, "tools", "bilibili-cli", ".venv", process.platform === "win32" ? "Scripts\\python.exe" : "bin/python");
  const bilibiliBin = path.join(root, "tools", "bilibili-cli", ".venv", process.platform === "win32" ? "Scripts\\bili.exe" : "bin/bili");
  if (existsSync(bilibiliPython)) env.BILIBILI_CLI_PYTHON ||= bilibiliPython;
  if (existsSync(bilibiliBin)) env.BILIBILI_CLI_BIN ||= bilibiliBin;
  return env;
}

function parseJsonish(value: string) {
  const text = String(value || "").trim();
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf("{");
    if (start < 0) return null;
    try {
      return JSON.parse(text.slice(start));
    } catch {
      return null;
    }
  }
}

function isMissingCommand(error: unknown) {
  return error instanceof Error && /ENOENT|not found/i.test(error.message);
}
