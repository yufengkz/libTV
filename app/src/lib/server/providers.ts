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

// 上游常返回相对路径（如 /v1/media/xxx.webp），需按渠道 baseUrl 补全后再下载
function absolutizeMediaUrl(mediaUrl: string, baseUrl?: string): string {
  const raw = String(mediaUrl || "").trim();
  if (!raw) return raw;
  if (/^(https?:|data:|blob:)/i.test(raw)) return raw;
  if (!baseUrl) return raw;
  try {
    return new URL(raw, normalizeBaseUrl(baseUrl) + "/").toString();
  } catch {
    return raw;
  }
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
  const isLocalUrl = (p: { baseUrl?: string }) =>
    /^https?:\/\/(127\.0\.0\.1|localhost)/i.test(p.baseUrl || "");

  // 目标渠道优先；本地服务（如 edge-tts / muse2api）允许没有 key 也直接命中
  let provider =
    config.providers.find(
      (p) => p.id === targetId && p.enabled && (p.apiKey?.trim() || isLocalUrl(p))
    ) ||
    config.providers.find((p) => p.enabled && p.apiKey?.trim()) ||
    config.providers.find((p) => p.enabled && isLocalUrl(p)) ||
    null;

  const slotModels = provider
    ? capability === "chat"
      ? provider.chatModels
      : capability === "image"
      ? provider.imageModels
      : capability === "video"
      ? provider.videoModels
      : provider.audioModels
    : [];

  // 用户明确选了某个模型时，以模型为准去定位它所属的渠道：
  // 否则「在 Muse 默认渠道下选了别家的模型（如 seedance-1-pro）」会被静默回落成 muse-video。
  let chosenProvider = provider;
  let chosenModels = slotModels;
  if (overrideModel && !chosenModels.includes(overrideModel)) {
    const owner = config.providers.find((p) => {
      if (!p.enabled) return false;
      if (!(p.apiKey?.trim() || isLocalUrl(p))) return false;
      const list =
        capability === "chat"
          ? p.chatModels
          : capability === "image"
          ? p.imageModels
          : capability === "video"
          ? p.videoModels
          : p.audioModels;
      return (list || []).includes(overrideModel);
    });
    if (owner) {
      chosenProvider = owner;
      chosenModels =
        capability === "chat"
          ? owner.chatModels
          : capability === "image"
          ? owner.imageModels
          : capability === "video"
          ? owner.videoModels
          : owner.audioModels;
    } else {
      // 选中的模型确实挂在某个渠道上，但那个渠道没启用/没 Key：明确报错，别悄悄改用 Muse 生成
      const declaredIn = config.providers.find((p) => {
        const list =
          capability === "chat"
            ? p.chatModels
            : capability === "image"
            ? p.imageModels
            : capability === "video"
            ? p.videoModels
            : p.audioModels;
        return (list || []).includes(overrideModel);
      });
      if (declaredIn) {
        throw new Error(
          `模型「${overrideModel}」属于渠道「${declaredIn.name}」，但该渠道未启用或缺少 API Key，请先在设置里启用并填 Key`
        );
      }
    }
  }

  // 如果旧画布节点残留了历史演示假模型名（不在当前渠道列表里），自动回落到全局默认/渠道首个真实模型
  const validOverride =
    overrideModel && (chosenModels.length === 0 || chosenModels.includes(overrideModel))
      ? overrideModel
      : undefined;
  const model = validOverride || defaultModel || chosenModels[0] || "";
  return { config, provider: chosenProvider, model };
}

