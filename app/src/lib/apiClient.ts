import {
  AgentPlan,
  AppConfig,
  CanvasProject,
  ProviderCard,
  ReusableWorkflowTemplate,
  SavedAsset,
  StoryboardShot,
  TimelineClip,
  UsageSummary,
} from "@/types/canvas";

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg = (data as { error?: string }).error || `HTTP ${res.status}`;
    const err = new Error(errMsg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export const apiClient = {
  // 配置与诊断
  getConfig: () =>
    jsonFetch<{ config: AppConfig; usage: UsageSummary; detectedFfmpeg: string | null }>(
      "/api/config"
    ),

  saveConfig: (config: Partial<AppConfig>) =>
    jsonFetch<{ ok: boolean; config: AppConfig }>("/api/config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(config),
    }),

  testProvider: (provider: ProviderCard) =>
    jsonFetch<{ ok: boolean; message: string; models: string[] }>("/api/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "test-provider", provider }),
    }),

  // 项目与资产持久化
  listProjects: () => jsonFetch<{ projects: CanvasProject[] }>("/api/projects"),
  saveProject: (project: CanvasProject, keepalive = false, baseUpdatedAt?: number) =>
    jsonFetch<{ ok: boolean; conflict?: boolean; projects: CanvasProject[]; projectUpdatedAt?: number }>(
      "/api/projects",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project, baseUpdatedAt }),
        keepalive,
      }
    ),
  deleteProject: (id: string) =>
    jsonFetch<{ ok: boolean; projects: CanvasProject[] }>(
      `/api/projects?id=${encodeURIComponent(id)}`,
      { method: "DELETE" }
    ),
  dedupeProjects: (keepId?: string) =>
    jsonFetch<{ ok: boolean; projects: CanvasProject[]; removed: number }>(
      `/api/projects?dedupe=1${keepId ? `&keepId=${encodeURIComponent(keepId)}` : ""}`,
      { method: "DELETE" }
    ),

  listAssets: () => jsonFetch<{ assets: SavedAsset[] }>("/api/assets"),
  saveAsset: (asset: SavedAsset) =>
    jsonFetch<{ ok: boolean; assets: SavedAsset[] }>("/api/assets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(asset),
    }),
  deleteAsset: (id: string) =>
    jsonFetch<{ ok: boolean; assets: SavedAsset[] }>(
      `/api/assets?id=${encodeURIComponent(id)}`,
      { method: "DELETE" }
    ),

  // 可复用工作流模板
  listWorkflows: () => jsonFetch<{ workflows: ReusableWorkflowTemplate[] }>("/api/workflows"),
  saveWorkflow: (wf: ReusableWorkflowTemplate) =>
    jsonFetch<{ ok: boolean; workflows: ReusableWorkflowTemplate[] }>("/api/workflows", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(wf),
    }),
  deleteWorkflow: (id: string) =>
    jsonFetch<{ ok: boolean; workflows: ReusableWorkflowTemplate[] }>(
      `/api/workflows?id=${encodeURIComponent(id)}`,
      { method: "DELETE" }
    ),

  // AI 生成接口
  polishPrompt: (prompt: string, style?: string, signal?: AbortSignal) =>
    jsonFetch<{ ok: boolean; text: string; providerName: string; model: string }>("/api/ai/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "polish", prompt, style }),
      signal,
    }),

  translatePrompt: (prompt: string, signal?: AbortSignal) =>
    jsonFetch<{ ok: boolean; text: string; providerName: string; model: string }>("/api/ai/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "translate", prompt }),
      signal,
    }),

  reversePrompt: (prompt: string, signal?: AbortSignal) =>
    jsonFetch<{ ok: boolean; text: string; providerName: string; model: string }>("/api/ai/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "reverse-prompt", prompt }),
      signal,
    }),

  generateStoryboard: (synopsis: string, genre?: string, signal?: AbortSignal) =>
    jsonFetch<{ ok: boolean; shots: StoryboardShot[]; providerName: string; model: string }>(
      "/api/ai/chat",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "storyboard", synopsis, genre }),
        signal,
      }
    ),

  generateImage: (
    payload: {
      prompt: string;
      negativePrompt?: string;
      providerId?: string;
      model?: string;
      aspectRatio?: string;
      resolution?: string;
      count?: number;
      referenceImages?: string[];
    },
    signal?: AbortSignal
  ) =>
    jsonFetch<{ ok: boolean; images: string[]; providerName: string; model: string }>(
      "/api/ai/image",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal,
      }
    ),

  createVideo: (
    payload: {
      prompt: string;
      providerId?: string;
      model?: string;
      duration?: number;
      resolution?: string;
      aspectRatio?: string;
      firstFrameUrl?: string;
      tailFrameUrl?: string;
      referenceImages?: string[];
    },
    signal?: AbortSignal
  ) =>
    jsonFetch<{
      ok: boolean;
      taskId?: string;
      status: "queued" | "running" | "succeeded";
      videoUrl?: string;
      providerId: string;
      providerName: string;
      model: string;
    }>("/api/ai/video", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal,
    }),

  pollVideo: (taskId: string, providerId?: string, signal?: AbortSignal) =>
    jsonFetch<{
      ok: boolean;
      status: "running" | "succeeded" | "failed";
      progress: number;
      videoUrl?: string;
      error?: string;
    }>(
      `/api/ai/video?taskId=${encodeURIComponent(taskId)}${
        providerId ? `&providerId=${encodeURIComponent(providerId)}` : ""
      }`,
      { signal }
    ),

  generateAudio: (
    payload: { text: string; voice?: string; providerId?: string; model?: string },
    signal?: AbortSignal
  ) =>
    jsonFetch<{ ok: boolean; audioUrl: string; providerName: string; model: string }>(
      "/api/ai/audio",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal,
      }
    ),

  // ComfyUI
  checkComfy: (endpoint?: string) =>
    jsonFetch<{ ok: boolean; endpoint: string; error?: string }>(
      `/api/comfy${endpoint ? `?endpoint=${encodeURIComponent(endpoint)}` : ""}`
    ),

  runComfyWorkflow: (
    payload: { workflowJson: string; prompt?: string; promptNodeId?: string; endpoint?: string },
    signal?: AbortSignal
  ) =>
    jsonFetch<{ ok: boolean; promptId: string; images: string[] }>("/api/comfy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal,
    }),

  // 真实导演 Agent
  runAgent: (prompt: string, canvasSummary: string, signal?: AbortSignal) =>
    jsonFetch<{
      ok: boolean;
      reply: string;
      plan: AgentPlan | null;
      usedRealApi?: boolean;
      model?: string;
    }>("/api/agent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, canvasSummary }),
      signal,
    }),

  // 媒体处理
  uploadMediaFile: async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return jsonFetch<{ ok: boolean; url: string; filename: string; mime: string }>(
      "/api/media/upload",
      { method: "POST", body: form }
    );
  },

  uploadDataUrl: (dataUrl: string, ext = "png") =>
    jsonFetch<{ ok: boolean; url: string; filename: string }>("/api/media/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dataUrl, ext }),
    }),

  extractLastFrame: (videoUrl: string) =>
    jsonFetch<{ ok: boolean; imageUrl: string }>("/api/media/lastframe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ videoUrl }),
    }),

  concatVideos: (payload: {
    videoUrls: string[];
    audioUrl?: string;
    format?: "16:9 横屏成片" | "9:16 竖屏短剧" | "2.35:1 宽银幕";
  }) =>
    jsonFetch<{ ok: boolean; videoUrl: string }>("/api/media/concat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  exportJianYing: (payload: {
    projectName: string;
    clips: Array<TimelineClip & { videoUrl?: string }>;
    audioUrl?: string;
    format?: string;
  }) =>
    jsonFetch<{ ok: boolean; draftDir: string; draftContentJson: Record<string, unknown> }>(
      "/api/media/jianying",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    ),

  splitAudioVideo: (videoUrl: string) =>
    jsonFetch<{ ok: boolean; videoUrl: string; audioUrl: string | null; hasAudio: boolean }>(
      "/api/media/split-av",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ videoUrl }),
      }
    ),

  extractKeyFrames: (videoUrl: string, count = 4) =>
    jsonFetch<{ ok: boolean; frames: string[] }>("/api/media/extract-frames", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ videoUrl, count }),
    }),

  removeSubtitle: (videoUrl: string, mode: "crop" | "blur" = "crop") =>
    jsonFetch<{ ok: boolean; videoUrl: string }>("/api/media/remove-subtitle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ videoUrl, mode }),
    }),
};
