export type PortType = "text" | "image" | "video" | "audio" | "3d";

export type NodeKind =
  | "text"
  | "script"
  | "image"
  | "video"
  | "audio"
  | "threeD"
  | "smartEdit"
  | "asset"
  | "relight"
  | "multiAngle"
  | "comfy"
  | "frame"
  | "note";

export type NodeStatus = "idle" | "running" | "done" | "stale" | "error";

export interface NodePort {
  id: string;
  label: string;
  type: PortType;
}

export interface StoryboardShot {
  id: string;
  shotNo: string;
  shotSize: string;
  cameraMove: string;
  description: string;
  dialogue: string;
  duration: number;
}

export interface Scene3DObject {
  id: string;
  name: string;
  shape: "mannequin" | "box" | "cylinder" | "pillar";
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  color: string;
}

export interface TimelineClip {
  id: string;
  sourceNodeId: string;
  title: string;
  duration: number;
  transition: "硬切" | "叠化" | "黑场过渡" | "闪电转场" | "推拉变焦";
  subtitle: string;
  accentColor: string;
  seed: number;
  prompt: string;
}

export interface NodeHistoryItem {
  id: string;
  url: string;
  kind: "image" | "video";
  prompt?: string;
  model?: string;
  createdAt: number;
}

export interface CanvasNodeData {
  // Common
  prompt?: string;
  negativePrompt?: string;
  styleTag?: string;
  model?: string;
  seed?: number;
  aspectRatio?: "16:9" | "9:16" | "1:1" | "2.35:1" | "3:4";
  resolution?: "480p" | "720p" | "1080p" | "2K" | "4K";
  /** 云端视频任务还在跑（本地等待超时后转后台续查） */
  pendingVideoTaskId?: string;
  pendingVideoProviderId?: string;
  lightingPreset?: string;

  // Image specific
  imageMode?: "文生图" | "图生图" | "角色三视图" | "9宫格分镜" | "4宫格推演";
  batchCount?: 1 | 2 | 4;
  cfg?: number;
  steps?: number;
  generatedImages?: string[];
  activeImageIndex?: number;

  // Video specific
  videoMode?: "文生视频" | "图生视频" | "首尾帧控制" | "主体一致性" | "运镜控制" | "末帧续接";
  duration?: 5 | 10 | 15;
  fps?: 24 | 30 | 60;
  cameraMove?: "推镜 Dolly In" | "拉镜 Dolly Out" | "横摇 Pan" | "环绕 Orbit" | "航拍 Crane" | "手持 Handheld";
  motionStrength?: number;
  generatedPoster?: string;
  generatedVideoUrl?: string;
  lastFrameUrl?: string;
  firstFrameUrl?: string;
  tailFrameUrl?: string;
  parentJobId?: string;

  // Script specific
  genre?: string;
  synopsis?: string;
  shots?: StoryboardShot[];

  // Audio specific
  audioMode?: "AI 配音" | "背景音乐" | "环境音效";
  voicePreset?: string;
  tempo?: number;
  audioDuration?: number;
  audioText?: string;
  generatedAudioUrl?: string;

  // 3D-BOX specific
  camAzimuth?: number;
  camElevation?: number;
  camFocal?: 24 | 35 | 50 | 85;
  lightAngle?: number;
  lightColor?: string;
  sceneObjects?: Scene3DObject[];
  snapshotUrl?: string;

  // Relight specific (电影打光节点)
  relightAzimuth?: number;
  relightElevation?: number;
  relightIntensity?: number;
  relightTemp?: "暖钨丝 3200K" | "自然日光 5600K" | "冷月光 7500K" | "赛博洋红" | "青橙电影双色";
  relightRimLight?: boolean;

  // MultiAngle specific (多角度机位节点)
  angleAzimuth?: number;
  angleElevation?: number;
  angleShotSize?: "特写" | "近景" | "中景" | "全景" | "鸟瞰";
  angleKeepIdentity?: boolean;

  // ComfyUI Workflow specific
  comfyWorkflowJson?: string;
  comfyPromptNodeId?: string;
  comfyImageNodeId?: string;
  comfyEndpoint?: string;

  // Smart Edit specific
  lutPreset?: "原片直出" | "电影青橙" | "黑白胶片" | "赛博霓虹" | "日系清新";
  clips?: TimelineClip[];
  exportFormat?: "16:9 横屏成片" | "9:16 竖屏短剧" | "2.35:1 宽银幕";
  exportedVideoUrl?: string;

  // Asset Reference specific
  assetRole?: "角色主体" | "场景锚点" | "画风参考" | "服装道具";
  referenceWeight?: number;
  lockFace?: boolean;
  lockOutfit?: boolean;
  uploadedUrl?: string;

  // Execution metadata (DAG 缓存、渠道覆盖、错误与耗时、历史版本与星级评级)
  providerId?: string;
  cacheFingerprint?: string;
  lastRunMs?: number;
  lastError?: string;
  usedRealApi?: boolean;
  history?: NodeHistoryItem[];
  activeHistoryIndex?: number;
  rating?: 0 | 1 | 2 | 3 | 4 | 5;

  // Frame / Note specific
  frameColor?: string;
  noteColor?: string;
  noteAuthor?: string;
  noteResolved?: boolean;
  noteText?: string;
}

export interface CanvasNode {
  id: string;
  kind: NodeKind;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  status: NodeStatus;
  progress?: number;
  locked?: boolean;
  muted?: boolean;
  inputs: NodePort[];
  outputs: NodePort[];
  data: CanvasNodeData;
}

