import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  AppConfig,
  CanvasProject,
  ProviderCard,
  ReusableWorkflowTemplate,
  SavedAsset,
  UsageSummary,
} from "@/types/canvas";

// 数据目录放在应用目录外层 G:\ai\libTV\libtv-data，彻底避开 Next.js dev 文件监听触发自动刷新
const DATA_DIR = path.resolve(process.cwd(), "..", "libtv-data");
const LEGACY_DATA_DIR = path.join(process.cwd(), ".libtv-data");
const MEDIA_DIR = path.join(DATA_DIR, "media");
const CONFIG_FILE = path.join(DATA_DIR, "config.json");
const PROJECTS_FILE = path.join(DATA_DIR, "projects.json");
const ASSETS_FILE = path.join(DATA_DIR, "assets.json");
const WORKFLOWS_FILE = path.join(DATA_DIR, "workflows.json");
const USAGE_FILE = path.join(DATA_DIR, "usage.json");

let migratedLegacy = false;
function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(MEDIA_DIR)) fs.mkdirSync(MEDIA_DIR, { recursive: true });
  // 首次自动将旧 .libtv-data 数据无损迁移至外层目录
  if (!migratedLegacy) {
    migratedLegacy = true;
    try {
      if (fs.existsSync(LEGACY_DATA_DIR)) {
        for (const name of ["config.json", "projects.json", "assets.json", "workflows.json", "usage.json"]) {
          const src = path.join(LEGACY_DATA_DIR, name);
          const dst = path.join(DATA_DIR, name);
          if (fs.existsSync(src) && !fs.existsSync(dst)) {
            fs.copyFileSync(src, dst);
          }
        }
        const oldMedia = path.join(LEGACY_DATA_DIR, "media");
        if (fs.existsSync(oldMedia)) {
          for (const f of fs.readdirSync(oldMedia)) {
            const src = path.join(oldMedia, f);
            const dst = path.join(MEDIA_DIR, f);
            if (!fs.existsSync(dst) && fs.statSync(src).isFile()) {
              fs.copyFileSync(src, dst);
            }
          }
        }
      }
    } catch {
      // 忽略迁移异常
    }
  }
}

export function getMediaDir() {
  ensureDirs();
  return MEDIA_DIR;
}

export function getDataDir() {
  ensureDirs();
  return DATA_DIR;
}

