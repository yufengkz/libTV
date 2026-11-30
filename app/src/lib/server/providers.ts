import { AppConfig, ProviderCard } from "@/types/canvas";
import {
  downloadRemoteMediaToLocal,
  loadConfigRaw,
  recordUsageServer,
  resolveLocalMediaPath,
  saveDataUrlToMedia,
  saveMediaBuffer,
} from "./storage";
import fs from "node:fs";

function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

export function resolveProvider(
  capability: "chat" | "image" | "video" | "audio",
  overrideProviderId?: string,
  overrideModel?: string
): { config: AppConfig; provider: ProviderCard | null; model: string } {
  const config = loadConfigRaw();
  const defaultProviderId =
    capability === "chat"
      ? config.defaults.chatProviderId
      : capability === "image"
      ? config.defaults.imageProviderId
      : capability === "video"
      ? config.defaults.videoProviderId
      : config.defaults.audioProviderId;

  const defaultModel =
    capability === "chat"
      ? config.defaults.chatModel
      : capability === "image"
      ? config.defaults.imageModel
      : capability === "video"
      ? config.defaults.videoModel
      : config.defaults.audioModel;

  const targetId = overrideProviderId || defaultProviderId;
  let provider =
    config.providers.find((p) => p.id === targetId && p.enabled && p.apiKey?.trim()) ||
    config.providers.find((p) => p.enabled && p.apiKey?.trim()) ||
    null;

  // 若本地代理（如 muse2api）不需要 key 或启用了自定义本机地址，也允许匹配
  if (!provider && targetId) {
    const candidate = config.providers.find((p) => p.id === targetId && p.enabled);
    if (candidate && /^https?:\/\/(127\.0\.0\.1|localhost)/i.test(candidate.baseUrl)) {
      provider = candidate;
    }
  }

  const slotModels = provider
    ? capability === "chat"
      ? provider.chatModels
      : capability === "image"
      ? provider.imageModels
      : capability === "video"
      ? provider.videoModels
      : provider.audioModels
    : [];

  // 如果旧画布节点残留了历史演示假模型名（不在当前渠道列表里），自动回落到全局默认/渠道首个真实模型
  const validOverride =
    overrideModel && (slotModels.length === 0 || slotModels.includes(overrideModel))
      ? overrideModel
      : undefined;
  const model = validOverride || defaultModel || slotModels[0] || "";
  return { config, provider, model };
}

// 将比例折算为 OpenAI 兼容尺寸
export function aspectToSize(aspectRatio?: string): string {
  switch (aspectRatio) {
    case "9:16":
      return "1024x1536";
    case "16:9":
    case "2.35:1":
      return "1536x1024";
    case "3:4":
      return "1024x1365";
    default:
      return "1024x1024";
  }
}

// 将本地 /api/media/file/xxx 或 data URL 转为 Buffer 与 MIME
async function resolveImageToBuffer(urlOrData: string): Promise<{ buffer: Buffer; mime: string }> {
  if (urlOrData.startsWith("data:")) {
    const m = urlOrData.match(/^data:([^;]+);base64,(.+)$/);
    if (!m) throw new Error("参考图 Data URL 无效");
    return { buffer: Buffer.from(m[2], "base64"), mime: m[1] };
  }
  const localPath = resolveLocalMediaPath(urlOrData);
  if (localPath) {
    const buffer = fs.readFileSync(localPath);
    const ext = localPath.split(".").pop()?.toLowerCase();
    const mime =
      ext === "jpg" || ext === "jpeg"
        ? "image/jpeg"
        : ext === "webp"
        ? "image/webp"
        : "image/png";
    return { buffer, mime };
  }
  if (/^https?:\/\//i.test(urlOrData)) {
    const res = await fetch(urlOrData, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`拉取参考图失败 (${res.status})`);
    const mime = res.headers.get("content-type") || "image/png";
    return { buffer: Buffer.from(await res.arrayBuffer()), mime };
  }
  throw new Error("不支持的参考图路径");
}