export interface CanvasEdge {
  id: string;
  sourceId: string;
  sourcePortId: string;
  targetId: string;
  targetPortId: string;
  type: PortType;
}

export interface CanvasProject {
  id: string;
  name: string;
  description: string;
  updatedAt: number;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  viewport: {
    x: number;
    y: number;
    zoom: number;
  };
}

export interface SavedAsset {
  id: string;
  name: string;
  type: "image" | "video" | "audio" | "3d" | "character";
  thumbnailUrl: string;
  prompt: string;
  model: string;
  createdAt: number;
}

export interface AgentPlanStep {
  label: string;
  done: boolean;
}

export interface AgentPlan {
  id: string;
  title: string;
  summary: string;
  estimatedCredits?: number;
  operations: AgentOperation[];
  executed?: boolean;
}

export type AgentOperation =
  | {
      type: "create_node";
      tempId: string;
      kind: NodeKind;
      title: string;
      x?: number;
      y?: number;
      data?: Partial<CanvasNodeData>;
    }
  | {
      type: "connect";
      fromTempId: string;
      fromPort?: string;
      toTempId: string;
      toPort?: string;
      portType: PortType;
    }
  | {
      type: "update_node";
      nodeId: string;
      title?: string;
      data?: Partial<CanvasNodeData>;
    }
  | {
      type: "run_pipeline";
      startTempId?: string;
    };

export interface AgentMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  actions?: AgentPlanStep[];
  plan?: AgentPlan;
  timestamp: number;
}

export type ProviderProtocol = "openai" | "gemini" | "anthropic" | "comfyui";

export interface ProviderCard {
  id: string;
  name: string;
  protocol: ProviderProtocol;
  baseUrl: string;
  apiKey?: string;
  hasApiKey?: boolean; // 返回给前端时用于脱敏标记
  apiKeyMask?: string;
  enabled: boolean;
  chatModels: string[];
  imageModels: string[];
  videoModels: string[];
  audioModels: string[];
  /** 渠道级音色映射：app 里的中文音色标签 → 该渠道真实音色名 */
  voiceMap?: Record<string, string>;
  videoEndpointPath?: string; // 自定义视频生成路径，默认 /videos
}

export interface AppConfig {
  providers: ProviderCard[];
  defaults: {
    chatProviderId?: string;
    chatModel?: string;
    imageProviderId?: string;
    imageModel?: string;
    videoProviderId?: string;
    videoModel?: string;
    audioProviderId?: string;
    audioModel?: string;
  };
  comfyuiUrl: string;
  ffmpegPath: string;
  maxConcurrency: number;
  enableCache: boolean;
  autoRetry: boolean;
  budgetLimitCredits: number;
}

export type JobStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "canceled";

export interface GenJob {
  id: string;
  nodeId: string;
  nodeTitle: string;
  capability: "chat" | "script" | "image" | "video" | "audio" | "comfy" | "concat";
  providerName?: string;
  model?: string;
  status: JobStatus;
  progress: number;
  message?: string;
  error?: string;
  retries: number;
  fromCache?: boolean;
  usedRealApi?: boolean;
  startedAt: number;
  finishedAt?: number;
  outputUrl?: string;
}

export interface ReusableWorkflowTemplate {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
}

export interface UsageSummary {
  totalCalls: number;
  imageCalls: number;
  videoCalls: number;
  chatCalls: number;
  audioCalls: number;
  cacheHits: number;
  estimatedCredits: number;
}

export const PORT_COLORS: Record<PortType, string> = {
  text: "#a78bfa",
  image: "#09caf5",
  video: "#34d399",
  audio: "#fbbf24",
  "3d": "#f472b6",
};

export const PORT_LABELS: Record<PortType, string> = {
  text: "文本/剧本",
  image: "图像",
  video: "视频",
  audio: "音频",
  "3d": "3D构图",
};

export const LIGHTING_PRESETS = [
  "电影伦勃朗光",
  "霓虹赛博双色光",
  "黄金时刻逆光",
  "冷月轮廓光",
  "高调柔光棚拍",
  "低调悬疑硬光",
  "水下丁达尔光束",
  "复古胶片暖钨丝",
  "雨夜街灯反射",
  "晨雾漫射天光",
  "舞台顶光追光",
  "火焰跃动侧光",
] as const;

export const STYLE_TAGS = [
  "电影写实",
  "赛博朋克",
  "东方水墨",
  "皮克斯3D",
  "吉卜力手绘",
  "胶片复古",
  "废土科幻",
  "暗黑奇幻",
  "商业TVC",
  "老上美动画",
] as const;

export const IMAGE_MODELS = [
  { id: "Seedream 5.5", badge: "模型上新", credits: 4 },
  { id: "Flux Pro 1.1", badge: "写实", credits: 5 },
  { id: "SDXL Studio", badge: "高速", credits: 2 },
  { id: "角色三视图专用", badge: "一致性", credits: 6 },
] as const;

export const VIDEO_MODELS = [
  { id: "MAGI-2", badge: "独家首发 · 12积分/秒", credits: 12 },
  { id: "Wan 3.0", badge: "电影运镜", credits: 10 },
  { id: "SD 2.5 Flash", badge: "极速出片", credits: 6 },
  { id: "Seedance 2.5", badge: "高动态", credits: 14 },
  { id: "Kling 2.1 Pro", badge: "物理真实", credits: 15 },
] as const;