export function getDefaultConfig(): AppConfig {
  return {
    providers: [
      {
        id: "openai-compat",
        name: "OpenAI 兼容 / 中转站",
        protocol: "openai",
        baseUrl: "https://api.openai.com/v1",
        apiKey: "",
        enabled: true,
        chatModels: ["gpt-4o", "gpt-4o-mini", "deepseek-chat", "claude-sonnet-4-20250514"],
        imageModels: ["gpt-image-1", "dall-e-3", "flux-pro-1.1", "seedream-3.0"],
        videoModels: ["sora-2", "kling-v2-1", "wan-2.1", "seedance-1-pro"],
        audioModels: ["tts-1", "tts-1-hd"],
        videoEndpointPath: "/videos",
      },
      {
        id: "muse2api-local",
        name: "本地 Muse2API / 逆向池",
        protocol: "openai",
        baseUrl: "http://127.0.0.1:18610/v1",
        apiKey: "",
        enabled: false,
        chatModels: ["gpt-4o", "claude-sonnet-4"],
        imageModels: ["gpt-image-1"],
        videoModels: ["muse-video"],
        audioModels: [],
        videoEndpointPath: "/videos",
      },
      {
        id: "edge-tts-local",
        name: "本地 Edge-TTS（免费中文配音）",
        protocol: "openai",
        baseUrl: "http://127.0.0.1:19720/v1",
        apiKey: "",
        enabled: true,
        chatModels: [],
        imageModels: [],
        videoModels: [],
        audioModels: [
          "zh-CN-YunjianNeural",
          "zh-CN-XiaoxiaoNeural",
          "zh-CN-YunxiNeural",
          "zh-CN-XiaoyiNeural",
        ],
        voiceMap: {
          磁性电影旁白: "zh-CN-YunjianNeural",
          温柔少女音: "zh-CN-XiaoxiaoNeural",
          紧张悬疑男声: "zh-CN-YunxiNeural",
          古风戏腔: "zh-CN-XiaoyiNeural",
        },
      },
      {
        id: "gemini-official",
        name: "Google Gemini API",
        protocol: "gemini",
        baseUrl: "https://generativelanguage.googleapis.com/v1beta",
        apiKey: "",
        enabled: false,
        chatModels: ["gemini-2.5-flash", "gemini-2.5-pro"],
        imageModels: ["imagen-3.0-generate-002"],
        videoModels: ["veo-2.0-generate-001"],
        audioModels: [],
      },
      {
        id: "anthropic-official",
        name: "Anthropic Claude",
        protocol: "anthropic",
        baseUrl: "https://api.anthropic.com/v1",
        apiKey: "",
        enabled: false,
        chatModels: ["claude-sonnet-4-20250514", "claude-3-5-haiku-20241022"],
        imageModels: [],
        videoModels: [],
        audioModels: [],
      },
    ],
    defaults: {
      chatProviderId: "openai-compat",
      chatModel: "gpt-4o-mini",
      imageProviderId: "openai-compat",
      imageModel: "gpt-image-1",
      videoProviderId: "openai-compat",
      videoModel: "sora-2",
      audioProviderId: "edge-tts-local",
      audioModel: "zh-CN-YunjianNeural",
    },
    comfyuiUrl: "http://127.0.0.1:8188",
    ffmpegPath: "",
    maxConcurrency: 2,
    enableCache: true,
    autoRetry: true,
    budgetLimitCredits: 0,
  };
}