// 1. 对话 LLM（支持 OpenAI / Gemini / Anthropic 三协议分流）
export async function callChatCompletion(params: {
  messages: { role: "system" | "user" | "assistant"; content: string }[];
  providerId?: string;
  model?: string;
  temperature?: number;
  jsonMode?: boolean;
}): Promise<{ text: string; providerName: string; model: string }> {
  const { provider, model } = resolveProvider("chat", params.providerId, params.model);
  if (!provider) {
    throw new Error("NO_PROVIDER_CONFIGURED");
  }

  const base = normalizeBaseUrl(provider.baseUrl);
  const key = provider.apiKey?.trim() || "";

  if (provider.protocol === "anthropic") {
    const sys = params.messages
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n\n");
    const nonSys = params.messages
      .filter((m) => m.role !== "system")
      .map((m) => ({ role: m.role, content: m.content }));

    const res = await fetch(`${base}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: model || "claude-sonnet-4-20250514",
        max_tokens: 4096,
        temperature: params.temperature ?? 0.7,
        system: sys || undefined,
        messages: nonSys,
      }),
      signal: AbortSignal.timeout(90_000),
    });
    if (!res.ok) {
      throw new Error(`Anthropic 调用失败 (${res.status}): ${(await res.text()).slice(0, 260)}`);
    }
    const data = await res.json();
    const text = (data.content || [])
      .map((c: { text?: string }) => c.text || "")
      .join("\n")
      .trim();
    recordUsageServer({ type: "chat", credits: 1 });
    return { text, providerName: provider.name, model };
  }

  if (provider.protocol === "gemini") {
    const sys = params.messages
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n\n");
    const contents = params.messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));
    const targetModel = model || "gemini-2.5-flash";
    const url = `${base}/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(key)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: sys ? { parts: [{ text: sys }] } : undefined,
        contents,
        generationConfig: {
          temperature: params.temperature ?? 0.7,
          responseMimeType: params.jsonMode ? "application/json" : undefined,
        },
      }),
      signal: AbortSignal.timeout(90_000),
    });
    if (!res.ok) {
      throw new Error(`Gemini 调用失败 (${res.status}): ${(await res.text()).slice(0, 260)}`);
    }
    const data = await res.json();
    const text = data.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || "").join("") || "";
    recordUsageServer({ type: "chat", credits: 1 });
    return { text: text.trim(), providerName: provider.name, model: targetModel };
  }

  // 默认 OpenAI 兼容协议
  console.log(`[libTV -> Chat] POST ${base}/chat/completions model=${model || "gpt-4o-mini"}`);
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(key ? { Authorization: `Bearer ${key}` } : {}),
    },
    body: JSON.stringify({
      model: model || "gpt-4o-mini",
      messages: params.messages,
      temperature: params.temperature ?? 0.7,
      ...(params.jsonMode ? { response_format: { type: "json_object" } } : {}),
    }),
    signal: AbortSignal.timeout(240_000),
  });
  if (!res.ok) {
    throw new Error(`LLM 调用失败 (${res.status}): ${(await res.text()).slice(0, 260)}`);
  }
  const data = await res.json();
  const text = data.choices?.[0]?.message?.content || "";
  recordUsageServer({ type: "chat", credits: 1 });
  return { text: String(text).trim(), providerName: provider.name, model };
}