// 将「比例 + 分辨率档位」折算为 OpenAI 兼容尺寸
// 档位按长边计算：720p=1280 / 1K=1024 / 1080p=1920 / 2K=2560 / 4K=3840，短边按比例推导并对齐到 8 像素
export function aspectToSize(aspectRatio?: string, resolution?: string): string {
  const ar = aspectRatio || "16:9";
  const RATIOS: Record<string, [number, number]> = {
    "16:9": [16, 9],
    "2.35:1": [235, 100],
    "9:16": [9, 16],
    "3:4": [3, 4],
    "4:3": [4, 3],
    "1:1": [1, 1],
  };
  const [rw, rh] = RATIOS[ar] || RATIOS["16:9"];
  const TIER_LONG_EDGE: Record<string, number> = {
    "480p": 854,
    "720p": 1280,
    "1k": 1024,
    "1080p": 1920,
    "2k": 2560,
    "4k": 3840,
  };
  const longEdge = TIER_LONG_EDGE[String(resolution || "").toLowerCase()];
  if (!longEdge) {
    // 未指定分辨率时保持历史默认行为
    switch (ar) {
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
  const align8 = (n: number) => Math.max(64, Math.round(n / 8) * 8);
  const shortEdge = align8((longEdge * Math.min(rw, rh)) / Math.max(rw, rh));
  return rw >= rh ? `${longEdge}x${shortEdge}` : `${shortEdge}x${longEdge}`;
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
  resolution?: string;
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
  const size = aspectToSize(params.aspectRatio, params.resolution);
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
      const remoteUrl = absolutizeMediaUrl(item.url, base);
      try {
        const saved = await downloadRemoteMediaToLocal(
          remoteUrl,
          "png",
          key ? { Authorization: `Bearer ${key}` } : undefined
        );
        images.push(saved.url);
      } catch {
        images.push(remoteUrl);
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
  resolution?: string;
  aspectRatio?: string;
  firstFrameUrl?: string;
  tailFrameUrl?: string;
  referenceImages?: string[];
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

  // 参考图顺序：首帧 → 尾帧 → 其它上游参考（角色/道具/场景卡），去重后整体上传。
  // 本地 Muse2API 支持多附件 images[]（最多 10 个），而旧版单图字段与 images 互斥，不能同时发。
  const orderedRefs: string[] = [];
  const pushRef = (u?: string) => {
    if (u && !orderedRefs.includes(u)) orderedRefs.push(u);
  };
  pushRef(params.firstFrameUrl);
  pushRef(params.tailFrameUrl);
  (params.referenceImages || []).forEach(pushRef);
  const payloadRefs = (
    await Promise.all(
      orderedRefs.slice(0, 10).map((ref) => toPayloadImage(ref).catch(() => undefined))
    )
  ).filter((x): x is string => Boolean(x));
  const museLike =
    /^https?:\/\/(127\.0\.0\.1|localhost)/i.test(provider.baseUrl || "") ||
    /^(muse|doubao)/i.test(model || "");

  const payload: Record<string, unknown> = {
    model: model || "sora-2",
    prompt: params.prompt,
    seconds: params.duration || 5,
    duration: params.duration || 5,
    aspect_ratio: params.aspectRatio === "2.35:1" ? "16:9" : params.aspectRatio || "16:9",
    ...(params.resolution
      ? { resolution: params.resolution, size: aspectToSize(params.aspectRatio, params.resolution) }
      : {}),
    // 音频开关只有本地 Muse 链路认；BeefTV/Volcengine 等会直接 400「unsupported video parameter with_audio」
    ...(museLike ? { generate_audio: true, with_audio: true } : {}),
    ...(museLike
      ? payloadRefs.length > 0
        ? { images: payloadRefs }
        : {}
      : {
          ...(firstFrame ? { image: firstFrame, first_frame_image: firstFrame } : {}),
          ...(tailFrame ? { last_frame_image: tailFrame } : {}),
        }),
  };

  // 各家中转的字段白名单不一致（BeefTV 会 400「unsupported video parameter xxx」）。
  // 遇到这种校验错误就摘掉该字段重试（400 不会真的建任务，可以安全重试），避免逐个人工排雷。
  let data: Record<string, unknown> | null = null;
  let lastError = "";
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(120_000),
    });
    if (res.ok) {
      data = (await res.json()) as Record<string, unknown>;
      break;
    }
    const text = await res.text();
    lastError = text;
    const bad = /unsupported video parameter ([A-Za-z0-9_]+)/i.exec(text);
    if (bad && Object.prototype.hasOwnProperty.call(payload, bad[1])) {
      delete payload[bad[1]];
      continue;
    }
    throw new Error(`视频任务创建失败 (${res.status}): ${text.slice(0, 260)}`);
  }
  if (!data) {
    throw new Error(`视频任务创建失败: ${lastError.slice(0, 260) || "上游连续拒绝参数"}`);
  }

  const directUrl =
    (data.video_url as string) ||
    (data.url as string) ||
    ((data.output as Record<string, unknown> | undefined)?.video_url as string) ||
    ((data.data as Array<{ url?: string }> | undefined)?.[0]?.url as string);

  if (directUrl) {
    const remoteVideoUrl = absolutizeMediaUrl(directUrl, base);
    let localUrl = remoteVideoUrl;
    try {
      localUrl = (
        await downloadRemoteMediaToLocal(
          remoteVideoUrl,
          "mp4",
          key ? { Authorization: `Bearer ${key}` } : undefined
        )
      ).url;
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

  const taskId =
    (data.id as string | undefined) ||
    (data.task_id as string | undefined) ||
    ((data.data as { id?: string } | undefined)?.id as string | undefined);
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
      localUrl = (
        await downloadRemoteMediaToLocal(
          absolutizeMediaUrl(remoteUrl, base),
          "mp4",
          key ? { Authorization: `Bearer ${key}` } : undefined
        )
      ).url;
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
  // 音色解析：渠道自带的 voiceMap（如本地 edge-tts 的 zh-CN-* 音色）优先，
  // 没配才回落到 OpenAI 内置的 6 个音色名，最后才原样透传
  const builtinVoiceMap: Record<string, string> = {
    磁性电影旁白: "onyx",
    温柔少女音: "nova",
    紧张悬疑男声: "echo",
    古风戏腔: "shimmer",
  };
  const voiceMap: Record<string, string> = {
    ...builtinVoiceMap,
    ...(provider.voiceMap || {}),
  };
  const requestedVoice = params.voice || "";
  const resolvedVoice = voiceMap[requestedVoice] || requestedVoice || "alloy";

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
    signal: AbortSignal.timeout(240_000),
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