function readJson<T>(file: string, fallback: T): T {
  ensureDirs();
  try {
    if (!fs.existsSync(file)) return fallback;
    const raw = fs.readFileSync(file, "utf-8");
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(file: string, value: unknown) {
  ensureDirs();
  const payload = JSON.stringify(value, null, 2);
  const tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}.tmp`;
  try {
    fs.writeFileSync(tmp, payload, "utf-8");
    fs.renameSync(tmp, file);
  } catch {
    try {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    } catch {
      // ignore
    }
    fs.writeFileSync(file, payload, "utf-8");
  }
}

export function loadConfigRaw(): AppConfig {
  const def = getDefaultConfig();
  const stored = readJson<Partial<AppConfig>>(CONFIG_FILE, {});
  return {
    ...def,
    ...stored,
    defaults: { ...def.defaults, ...(stored.defaults || {}) },
    providers:
      Array.isArray(stored.providers) && stored.providers.length > 0
        ? stored.providers
        : def.providers,
  };
}

function maskKey(key?: string): string {
  if (!key || key.trim().length === 0) return "";
  const k = key.trim();
  if (k.length <= 8) return "****";
  return `${k.slice(0, 4)}****${k.slice(-4)}`;
}

export function loadConfigForClient(): AppConfig {
  const cfg = loadConfigRaw();
  return {
    ...cfg,
    providers: cfg.providers.map((p) => ({
      ...p,
      hasApiKey: Boolean(p.apiKey && p.apiKey.trim().length > 0),
      apiKeyMask: maskKey(p.apiKey),
      apiKey: "", // 永不向前端明文回传已保存的 API Key
    })),
  };
}

export function saveConfigFromClient(incoming: Partial<AppConfig>): AppConfig {
  const existing = loadConfigRaw();
  const existingMap = new Map(existing.providers.map((p) => [p.id, p]));

  const nextProviders: ProviderCard[] = Array.isArray(incoming.providers)
    ? incoming.providers.map((p) => {
        const old = existingMap.get(p.id);
        // 如果前端未填写新 key（为空或含掩码），则保留已有 key；若显式传 "__CLEAR__" 则清空
        let resolvedKey = old?.apiKey || "";
        if (p.apiKey === "__CLEAR__") {
          resolvedKey = "";
        } else if (p.apiKey && p.apiKey.trim() && !p.apiKey.includes("****")) {
          resolvedKey = p.apiKey.trim();
        }
        return {
          ...p,
          apiKey: resolvedKey,
          hasApiKey: undefined,
          apiKeyMask: undefined,
        };
      })
    : existing.providers;

  const merged: AppConfig = {
    ...existing,
    ...incoming,
    defaults: { ...existing.defaults, ...(incoming.defaults || {}) },
    providers: nextProviders,
  };

  writeJson(CONFIG_FILE, merged);
  return loadConfigForClient();
}

// 项目 CRUD（按最近修改时间降序，按 ID 去重）
export function listProjectsServer(): CanvasProject[] {
  const raw = readJson<CanvasProject[]>(PROJECTS_FILE, []);
  const seen = new Set<string>();
  const deduped: CanvasProject[] = [];
  for (const p of raw) {
    if (!p?.id || seen.has(p.id)) continue;
    seen.add(p.id);
    deduped.push(p);
  }
  return deduped.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export function saveProjectServer(
  project: CanvasProject,
  baseUpdatedAt?: number
): { projects: CanvasProject[]; conflict: boolean; projectUpdatedAt: number } {
  const list = listProjectsServer();
  const existing = list.find((p) => p.id === project.id);
  // 陈旧写保护：客户端提交时带上「它以为的版本号」，服务端已有更新版本就拒绝，
  // 避免另一个开着的旧标签页把刚改好的工程盖回去。
  if (
    existing &&
    typeof baseUpdatedAt === "number" &&
    baseUpdatedAt > 0 &&
    (existing.updatedAt || 0) > baseUpdatedAt + 500
  ) {
    return { projects: [...list], conflict: true, projectUpdatedAt: existing.updatedAt || 0 };
  }
  const now = Date.now();
  // 兜底保护：任何客户端提交都不允许「把已生成/已上传的媒体悄悄丢掉」。
  // 只要服务端这一版有图/视频/音频，而提交里对应节点空了，就保留服务端的媒体字段。
  const mergedNodes = existing ? preserveExistingMedia(project, existing) : project.nodes;
  const updated = { ...project, nodes: mergedNodes, updatedAt: now };
  const next = [updated, ...list.filter((p) => p.id !== project.id)].slice(0, 50);
  writeJson(PROJECTS_FILE, next);
  return { projects: next, conflict: false, projectUpdatedAt: now };
}

/** 把服务端已有的生成结果补回提交里「被清空」的节点（用户主动清空时设 data.mediaCleared=true 可跳过） */
function preserveExistingMedia(incoming: CanvasProject, existing: CanvasProject) {
  const prevById = new Map(existing.nodes.map((n) => [n.id, n]));
  return incoming.nodes.map((n) => {
    const prev = prevById.get(n.id);
    const data = n.data as (typeof n.data & { mediaCleared?: boolean }) | undefined;
    if (!prev || data?.mediaCleared === true) return n;
    const keep: Record<string, unknown> = {};
    const prevImages = Array.isArray(prev.data?.generatedImages) ? prev.data.generatedImages : [];
    const incImages = Array.isArray(n.data?.generatedImages) ? n.data.generatedImages : [];
    if (prevImages.length > 0 && incImages.length < prevImages.length) {
      keep.generatedImages = prevImages;
      keep.activeImageIndex = prev.data?.activeImageIndex ?? 0;
      if (Array.isArray(prev.data?.history) && prev.data.history.length > 0) {
        keep.history = prev.data.history;
      }
    }
    (["generatedVideoUrl", "generatedPoster", "generatedAudioUrl", "uploadedUrl"] as const).forEach(
      (key) => {
        const prevValue = prev.data?.[key];
        if (prevValue && !n.data?.[key]) keep[key] = prevValue;
      }
    );
    if (Object.keys(keep).length === 0) return n;
    return { ...n, data: { ...n.data, ...keep } };
  });
}

export function deleteProjectServer(projectId: string): CanvasProject[] {
  const next = listProjectsServer().filter((p) => p.id !== projectId);
  writeJson(PROJECTS_FILE, next);
  return next;
}

// 清理历史重复的默认未改动模板项目（保留当前项目、含生成/上传产物的项目，以及每类同名模板最新 1 份）
export function dedupeProjectsServer(keepId?: string): { projects: CanvasProject[]; removed: number } {
  const list = listProjectsServer();
  const seenTemplateKey = new Set<string>();
  const kept: CanvasProject[] = [];

  for (const p of list) {
    if (keepId && p.id === keepId) {
      kept.push(p);
      continue;
    }
    const hasMedia = (p.nodes || []).some(
      (n) =>
        Boolean(n.data?.generatedVideoUrl) ||
        Boolean(n.data?.generatedAudioUrl) ||
        Boolean(n.data?.uploadedUrl) ||
        (Array.isArray(n.data?.generatedImages) && n.data.generatedImages.length > 0)
    );
    if (hasMedia) {
      kept.push(p);
      continue;
    }
    const normName = (p.name || "").trim();
    const key = `${normName}::${(p.nodes || []).length}::${(p.edges || []).length}`;
    if (seenTemplateKey.has(key)) {
      continue;
    }
    seenTemplateKey.add(key);
    kept.push(p);
  }

  writeJson(PROJECTS_FILE, kept);
  return { projects: kept, removed: Math.max(0, list.length - kept.length) };
}

// 资产库 CRUD
export function listAssetsServer(): SavedAsset[] {
  return readJson<SavedAsset[]>(ASSETS_FILE, []);
}

export function saveAssetServer(asset: SavedAsset): SavedAsset[] {
  const list = listAssetsServer();
  const next = [asset, ...list.filter((a) => a.id !== asset.id)].slice(0, 200);
  writeJson(ASSETS_FILE, next);
  return next;
}

export function deleteAssetServer(assetId: string): SavedAsset[] {
  const next = listAssetsServer().filter((a) => a.id !== assetId);
  writeJson(ASSETS_FILE, next);
  return next;
}

// 可复用工作流模板 CRUD（借鉴 BeefTV reusable-workflow）
export function listWorkflowsServer(): ReusableWorkflowTemplate[] {
  return readJson<ReusableWorkflowTemplate[]>(WORKFLOWS_FILE, []);
}

export function saveWorkflowServer(wf: ReusableWorkflowTemplate): ReusableWorkflowTemplate[] {
  const list = listWorkflowsServer();
  const next = [wf, ...list.filter((w) => w.id !== wf.id)].slice(0, 60);
  writeJson(WORKFLOWS_FILE, next);
  return next;
}

export function deleteWorkflowServer(wfId: string): ReusableWorkflowTemplate[] {
  const next = listWorkflowsServer().filter((w) => w.id !== wfId);
  writeJson(WORKFLOWS_FILE, next);
  return next;
}

// 用量记账
const DEFAULT_USAGE: UsageSummary = {
  totalCalls: 0,
  imageCalls: 0,
  videoCalls: 0,
  chatCalls: 0,
  audioCalls: 0,
  cacheHits: 0,
  estimatedCredits: 0,
};

export function loadUsageServer(): UsageSummary {
  return { ...DEFAULT_USAGE, ...readJson<Partial<UsageSummary>>(USAGE_FILE, {}) };
}

export function recordUsageServer(patch: {
  type: "image" | "video" | "chat" | "audio" | "cache";
  credits?: number;
}): UsageSummary {
  const cur = loadUsageServer();
  if (patch.type === "cache") {
    cur.cacheHits += 1;
  } else {
    cur.totalCalls += 1;
    if (patch.type === "image") cur.imageCalls += 1;
    if (patch.type === "video") cur.videoCalls += 1;
    if (patch.type === "chat") cur.chatCalls += 1;
    if (patch.type === "audio") cur.audioCalls += 1;
    cur.estimatedCredits += patch.credits || 0;
  }
  writeJson(USAGE_FILE, cur);
  return cur;
}

// 嗅探文件头 Magic Bytes，修正扩展名与 MIME（借鉴 my-ai-workbench D-45）
export function sniffExtAndMime(buf: Buffer, fallbackExt = "bin"): { ext: string; mime: string } {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: "png", mime: "image/png" };
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ext: "webp", mime: "image/webp" };
  }
  if (buf.length >= 12 && buf.subarray(4, 8).toString("ascii") === "ftyp") {
    return { ext: "mp4", mime: "video/mp4" };
  }
  if (buf.length >= 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { ext: "webm", mime: "video/webm" };
  }
  if (
    buf.length >= 3 &&
    (buf.subarray(0, 3).toString("ascii") === "ID3" || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0))
  ) {
    return { ext: "mp3", mime: "audio/mpeg" };
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WAVE"
  ) {
    return { ext: "wav", mime: "audio/wav" };
  }
  const mimeMap: Record<string, string> = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    mp4: "video/mp4",
    webm: "video/webm",
    mp3: "audio/mpeg",
    wav: "audio/wav",
    json: "application/json",
  };
  return { ext: fallbackExt, mime: mimeMap[fallbackExt] || "application/octet-stream" };
}

// 内容哈希去重落盘，返回可访问的本地 API URL
export function saveMediaBuffer(buf: Buffer, fallbackExt = "png"): {
  filename: string;
  filePath: string;
  url: string;
  hash: string;
  mime: string;
} {
  ensureDirs();
  const hash = crypto.createHash("sha256").update(buf).digest("hex").slice(0, 24);
  const { ext, mime } = sniffExtAndMime(buf, fallbackExt);
  const filename = `${hash}.${ext}`;
  const filePath = path.join(MEDIA_DIR, filename);
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, buf);
  }
  return {
    filename,
    filePath,
    url: `/api/media/file/${filename}`,
    hash,
    mime,
  };
}

export function saveDataUrlToMedia(dataUrl: string, fallbackExt = "png") {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    throw new Error("无效的 Data URL 格式");
  }
  const buf = Buffer.from(match[2], "base64");
  return saveMediaBuffer(buf, fallbackExt);
}

export async function downloadRemoteMediaToLocal(
  remoteUrl: string,
  fallbackExt = "png",
  headers?: Record<string, string>
) {
  // 部分中转渠道（如 BeefTV 的 /videos/{id}/content）必须带鉴权头才允许下载，否则一律 401/404
  const res = await fetch(remoteUrl, { headers, signal: AbortSignal.timeout(120_000) });
  if (!res.ok) {
    throw new Error(`下载远端媒体失败 (${res.status})`);
  }
  const arr = await res.arrayBuffer();
  return saveMediaBuffer(Buffer.from(arr), fallbackExt);
}

// 根据本地 API URL 解析回磁盘路径（供 FFmpeg 等本地工具安全读取）
export function resolveLocalMediaPath(mediaUrl: string): string | null {
  const prefix = "/api/media/file/";
  if (!mediaUrl.startsWith(prefix)) return null;
  const base = path.basename(mediaUrl.slice(prefix.length));
  if (!base || base.includes("..") || base.includes("/") || base.includes("\\")) return null;
  const full = path.join(getMediaDir(), base);
  return fs.existsSync(full) ? full : null;
}