// 2. 图像生成（文生图 / 图生图参考编辑）
export async function callImageGeneration(params: {
  prompt: string;
  negativePrompt?: string;
  providerId?: string;
  model?: string;
  aspectRatio?: string;
  count?: number;
  referenceImages?: string[];
}): Promise<{ images: string[]; providerName: string; model: string }> {
  const { provider, model } = resolveProvider("image", params.providerId, params.model);
  if (!provider) {
    throw new Error("NO_PROVIDER_CONFIGURED");
  }

  const base = normalizeBaseUrl(provider.baseUrl);
  const key = provider.apiKey?.trim() || "";
  const count = Math.min(4, Math.max(1, params.count || 1));
  const fullPrompt = params.negativePrompt
    ? `${params.prompt}\nAvoid: ${params.negativePrompt}`
    : params.prompt;

  if (provider.protocol === "gemini") {
    const targetModel = model || "imagen-3.0-generate-002";
    const url = `${base}/models/${encodeURIComponent(targetModel)}:predict?key=${encodeURIComponent(key)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        instances: [{ prompt: fullPrompt }],
        parameters: {
          sampleCount: count,
          aspectRatio: params.aspectRatio === "2.35:1" ? "16:9" : params.aspectRatio || "16:9",
        },
      }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) {
      throw new Error(`Gemini 生图失败 (${res.status}): ${(await res.text()).slice(0, 260)}`);
    }
    const data = await res.json();
    const images: string[] = [];
    for (const pred of data.predictions || []) {
      if (pred.bytesBase64Encoded) {
        const saved = saveMediaBuffer(Buffer.from(pred.bytesBase64Encoded, "base64"), "png");
        images.push(saved.url);
      }
    }
    if (images.length === 0) throw new Error("Gemini 未返回图像数据");
    recordUsageServer({ type: "image", credits: images.length * 4 });
    return { images, providerName: provider.name, model: targetModel };
  }

  // OpenAI 兼容协议：有参考图时优先走 /images/edits；仅当上游明确不支持 (404/405/501) 时才回退 /images/generations
  const size = aspectToSize(params.aspectRatio);
  let data: { data?: Array<{ url?: string; b64_json?: string }> } | null = null;
  const refCount = params.referenceImages?.length || 0;

  if (refCount > 0 && params.referenceImages) {
    const form = new FormData();
    form.append("model", model || "gpt-image-1");
    form.append("prompt", fullPrompt);
    form.append("n", String(count));
    form.append("size", size);
    for (let i = 0; i < Math.min(4, refCount); i++) {
      const { buffer, mime } = await resolveImageToBuffer(params.referenceImages[i]);
      const ext = mime.includes("jpeg") ? "jpg" : mime.includes("webp") ? "webp" : "png";
      form.append("image", new Blob([new Uint8Array(buffer)], { type: mime }), `ref_${i}.${ext}`);
    }
    console.log(`[libTV -> ImageEdit] POST ${base}/images/edits model=${model} refs=${refCount}`);
    const editRes = await fetch(`${base}/images/edits`, {
      method: "POST",
      headers: key ? { Authorization: `Bearer ${key}` } : undefined,
      body: form,
      signal: AbortSignal.timeout(300_000),
    });
    if (editRes.ok) {
      data = await editRes.json();
    } else if (![404, 405, 501].includes(editRes.status)) {
      throw new Error(`图生图失败 (${editRes.status}): ${(await editRes.text()).slice(0, 260)}`);
    }
  }

  if (!data) {
    console.log(`[libTV -> ImageGen] POST ${base}/images/generations model=${model}`);
    const res = await fetch(`${base}/images/generations`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
      },
      body: JSON.stringify({
        model: model || "gpt-image-1",
        prompt: fullPrompt,
        n: count,
        size,
      }),
      signal: AbortSignal.timeout(300_000),
    });
    if (!res.ok) {
      throw new Error(`生图失败 (${res.status}): ${(await res.text()).slice(0, 260)}`);
    }
    data = await res.json();
  }

  const images: string[] = [];
  for (const item of data?.data || []) {
    if (item.b64_json) {
      const saved = saveMediaBuffer(Buffer.from(item.b64_json, "base64"), "png");
      images.push(saved.url);
    } else if (item.url) {
      try {
        const saved = await downloadRemoteMediaToLocal(item.url, "png");
        images.push(saved.url);
      } catch {
        images.push(item.url);
      }
    }
  }
  if (images.length === 0) throw new Error("上游未返回有效图片");
  recordUsageServer({ type: "image", credits: images.length * 4 });
  return { images, providerName: provider.name, model };
}

// 3. 视频生成（异步创建与轮询，兼容 OpenAI Videos / muse2api / 主流中转站）
export async function createVideoTask(params: {
  prompt: string;
  providerId?: string;
  model?: string;
  duration?: number;
  aspectRatio?: string;
  firstFrameUrl?: string;
  tailFrameUrl?: string;
}): Promise<{
  taskId?: string;
  status: "queued" | "running" | "succeeded";
  videoUrl?: string;
  providerId: string;
  providerName: string;
  model: string;
}> {
  const { provider, model } = resolveProvider("video", params.providerId, params.model);
  if (!provider) {
    throw new Error("NO_PROVIDER_CONFIGURED");
  }

  const base = normalizeBaseUrl(provider.baseUrl);
  const key = provider.apiKey?.trim() || "";
  const endpointPath = provider.videoEndpointPath?.trim() || "/videos";
  const url = `${base}${endpointPath.startsWith("/") ? endpointPath : `/${endpointPath}`}`;

  // 将本地首尾帧转为 base64 data URL 供上游接收
  const toPayloadImage = async (img?: string) => {
    if (!img) return undefined;
    if (img.startsWith("http://") || img.startsWith("https://") || img.startsWith("data:")) {
      return img;
    }
    const { buffer, mime } = await resolveImageToBuffer(img);
    return `data:${mime};base64,${buffer.toString("base64")}`;
  };

  const firstFrame = await toPayloadImage(params.firstFrameUrl);
  const tailFrame = await toPayloadImage(params.tailFrameUrl);

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(key ? { Authorization: `Bearer ${key}` } : {}),
    },
    body: JSON.stringify({
      model: model || "sora-2",
      prompt: params.prompt,
      seconds: params.duration || 5,
      duration: params.duration || 5,
      aspect_ratio: params.aspectRatio === "2.35:1" ? "16:9" : params.aspectRatio || "16:9",
      generate_audio: true,
      with_audio: true,
      ...(firstFrame ? { image: firstFrame, first_frame_image: firstFrame } : {}),
      ...(tailFrame ? { last_frame_image: tailFrame, tail_image: tailFrame } : {}),
    }),
    signal: AbortSignal.timeout(120_000),
  });

  if (!res.ok) {
    throw new Error(`视频任务创建失败 (${res.status}): ${(await res.text()).slice(0, 260)}`);
  }

  const data = await res.json();
  const directUrl =
    data.video_url ||
    data.url ||
    data.output?.video_url ||
    data.data?.[0]?.url;

  if (directUrl) {
    let localUrl = directUrl;
    try {
      localUrl = (await downloadRemoteMediaToLocal(directUrl, "mp4")).url;
    } catch {
      // 保留远端地址
    }
    recordUsageServer({ type: "video", credits: (params.duration || 5) * 10 });
    return {
      status: "succeeded",
      videoUrl: localUrl,
      providerId: provider.id,
      providerName: provider.name,
      model,
    };
  }

  const taskId = data.id || data.task_id || data.data?.id;
  if (!taskId) {
    throw new Error("上游未返回视频任务 ID 或视频地址");
  }

  return {
    taskId: String(taskId),
    status: "running",
    providerId: provider.id,
    providerName: provider.name,
    model,
  };
}

export async function pollVideoTask(params: {
  taskId: string;
  providerId?: string;
}): Promise<{
  status: "running" | "succeeded" | "failed";
  progress: number;
  videoUrl?: string;
  error?: string;
}> {
  const { provider } = resolveProvider("video", params.providerId);
  if (!provider) throw new Error("NO_PROVIDER_CONFIGURED");

  const base = normalizeBaseUrl(provider.baseUrl);
  const key = provider.apiKey?.trim() || "";
  const endpointPath = provider.videoEndpointPath?.trim() || "/videos";
  const url = `${base}${endpointPath.startsWith("/") ? endpointPath : `/${endpointPath}`}/${encodeURIComponent(params.taskId)}`;

  const res = await fetch(url, {
    headers: key ? { Authorization: `Bearer ${key}` } : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    throw new Error(`查询视频任务失败 (${res.status})`);
  }
  const data = await res.json();
  const rawStatus = String(data.status || data.state || "").toLowerCase();

  if (["succeeded", "completed", "done", "success"].includes(rawStatus)) {
    const remoteUrl =
      data.video_url ||
      data.url ||
      data.output?.video_url ||
      data.outputs?.[0]?.url ||
      data.data?.url;
    if (!remoteUrl) {
      return { status: "failed", progress: 100, error: "任务完成但未返回视频 URL" };
    }
    let localUrl = remoteUrl;
    try {
      localUrl = (await downloadRemoteMediaToLocal(remoteUrl, "mp4")).url;
    } catch {
      // 保留远端地址
    }
    recordUsageServer({ type: "video", credits: 50 });
    return { status: "succeeded", progress: 100, videoUrl: localUrl };
  }

  if (["failed", "error", "canceled", "cancelled"].includes(rawStatus)) {
    return {
      status: "failed",
      progress: 0,
      error: data.error?.message || data.message || "视频生成失败",
    };
  }

  return {
    status: "running",
    progress: Math.min(95, Math.max(15, Number(data.progress || 40))),
  };
}

// 4. 音频 TTS 合成
export async function callAudioGeneration(params: {
  text: string;
  voice?: string;
  providerId?: string;
  model?: string;
}): Promise<{ audioUrl: string; providerName: string; model: string }> {
  const { provider, model } = resolveProvider("audio", params.providerId, params.model);
  if (!provider) throw new Error("NO_PROVIDER_CONFIGURED");

  const base = normalizeBaseUrl(provider.baseUrl);
  const key = provider.apiKey?.trim() || "";
  const voiceMap: Record<string, string> = {
    磁性电影旁白: "onyx",
    温柔少女音: "nova",
    紧张悬疑男声: "echo",
    古风戏腔: "shimmer",
  };
  const resolvedVoice = voiceMap[params.voice || ""] || "alloy";

  const res = await fetch(`${base}/audio/speech`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(key ? { Authorization: `Bearer ${key}` } : {}),
    },
    body: JSON.stringify({
      model: model || "tts-1",
      input: params.text,
      voice: resolvedVoice,
      response_format: "mp3",
    }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) {
    throw new Error(`音频合成失败 (${res.status}): ${(await res.text()).slice(0, 240)}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const saved = saveMediaBuffer(buf, "mp3");
  recordUsageServer({ type: "audio", credits: 2 });
  return { audioUrl: saved.url, providerName: provider.name, model };
}

// 5. 测试渠道连接与拉取模型列表
export async function testProviderConnection(provider: ProviderCard): Promise<{
  ok: boolean;
  message: string;
  models: string[];
}> {
  const cfg = loadConfigRaw();
  const stored = cfg.providers.find((p) => p.id === provider.id);
  const key =
    provider.apiKey && provider.apiKey.trim() && !provider.apiKey.includes("****")
      ? provider.apiKey.trim()
      : stored?.apiKey || "";
  const base = normalizeBaseUrl(provider.baseUrl);

  try {
    if (provider.protocol === "gemini") {
      const res = await fetch(`${base}/models?key=${encodeURIComponent(key)}`, {
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return { ok: false, message: `HTTP ${res.status}`, models: [] };
      const data = await res.json();
      const models = (data.models || [])
        .map((m: { name?: string }) => String(m.name || "").replace(/^models\//, ""))
        .filter(Boolean)
        .slice(0, 60);
      return { ok: true, message: `连接成功，发现 ${models.length} 个模型`, models };
    }

    if (provider.protocol === "anthropic") {
      const res = await fetch(`${base}/models`, {
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01" },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return { ok: false, message: `HTTP ${res.status}`, models: [] };
      const data = await res.json();
      const models = (data.data || []).map((m: { id?: string }) => m.id).filter(Boolean);
      return { ok: true, message: `连接成功，发现 ${models.length} 个模型`, models };
    }

    // OpenAI 兼容
    const res = await fetch(`${base}/models`, {
      headers: key ? { Authorization: `Bearer ${key}` } : undefined,
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return { ok: false, message: `HTTP ${res.status}`, models: [] };
    const data = await res.json();
    const models = (data.data || [])
      .map((m: { id?: string }) => m.id)
      .filter(Boolean)
      .slice(0, 80);
    return { ok: true, message: `连接成功，发现 ${models.length} 个模型`, models };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "网络不可达",
      models: [],
    };
  }
}

export { saveDataUrlToMedia };
