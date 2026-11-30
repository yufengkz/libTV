"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Activity,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  Bot,
  Box,
  ChevronDown,
  ChevronUp,
  Compass,
  Copy,
  Cpu,
  Download,
  Eye,
  EyeOff,
  Film,
  FolderKanban,
  FolderOpen,
  Frame,
  GitBranch,
  Hand,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  ListTree,
  Magnet,
  Maximize,
  Maximize2,
  Minimize,
  MousePointer2,
  Music,
  PackagePlus,
  Play,
  Plus,
  Redo2,
  RefreshCw,
  Scissors,
  ScrollText,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Square,
  Star,
  StickyNote,
  Sun,
  Trash2,
  Type,
  Undo2,
  Upload,
  Video,
  Wand2,
  Workflow,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  AgentMessage,
  AgentPlan,
  AppConfig,
  CanvasEdge,
  CanvasNode,
  CanvasNodeData,
  CanvasProject,
  GenJob,
  NodeKind,
  NodePort,
  PORT_COLORS,
  PortType,
  ReusableWorkflowTemplate,
  SavedAsset,
  UsageSummary,
} from "@/types/canvas";
import {
  buildTemplateProject,
  createNode,
  nextId,
  NODE_BLUEPRINTS,
  WORKFLOW_TEMPLATES,
} from "@/lib/templates";
import {
  consumeActiveLaunchPayload,
  deleteProject,
  loadAssets,
  loadProjects,
  mergeProjectsByNewest,
  saveAsset,
  saveProject,
} from "@/lib/storage";
import { apiClient } from "@/lib/apiClient";
import {
  buildExecutionLayers,
  computeNodeFingerprint,
  isTransientError,
  runWithConcurrency,
} from "@/lib/dagRunner";
import {
  compileMultiAnglePrompt,
  compileRelightPrompt,
} from "@/lib/promptCompiler";
import { parseScriptAssets, planShotReferences } from "@/lib/scriptAssets";
import { parseScriptDialogue } from "@/lib/scriptVoice";
import { CanvasNodeCard } from "./CanvasNodeCard";
import { AgentSidebar } from "./AgentSidebar";
import { InspectorPanel } from "./InspectorPanel";
import { SettingsModal } from "./SettingsModal";
import { TaskQueueDrawer } from "./TaskQueueDrawer";
import { FloatingActionType, FloatingNodeToolbar } from "./FloatingNodeToolbar";
import { CreationOmnibar, OmnibarGeneratePayload } from "./CreationOmnibar";
import { CompareLightbox, LightboxPayload } from "./CompareLightbox";

type ToolMode = "select" | "pan";
type LeftDrawerTab = null | "add" | "projects" | "templates" | "assets" | "layers";
type EdgeStyle = "bezier" | "step";

const CLIPBOARD_STORAGE_KEY = "libtv_canvas_clipboard_v1";

const NODE_MINIMAP_COLORS: Record<NodeKind, string> = {
  text: "#a78bfa",
  script: "#c084fc",
  image: "#09caf5",
  video: "#34d399",
  audio: "#fbbf24",
  threeD: "#f472b6",
  smartEdit: "#38bdf8",
  asset: "#2dd4bf",
  relight: "#f59e0b",
  multiAngle: "#06b6d4",
  comfy: "#10b981",
  frame: "rgba(9,202,245,0.16)",
  note: "#fbbf24",
};

interface HistorySnapshot {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
}

interface ConnectingState {
  nodeId: string;
  portId: string;
  type: PortType;
  dir: "out" | "in";
  cursorX: number;
  cursorY: number;
}

interface ProximityCandidate {
  hintNodeId: string;
  sourceId: string;
  sourcePortId: string;
  targetId: string;
  targetPortId: string;
  type: PortType;
}

// 通道冲突（409）时用来救回「已经生成完、但还没落盘」的媒体结果：
// 只把这些产出型字段合并进服务端最新版本，不动别人的排版/连线。
const MEDIA_PATCH_KEYS = [
  "generatedImages",
  "activeImageIndex",
  "history",
  "activeHistoryIndex",
  "generatedVideoUrl",
  "generatedPoster",
  "generatedAudioUrl",
  "uploadedUrl",
  "snapshotUrl",
  "status",
  "usedRealApi",
  "lastRunMs",
  "cacheFingerprint",
] as const;

function mergeGeneratedResultsIntoServer(
  server: CanvasProject,
  local: CanvasProject
): CanvasProject {
  const mergedNodes = server.nodes.map((sn) => {
    const ln = local.nodes.find((n) => n.id === sn.id);
    if (!ln) return sn;
    const data = sn.data as Record<string, unknown>;
    const localData = ln.data as Record<string, unknown>;
    const patch: Record<string, unknown> = {};
    let changed = false;
    MEDIA_PATCH_KEYS.forEach((key) => {
      const lv = localData[key];
      const sv = data[key];
      if (lv === undefined || lv === null) return;
      if (Array.isArray(lv)) {
        const svLen = Array.isArray(sv) ? (sv as unknown[]).length : -1;
        if (lv.length > svLen) {
          patch[key] = lv;
          changed = true;
        }
        return;
      }
      if (typeof lv === "string") {
        if (lv.length > 0 && lv !== sv) {
          patch[key] = lv;
          changed = true;
        }
        return;
      }
      if (typeof lv === "number" || typeof lv === "boolean") {
        if (lv !== sv) {
          patch[key] = lv;
          changed = true;
        }
      }
    });
    if (!changed) return sn;
    return { ...sn, data: { ...sn.data, ...patch } } as CanvasNode;
  });
  // 本地新建、服务端还没有的节点也一并补上，避免新节点直接消失
  const extraNodes = local.nodes.filter((ln) => !server.nodes.some((sn) => sn.id === ln.id));
  return { ...server, nodes: [...mergedNodes, ...extraNodes] };
}

/** 服务端兜底保住了媒体后，把它回灌到本地画布，避免界面继续显示「图没了」 */
function adoptServerMedia(local: CanvasProject, server: CanvasProject): CanvasProject | null {
  const serverById = new Map(server.nodes.map((n) => [n.id, n]));
  let changed = false;
  const nodes = local.nodes.map((ln) => {
    const sn = serverById.get(ln.id);
    if (!sn) return ln;
    const localImgs = Array.isArray(ln.data?.generatedImages) ? ln.data.generatedImages : [];
    const serverImgs = Array.isArray(sn.data?.generatedImages) ? sn.data.generatedImages : [];
    const patch: Record<string, unknown> = {};
    if (serverImgs.length > localImgs.length) {
      patch.generatedImages = serverImgs;
      patch.activeImageIndex = sn.data?.activeImageIndex ?? 0;
      if (Array.isArray(sn.data?.history) && sn.data.history.length > (ln.data?.history?.length || 0)) {
        patch.history = sn.data.history;
      }
    }
    MEDIA_PATCH_KEYS.forEach((key) => {
      if (key === "generatedImages" || key === "history" || key === "activeImageIndex") return;
      const sv = (sn.data as Record<string, unknown>)[key];
      const lv = (ln.data as Record<string, unknown>)[key];
      if (sv && !lv) patch[key] = sv;
    });
    if (Object.keys(patch).length === 0) return ln;
    changed = true;
    return { ...ln, data: { ...ln.data, ...patch } } as CanvasNode;
  });
  return changed ? { ...local, nodes } : null;
}

function getPortPosition(node: CanvasNode, portId: string, dir: "in" | "out") {
  const list = dir === "in" ? node.inputs : node.outputs;
  const idx = Math.max(
    0,
    list.findIndex((p) => p.id === portId)
  );
  return {
    x: dir === "in" ? node.x : node.x + node.width,
    y: node.y + 62 + idx * 28,
  };
}

function makeEdgePath(x1: number, y1: number, x2: number, y2: number, style: EdgeStyle) {
  if (style === "step") {
    const midX = x1 + (x2 - x1) * 0.5;
    return `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`;
  }
  const dx = Math.max(60, Math.abs(x2 - x1) * 0.5);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

function isPortTypeCompatible(sourceType: PortType, targetType: PortType): boolean {
  return sourceType === targetType || (sourceType === "3d" && targetType === "image");
}

function wouldCreateCycle(edges: CanvasEdge[], sourceId: string, targetId: string): boolean {
  if (sourceId === targetId) return true;
  const visited = new Set<string>();
  const stack = [targetId];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur === sourceId) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const e of edges) {
      if (e.sourceId === cur && !visited.has(e.targetId)) {
        stack.push(e.targetId);
      }
    }
  }
  return false;
}

function findBestPortPair(
  src: CanvasNode,
  tgt: CanvasNode,
  edges: CanvasEdge[],
  preferredSourcePort?: NodePort,
  preferredTargetPort?: NodePort
): { sourcePort: NodePort; targetPort: NodePort; type: PortType } | null {
  if (src.id === tgt.id || src.kind === "frame" || src.kind === "note" || tgt.kind === "frame" || tgt.kind === "note") {
    return null;
  }
  if (wouldCreateCycle(edges, src.id, tgt.id)) return null;
  const srcPorts = preferredSourcePort ? [preferredSourcePort] : src.outputs;
  const tgtPorts = preferredTargetPort ? [preferredTargetPort] : tgt.inputs;
  for (const sp of srcPorts) {
    for (const tp of tgtPorts) {
      if (!isPortTypeCompatible(sp.type, tp.type)) continue;
      const dup = edges.some(
        (e) =>
          e.sourceId === src.id &&
          e.sourcePortId === sp.id &&
          e.targetId === tgt.id &&
          e.targetPortId === tp.id
      );
      if (!dup) {
        return { sourcePort: sp, targetPort: tp, type: sp.type };
      }
    }
  }
  return null;
}

// MOMO 风格贴近自动连线检测（左右 ≤ 90px 且纵向重叠 > 24px）
function findProximityCandidate(
  dragged: CanvasNode,
  dragX: number,
  dragY: number,
  allNodes: CanvasNode[],
  edges: CanvasEdge[]
): ProximityCandidate | null {
  if (dragged.kind === "frame" || dragged.kind === "note") return null;
  let best: { dist: number; cand: ProximityCandidate } | null = null;
  const dRight = dragX + dragged.width;
  const dBottom = dragY + dragged.height;

  for (const other of allNodes) {
    if (other.id === dragged.id || other.kind === "frame" || other.kind === "note") continue;
    const oRight = other.x + other.width;
    const oBottom = other.y + other.height;
    const overlapY = Math.min(dBottom, oBottom) - Math.max(dragY, other.y);
    if (overlapY < 24) continue;

    // dragged 在 other 右侧（other -> dragged）
    const gapRight = dragX - oRight;
    if (gapRight >= -18 && gapRight <= 92) {
      const pair = findBestPortPair(other, dragged, edges);
      if (pair) {
        const dist = Math.abs(gapRight);
        if (!best || dist < best.dist) {
          best = {
            dist,
            cand: {
              hintNodeId: other.id,
              sourceId: other.id,
              sourcePortId: pair.sourcePort.id,
              targetId: dragged.id,
              targetPortId: pair.targetPort.id,
              type: pair.type,
            },
          };
        }
      }
    }

    // dragged 在 other 左侧（dragged -> other）
    const gapLeft = other.x - dRight;
    if (gapLeft >= -18 && gapLeft <= 92) {
      const pair = findBestPortPair(dragged, other, edges);
      if (pair) {
        const dist = Math.abs(gapLeft);
        if (!best || dist < best.dist) {
          best = {
            dist,
            cand: {
              hintNodeId: other.id,
              sourceId: dragged.id,
              sourcePortId: pair.sourcePort.id,
              targetId: other.id,
              targetPortId: pair.targetPort.id,
              type: pair.type,
            },
          };
        }
      }
    }
  }
  return best?.cand || null;
}

// 清洗被刷新/重启中断的瞬态 running 状态，防止节点永久卡死（借鉴 infinite-canvas resetInterruptedGeneration）
function sanitizeLoadedProject(proj: CanvasProject): CanvasProject {
  return {
    ...proj,
    nodes: proj.nodes.map((n) =>
      n.status === "running"
        ? { ...n, status: "idle" as const, progress: undefined }
        : n
    ),
  };
}

// 内容指纹：剥掉易变字段后算出的项目摘要，只用于判断“用户内容是否真的变了”。
// 易变字段——节点运行态（status/progress）、单次运行耗时/错误（lastRunMs/lastError）、
// 画布视口（平移/缩放）与保存时间戳（updatedAt）——变化时不代表内容改动；
// 自动保存本身每次 project 变化照常落盘（进度必须持久化），只是不翻动“保存中...”提示。
// 指纹键序固定，同一内容每次算出同一字符串。
function stableProjectFingerprint(proj: CanvasProject): string {
  const nodes = proj.nodes.map((n) => {
    const dataCopy = { ...(n.data || {}) };
    delete dataCopy.lastRunMs;
    delete dataCopy.lastError;
    return {
      id: n.id,
      kind: n.kind,
      title: n.title,
      x: n.x,
      y: n.y,
      width: n.width,
      height: n.height,
      locked: n.locked,
      muted: n.muted,
      inputs: n.inputs,
      outputs: n.outputs,
      data: dataCopy,
    };
  });
  return JSON.stringify({ id: proj.id, name: proj.name, description: proj.description, nodes, edges: proj.edges });
}

// 查找不与已有工作节点重叠的放置坐标（防止派生/新增节点直接叠压已有节点）
function findNonOverlappingPos(
  x: number,
  y: number,
  width: number,
  height: number,
  existingNodes: CanvasNode[]
): { x: number; y: number } {
  const obstacles = existingNodes.filter((n) => n.kind !== "frame");
  const collides = (cx: number, cy: number) =>
    obstacles.some(
      (o) =>
        cx < o.x + o.width + 20 &&
        cx + width + 20 > o.x &&
        cy < o.y + o.height + 20 &&
        cy + height + 20 > o.y
    );

  let cx = Math.round(x);
  let cy = Math.round(y);
  let step = 0;
  while (collides(cx, cy) && step < 12) {
    cy += Math.max(height + 40, 340);
    step += 1;
    if (step === 6) {
      cx += width + 70;
      cy = Math.round(y);
    }
  }
  return { x: cx, y: cy };
}

export function CanvasEditor() {
  const searchParams = useSearchParams();

  const [project, setProject] = useState<CanvasProject>(() =>
    buildTemplateProject("MAGI-2")
  );
  const [savedProjects, setSavedProjects] = useState<CanvasProject[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [toolMode, setToolMode] = useState<ToolMode>("select");
  const [edgeStyle, setEdgeStyle] = useState<EdgeStyle>("bezier");
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [spacePressed, setSpacePressed] = useState(false);
  const [leftDrawer, setLeftDrawer] = useState<LeftDrawerTab>(null);
  const [agentOpen, setAgentOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [savedAssets, setSavedAssets] = useState<SavedAsset[]>([]);
  const [isPipelineRunning, setIsPipelineRunning] = useState(false);
  const [autoSaveLabel, setAutoSaveLabel] = useState("已自动保存");
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<LightboxPayload | null>(null);

  // 全栈增强状态：模型配置、任务队列、可复用工作流、Agent 加载态与全链路取消信号
  const [appConfig, setAppConfig] = useState<AppConfig | null>(null);
  const [usageSummary, setUsageSummary] = useState<UsageSummary | null>(null);
  const [detectedFfmpeg, setDetectedFfmpeg] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [taskDrawerOpen, setTaskDrawerOpen] = useState(false);
  const [jobs, setJobs] = useState<GenJob[]>([]);
  const [customWorkflows, setCustomWorkflows] = useState<ReusableWorkflowTemplate[]>([]);
  const [agentBusy, setAgentBusy] = useState(false);
  // 指令框默认收起：单击选中只出选中态，双击节点或点工具栏「指令栏」才展开，避免长期遮挡画布
  const [expandedOmnibarNodeId, setExpandedOmnibarNodeId] = useState<string | null>(null);
  const omnibarHintRef = useRef(false);
  const [floatingBusyAction, setFloatingBusyAction] = useState<string | null>(null);
  const [edgesHidden, setEdgesHidden] = useState(false);
  const [projectSearch, setProjectSearch] = useState("");
  const [toolboxSearch, setToolboxSearch] = useState("");
  const [nodeSearchOpen, setNodeSearchOpen] = useState(false);
  const [nodeSearchQuery, setNodeSearchQuery] = useState("");
  const [nodeSearchIdx, setNodeSearchIdx] = useState(0);
  const [spotlightOpen, setSpotlightOpen] = useState(false);
  const [spotlightQuery, setSpotlightQuery] = useState("");
  const [spotlightIdx, setSpotlightIdx] = useState(0);
  const [slashMenuOpen, setSlashMenuOpen] = useState(false);
  const [slashQuery, setSlashQuery] = useState("");
  const [slashIdx, setSlashIdx] = useState(0);
  const [quickPaletteIdx, setQuickPaletteIdx] = useState(0);
  const [immersiveMode, setImmersiveMode] = useState(false);
  const [minimapCollapsed, setMinimapCollapsed] = useState(false);
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
  const [clearConfirmArmed, setClearConfirmArmed] = useState(false);
  const [fileDropActive, setFileDropActive] = useState(false);
  const [isInteractingCanvas, setIsInteractingCanvas] = useState(false);
  const [proximityTarget, setProximityTarget] = useState<ProximityCandidate | null>(null);
  const [wireHoverNodeId, setWireHoverNodeId] = useState<string | null>(null);
  const clearConfirmTimerRef = useRef<number | null>(null);
  const pipelineAbortRef = useRef<AbortController | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  // 上次成功落盘的项目内容指纹（见 stableProjectFingerprint）：只有指纹变了，
  // 才说明用户内容真的改了，才翻动“保存中...”提示；进度/状态类变化不翻动。
  const lastSavedFingerprintRef = useRef<string | null>(null);

  // Undo/Redo stacks
  const [past, setPast] = useState<HistorySnapshot[]>([]);
  const [future, setFuture] = useState<HistorySnapshot[]>([]);
  const clipboardRef = useRef<{ nodes: CanvasNode[]; edges: CanvasEdge[] } | null>(null);

  // Viewport interaction states
  const viewportRef = useRef<HTMLDivElement>(null);
  const ctrlPressedRef = useRef(false);
  const [connecting, setConnecting] = useState<ConnectingState | null>(null);
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(
    null
  );
  const [snapGuides, setSnapGuides] = useState<{ x?: number; y?: number }>({});
  const [contextMenu, setContextMenu] = useState<{
    screenX: number;
    screenY: number;
    worldX: number;
    worldY: number;
    nodeId?: string;
    multiSelect?: boolean;
    fromPort?: { nodeId: string; portId: string; type: PortType };
  } | null>(null);
  const [quickPalette, setQuickPalette] = useState<{
    screenX: number;
    screenY: number;
    worldX: number;
    worldY: number;
    filterType?: PortType;
    direction?: "downstream" | "upstream";
    fromPort?: { nodeId: string; portId: string; type: PortType };
    connectTo?: { nodeId: string; portId: string; type: PortType };
  } | null>(null);
  const [quickSearch, setQuickSearch] = useState("");

  // Agent chat history
  const [agentMessages, setAgentMessages] = useState<AgentMessage[]>([
    {
      id: "agent-welcome",
      role: "assistant",
      content:
        "你好！我是 StudioTV AI 导演助手。告诉我你想创作的短片题材、风格或镜头，我会直接在画布上为你编排节点、连线并运行生成。",
      timestamp: Date.now(),
    },
  ]);

  const projectRef = useRef(project);
  projectRef.current = project;
  const hydratedRef = useRef(false);
  // 这个标签页「以为的」服务端版本号，用于拒绝陈旧写（多标签页 / 换机器时的旧快照）
  const serverVersionRef = useRef<{ id: string; at: number }>({ id: "", at: 0 });
  // 跨标签页广播通道：一个标签保存成功后把新版本推给同源其它标签，避免旧标签用过期内存覆盖
  const projectChannelRef = useRef<BroadcastChannel | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 2800);
  }, []);

  // Load initial project from URL query, sessionStorage, or saved localStorage
  useEffect(() => {
    const syncDrawerForWidth = () => {
      if (window.innerWidth < 1024) {
        setLeftDrawer(null);
      }
    };
    if (typeof window !== "undefined") {
      if (window.innerWidth >= 1024) {
        setLeftDrawer("add");
      }
      window.addEventListener("resize", syncDrawerForWidth);
    }
    setSavedAssets(loadAssets());
    const stored = loadProjects();
    setSavedProjects(stored);

    const payload = consumeActiveLaunchPayload();
    const urlTemplate = searchParams.get("template") || payload?.templateKey;
    const urlProjectId = searchParams.get("project") || payload?.projectId;
    const openAgent = searchParams.get("agent") === "1" || payload?.openAgent;
    const lastActiveId =
      typeof window !== "undefined" ? window.localStorage.getItem("libtv_last_project_id") : null;

    if (openAgent) {
      setAgentOpen(true);
      setInspectorOpen(false);
    }

    // 同步加载服务端持久化配置、项目、资产与可复用工作流模板，并自动恢复上次正在编辑的项目
    apiClient
      .getConfig()
      .then((res) => {
        setAppConfig(res.config);
        setUsageSummary(res.usage);
        setDetectedFfmpeg(res.detectedFfmpeg);
      })
      .catch(() => {});

    apiClient
      .listProjects()
      .then((res) => {
        // 服务端镜像与本地快照按 updatedAt 取新：谁新用谁，避免旧缓存回写覆盖刚改好的工程
        const merged = mergeProjectsByNewest(res.projects, stored);
        const allProjects = merged.projects.length > 0 ? merged.projects : stored;
        if (allProjects.length > 0) setSavedProjects(allProjects);
        merged.localWinners.forEach((p) => {
          apiClient.saveProject(p).catch(() => {});
        });

        if (urlProjectId) {
          const found = allProjects.find((p) => p.id === urlProjectId);
          if (found) setProject(sanitizeLoadedProject(found));
        } else if (urlTemplate) {
          setProject(buildTemplateProject(urlTemplate));
        } else if (lastActiveId) {
          const found = allProjects.find((p) => p.id === lastActiveId);
          if (found) setProject(sanitizeLoadedProject(found));
          else if (allProjects[0]) setProject(sanitizeLoadedProject(allProjects[0]));
        } else if (allProjects[0]) {
          setProject(sanitizeLoadedProject(allProjects[0]));
        }
        hydratedRef.current = true;
      })
      .catch(() => {
        if (urlProjectId) {
          const found = stored.find((p) => p.id === urlProjectId);
          if (found) setProject(sanitizeLoadedProject(found));
        } else if (urlTemplate) {
          setProject(buildTemplateProject(urlTemplate));
        } else if (lastActiveId) {
          const found = stored.find((p) => p.id === lastActiveId);
          if (found) setProject(sanitizeLoadedProject(found));
          else if (stored[0]) setProject(sanitizeLoadedProject(stored[0]));
        } else if (stored[0]) {
          setProject(sanitizeLoadedProject(stored[0]));
        }
        hydratedRef.current = true;
      });

    apiClient
      .listAssets()
      .then((res) => {
        if (res.assets.length > 0) setSavedAssets(res.assets);
      })
      .catch(() => {});
    apiClient
      .listWorkflows()
      .then((res) => setCustomWorkflows(res.workflows))
      .catch(() => {});

    return () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("resize", syncDrawerForWidth);
      }
    };
  }, [searchParams]);

  // 切换工程时记住「它加载时的服务端版本」，后续写入都以此为基线
  useEffect(() => {
    if (!hydratedRef.current || !project?.id) return;
    if (serverVersionRef.current.id !== project.id) {
      serverVersionRef.current = { id: project.id, at: project.updatedAt || 0 };
    }
  }, [project?.id, project?.updatedAt]);

  // 立即将当前项目刷盘保存（支持 blur / 切项目 / 页面刷新 beforeunload，避免防抖延迟丢失改名）
  const flushSaveProject = useCallback((target: CanvasProject, keepalive = false) => {
    if (!hydratedRef.current) return;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    try {
      window.localStorage.setItem("libtv_last_project_id", target.id);
    } catch {
      // ignore
    }
    const cleanForSave = sanitizeLoadedProject(target);
    // localStorage 仅静默做离线兜底，不再覆盖 savedProjects UI 状态（杜绝 28 -> 2 -> 28 闪烁）
    saveProject(cleanForSave);
    const targetFingerprint = stableProjectFingerprint(target);
    const baseVersion =
      serverVersionRef.current.id === cleanForSave.id ? serverVersionRef.current.at : 0;
    apiClient
      .saveProject(cleanForSave, keepalive, baseVersion > 0 ? baseVersion : undefined)
      .then((res) => {
        if (Array.isArray(res.projects)) setSavedProjects(res.projects);
        // 服务端若因兜底保护补回了媒体（本地被清空的图/视频/音频），回灌到当前画布
        const serverCopy = Array.isArray(res.projects)
          ? res.projects.find((p) => p.id === cleanForSave.id)
          : undefined;
        if (serverCopy) {
          const healed = adoptServerMedia(cleanForSave, serverCopy);
          if (healed) {
            setProject((prev) => (prev && prev.id === healed.id ? { ...prev, nodes: healed.nodes } : prev));
            saveProject({ ...cleanForSave, nodes: healed.nodes });
          }
        }
        if (typeof res.projectUpdatedAt === "number") {
          serverVersionRef.current = { id: cleanForSave.id, at: res.projectUpdatedAt };
          const stamped = { ...cleanForSave, updatedAt: res.projectUpdatedAt };
          saveProject(stamped);
          projectChannelRef.current?.postMessage({ project: stamped });
        }
        lastSavedFingerprintRef.current = targetFingerprint;
        // 只有当前画布内容与刚保存的一致时才显示“已自动保存”；
        // 保存期间若又有新改动，待命的防抖保存会接手，提示保持“保存中...”不动。
        if (stableProjectFingerprint(projectRef.current) === targetFingerprint) {
          setAutoSaveLabel("已自动保存");
        }
      })
      .catch((err) => {
        const status = (err as { status?: number })?.status;
        if (status === 409) {
          // 冲突不再直接丢弃本次写入：先把本地新生成/上传的媒体字段并进服务端最新版本，再重试保存。
          // 否则「图生成完了但保存撞上 409」就会表现成图片凭空丢失（媒体文件还在磁盘）。
          apiClient
            .listProjects()
            .then(({ projects }) => {
              const latest = projects.find((x) => x.id === cleanForSave.id);
              if (!latest) throw new Error("no-latest-project");
              const merged = mergeGeneratedResultsIntoServer(latest, cleanForSave);
              return apiClient
                .saveProject(merged, keepalive, latest.updatedAt || 0)
                .then((res) => ({ res, merged }));
            })
            .then(({ res, merged }) => {
              const stamped: CanvasProject =
                typeof res.projectUpdatedAt === "number"
                  ? { ...merged, updatedAt: res.projectUpdatedAt }
                  : merged;
              if (typeof res.projectUpdatedAt === "number") {
                serverVersionRef.current = { id: stamped.id, at: res.projectUpdatedAt };
              }
              saveProject(stamped);
              projectChannelRef.current?.postMessage({ project: stamped });
              lastSavedFingerprintRef.current = stableProjectFingerprint(stamped);
              setProject((cur) => (cur.id === stamped.id ? stamped : cur));
              setAutoSaveLabel("已自动合并保存");
              showToast("别的窗口改过画布，已自动合并：排版用最新版本，刚生成的结果都保留");
            })
            .catch(() => {
              setAutoSaveLabel("版本冲突：请刷新");
              showToast(
                "这个工程已在别处更新（另一个标签页或窗口），本次写入未能合并；请刷新页面加载最新版本再继续"
              );
            });
          return;
        }
        setAutoSaveLabel("已存本地");
      });
  }, [showToast]);

  // 跨标签页同步：别的标签保存成功后广播新版本，本标签若版本更旧就直接换成新版本，
  // 杜绝「一边修好 71 条连线、另一边旧标签拿着 67 条又存回去」的反复回滚。
  useEffect(() => {
    if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel("studiotv-project-sync");
    const onMessage = (ev: MessageEvent) => {
      const incoming = (ev.data as { project?: CanvasProject } | null)?.project;
      if (!incoming?.id || !hydratedRef.current) return;
      if (incoming.id !== projectRef.current.id) return;
      if ((incoming.updatedAt || 0) <= (projectRef.current.updatedAt || 0)) return;
      lastSavedFingerprintRef.current = stableProjectFingerprint(incoming);
      serverVersionRef.current = { id: incoming.id, at: incoming.updatedAt || 0 };
      setProject(incoming);
      setAutoSaveLabel("已同步其它标签页的最新版本");
    };
    ch.addEventListener("message", onMessage);
    projectChannelRef.current = ch;
    return () => {
      ch.removeEventListener("message", onMessage);
      ch.close();
      projectChannelRef.current = null;
    };
  }, []);

  // Auto-save to localStorage + 本地服务端磁盘（初始化恢复完成后才允许写入，防止空模板覆盖用户项目）
  // 提示只在内容性改动时翻动：视频生成轮询每 3.5 秒更新节点 progress/status，
  // 这些易变字段不改变内容指纹，静默保存（照常落盘）而不闪“保存中...”。
  useEffect(() => {
    if (!hydratedRef.current) return;
    if (stableProjectFingerprint(project) !== lastSavedFingerprintRef.current) {
      setAutoSaveLabel("保存中...");
    }
    const id = window.setTimeout(() => {
      flushSaveProject(project, false);
    }, 550);
    saveTimerRef.current = id;
    return () => {
      window.clearTimeout(id);
      if (saveTimerRef.current === id) saveTimerRef.current = null;
    };
  }, [project, flushSaveProject]);

  // 页面刷新或关闭前立刻用 keepalive 保存最新状态
  useEffect(() => {
    const onBeforeUnload = () => {
      if (!hydratedRef.current) return;
      flushSaveProject(projectRef.current, true);
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [flushSaveProject]);

  const pushHistory = useCallback((current: CanvasProject) => {
    setPast((p) => [...p.slice(-30), { nodes: current.nodes, edges: current.edges }]);
    setFuture([]);
  }, []);

  const handleUndo = useCallback(() => {
    setPast((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setFuture((f) => [{ nodes: projectRef.current.nodes, edges: projectRef.current.edges }, ...f]);
      setProject((cur) => ({ ...cur, nodes: last.nodes, edges: last.edges }));
      return prev.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setFuture((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[0];
      setPast((p) => [...p, { nodes: projectRef.current.nodes, edges: projectRef.current.edges }]);
      setProject((cur) => ({ ...cur, nodes: next.nodes, edges: next.edges }));
      return prev.slice(1);
    });
  }, []);

  const screenToWorld = useCallback((clientX: number, clientY: number) => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const { x, y, zoom } = projectRef.current.viewport;
    return {
      x: (clientX - rect.left - x) / zoom,
      y: (clientY - rect.top - y) / zoom,
    };
  }, []);

  // Mark downstream nodes stale when upstream data changes
  const getDownstreamIds = useCallback((startId: string, edges: CanvasEdge[]) => {
    const visited = new Set<string>();
    const queue = [startId];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const e of edges) {
        if (e.sourceId === cur && !visited.has(e.targetId)) {
          visited.add(e.targetId);
          queue.push(e.targetId);
        }
      }
    }
    return visited;
  }, []);

  const updateNode = useCallback((nodeId: string, patch: Partial<CanvasNode>) => {
    setProject((cur) => ({
      ...cur,
      nodes: cur.nodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n)),
    }));
  }, []);

  const updateNodeData = useCallback(
    (nodeId: string, patch: Partial<CanvasNodeData>) => {
      setProject((cur) => {
        const downstream = getDownstreamIds(nodeId, cur.edges);
        return {
          ...cur,
          nodes: cur.nodes.map((n) => {
            if (n.id === nodeId) {
              return { ...n, data: { ...n.data, ...patch } };
            }
            if (downstream.has(n.id) && n.status === "done") {
              return { ...n, status: "stale" };
            }
            return n;
          }),
        };
      });
    },
    [getDownstreamIds]
  );

  // ===== 云端视频任务的后台续查 =====
  // 生成 10 秒 480p 这类片子要 9 分钟以上，等不到就转后台轮询：页面刷新/继续编辑都不影响，
  // 出片后自动写回节点，失败才置错，避免「明明生成成功却报超时、节点空着」。
  const pendingVideoPollersRef = useRef<Map<string, number>>(new Map());

  const finishPendingVideo = useCallback(
    (nodeId: string, url: string) => {
      const cur = projectRef.current;
      const node = cur?.nodes.find((n) => n.id === nodeId);
      const prevHist = Array.isArray(node?.data.history) ? [...node!.data.history!] : [];
      const nextHist = [
        ...prevHist,
        {
          id: nextId("hist"),
          url,
          kind: "video" as const,
          prompt: node?.data.prompt || "",
          model: node?.data.model || "",
          createdAt: Date.now(),
        },
      ].slice(-20);
      updateNodeData(nodeId, {
        generatedVideoUrl: url,
        history: nextHist,
        activeHistoryIndex: nextHist.length - 1,
        pendingVideoTaskId: undefined,
        pendingVideoProviderId: undefined,
        lastError: undefined,
      });
      updateNode(nodeId, { status: "done", progress: 100 });
      showToast("云端视频已出片，已写回节点");
    },
    [showToast, updateNode, updateNodeData]
  );

  const startPendingVideoPoll = useCallback(
    (nodeId: string, taskId: string, providerId?: string) => {
      if (pendingVideoPollersRef.current.has(nodeId)) return;
      let ticks = 0;
      let fails = 0;
      const timer = window.setInterval(async () => {
        ticks += 1;
        try {
          const polled = await apiClient.pollVideo(taskId, providerId);
          fails = 0;
          if (polled.status === "succeeded" && polled.videoUrl) {
            window.clearInterval(timer);
            pendingVideoPollersRef.current.delete(nodeId);
            finishPendingVideo(nodeId, polled.videoUrl);
            return;
          }
          if (polled.status === "failed") {
            window.clearInterval(timer);
            pendingVideoPollersRef.current.delete(nodeId);
            updateNodeData(nodeId, {
              lastError: polled.error || "视频生成失败",
              pendingVideoTaskId: undefined,
              pendingVideoProviderId: undefined,
            });
            updateNode(nodeId, { status: "error" });
            return;
          }
          updateNode(nodeId, { status: "running", progress: polled.progress || 95 });
        } catch {
          fails += 1;
          // 网络抖动重试几次，连续失败才放弃
          if (fails >= 5) {
            window.clearInterval(timer);
            pendingVideoPollersRef.current.delete(nodeId);
          }
        }
        if (ticks >= 1200) {
          window.clearInterval(timer);
          pendingVideoPollersRef.current.delete(nodeId);
        }
      }, 6000);
      pendingVideoPollersRef.current.set(nodeId, timer as unknown as number);
    },
    [finishPendingVideo, updateNode, updateNodeData]
  );

  // 打开/切换工程时，把上次没等到的云端任务接回来继续查
  useEffect(() => {
    if (!hydratedRef.current || !project?.id) return;
    project.nodes.forEach((n) => {
      if (n.data?.pendingVideoTaskId && n.status === "running") {
        startPendingVideoPoll(n.id, n.data.pendingVideoTaskId, n.data.pendingVideoProviderId);
      }
    });
  }, [project?.id, project?.nodes, startPendingVideoPoll]);

  // Add node at world coordinates（内置防重叠避让 + 支持上游/下游自动连线）
  const addNodeAt = useCallback(
    (
      kind: NodeKind,
      x: number,
      y: number,
      overrides?: Partial<CanvasNode> & { data?: Partial<CanvasNodeData> },
      connectFrom?: { nodeId: string; portId: string; type: PortType },
      connectTo?: { nodeId: string; portId: string; type: PortType }
    ) => {
      const bp = NODE_BLUEPRINTS[kind];
      const w = overrides?.width ?? bp.width;
      const h = overrides?.height ?? bp.height;
      const safePos =
        kind === "frame"
          ? { x: Math.round(x), y: Math.round(y) }
          : findNonOverlappingPos(x, y, w, h, projectRef.current.nodes);
      const newNode = createNode(kind, safePos.x, safePos.y, overrides);
      pushHistory(projectRef.current);
      setProject((cur) => {
        const nextEdges = [...cur.edges];
        if (connectFrom) {
          const targetPort = newNode.inputs.find(
            (p) =>
              p.type === connectFrom.type ||
              (connectFrom.type === "3d" && p.type === "image")
          );
          if (targetPort) {
            nextEdges.push({
              id: nextId("edge"),
              sourceId: connectFrom.nodeId,
              sourcePortId: connectFrom.portId,
              targetId: newNode.id,
              targetPortId: targetPort.id,
              type: connectFrom.type,
            });
          }
        }
        if (connectTo) {
          const sourcePort = newNode.outputs.find(
            (p) =>
              p.type === connectTo.type ||
              (p.type === "3d" && connectTo.type === "image")
          );
          if (sourcePort) {
            nextEdges.push({
              id: nextId("edge"),
              sourceId: newNode.id,
              sourcePortId: sourcePort.id,
              targetId: connectTo.nodeId,
              targetPortId: connectTo.portId,
              type: sourcePort.type,
            });
          }
        }
        return {
          ...cur,
          nodes: kind === "frame" ? [newNode, ...cur.nodes] : [...cur.nodes, newNode],
          edges: nextEdges,
        };
      });
      setSelectedIds([newNode.id]);
      // 新建的单节点：直接展开指令框，保持「加节点即写提示词」的顺手体验
      setExpandedOmnibarNodeId(newNode.id);
      return newNode;
    },
    [pushHistory]
  );

  const duplicateNodes = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      pushHistory(projectRef.current);
      const idMap = new Map<string, string>();
      const originals = projectRef.current.nodes.filter((n) => ids.includes(n.id));
      const copies = originals.map((n) => {
        const copyId = nextId(n.kind);
        idMap.set(n.id, copyId);
        return {
          ...n,
          id: copyId,
          title: `${n.title} 副本`,
          x: n.x + 48,
          y: n.y + 48,
          status: "idle" as const,
          progress: undefined,
          data: {
            ...n.data,
            cacheFingerprint: undefined,
            lastError: undefined,
          },
        };
      });
      const copiedEdges = projectRef.current.edges
        .filter((e) => idMap.has(e.sourceId) && idMap.has(e.targetId))
        .map((e) => ({
          ...e,
          id: nextId("edge"),
          sourceId: idMap.get(e.sourceId)!,
          targetId: idMap.get(e.targetId)!,
        }));
      setProject((cur) => ({
        ...cur,
        nodes: [...cur.nodes, ...copies],
        edges: [...cur.edges, ...copiedEdges],
      }));
      setSelectedIds(copies.map((c) => c.id));
    },
    [pushHistory]
  );

  const deleteNodes = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      pushHistory(projectRef.current);
      const idSet = new Set(ids);
      setProject((cur) => ({
        ...cur,
        nodes: cur.nodes.filter((n) => !idSet.has(n.id)),
        edges: cur.edges.filter((e) => !idSet.has(e.sourceId) && !idSet.has(e.targetId)),
      }));
      setSelectedIds((prev) => prev.filter((id) => !idSet.has(id)));
    },
    [pushHistory]
  );

  const groupSelectionIntoFrame = useCallback(() => {
    const targets = projectRef.current.nodes.filter(
      (n) => selectedIds.includes(n.id) && n.kind !== "frame"
    );
    if (targets.length === 0) {
      showToast("请先框选或按住 Shift 选择至少一个节点");
      return;
    }
    const minX = Math.min(...targets.map((n) => n.x)) - 32;
    const minY = Math.min(...targets.map((n) => n.y)) - 52;
    const maxX = Math.max(...targets.map((n) => n.x + n.width)) + 32;
    const maxY = Math.max(...targets.map((n) => n.y + n.height)) + 36;
    addNodeAt("frame", minX, minY, {
      title: `分镜分组 (${targets.length} 节点)`,
      width: Math.max(360, maxX - minX),
      height: Math.max(260, maxY - minY),
    });
    showToast("已将选中节点归类为分组画框");
  }, [selectedIds, addNodeAt, showToast]);

  // 跨画布/跨项目深拷贝复制与粘贴（保留内部连线，同步写入 localStorage）
  const copyNodesToClipboard = useCallback(
    (ids: string[]) => {
      const ns = projectRef.current.nodes.filter((n) => ids.includes(n.id));
      if (ns.length === 0) return;
      const idSet = new Set(ids);
      const es = projectRef.current.edges.filter(
        (edge) => idSet.has(edge.sourceId) && idSet.has(edge.targetId)
      );
      const snapshot = {
        nodes: JSON.parse(JSON.stringify(ns)) as CanvasNode[],
        edges: JSON.parse(JSON.stringify(es)) as CanvasEdge[],
      };
      clipboardRef.current = snapshot;
      try {
        window.localStorage.setItem(CLIPBOARD_STORAGE_KEY, JSON.stringify(snapshot));
      } catch {
        // ignore storage quota
      }
      showToast(`已复制 ${ns.length} 个节点${es.length > 0 ? `及 ${es.length} 条连线` : ""}（支持跨画布粘贴）`);
    },
    [showToast]
  );

  const pasteFromClipboard = useCallback(() => {
    let payload = clipboardRef.current;
    if (!payload || payload.nodes.length === 0) {
      try {
        const raw = window.localStorage.getItem(CLIPBOARD_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed?.nodes) && parsed.nodes.length > 0) {
            payload = parsed;
            clipboardRef.current = parsed;
          }
        }
      } catch {
        // ignore
      }
    }
    if (!payload || payload.nodes.length === 0) return false;

    pushHistory(projectRef.current);
    const idMap = new Map<string, string>();
    const existingIds = new Set(projectRef.current.nodes.map((n) => n.id));
    const sameProject = payload.nodes.some((n) => existingIds.has(n.id));

    let offsetX = 56;
    let offsetY = 56;
    if (!sameProject && viewportRef.current) {
      const rect = viewportRef.current.getBoundingClientRect();
      const centerW = screenToWorld(rect.left + rect.width * 0.5, rect.top + rect.height * 0.48);
      const minX = Math.min(...payload.nodes.map((n) => n.x));
      const minY = Math.min(...payload.nodes.map((n) => n.y));
      offsetX = Math.round(centerW.x - minX - 180);
      offsetY = Math.round(centerW.y - minY - 120);
    }

    const copies: CanvasNode[] = payload.nodes.map((n) => {
      const copyId = nextId(n.kind);
      idMap.set(n.id, copyId);
      return {
        ...JSON.parse(JSON.stringify(n)),
        id: copyId,
        title: sameProject ? `${n.title} 副本` : n.title,
        x: Math.round(n.x + offsetX),
        y: Math.round(n.y + offsetY),
        status: n.status === "running" ? ("idle" as const) : n.status,
        progress: undefined,
        data: {
          ...n.data,
          cacheFingerprint: undefined,
          lastError: undefined,
        },
      };
    });

    const copiedEdges: CanvasEdge[] = (payload.edges || [])
      .filter((e) => idMap.has(e.sourceId) && idMap.has(e.targetId))
      .map((e) => ({
        ...e,
        id: nextId("edge"),
        sourceId: idMap.get(e.sourceId)!,
        targetId: idMap.get(e.targetId)!,
      }));

    setProject((cur) => ({
      ...cur,
      nodes: [...cur.nodes, ...copies],
      edges: [...cur.edges, ...copiedEdges],
    }));
    setSelectedIds(copies.map((c) => c.id));
    showToast(`已粘贴 ${copies.length} 个节点${copiedEdges.length > 0 ? `与 ${copiedEdges.length} 条连线` : ""}`);
    return true;
  }, [pushHistory, screenToWorld, showToast]);

  // 飞越并聚焦选中单个节点（供上游组合弹窗 / 搜索 / 大纲共用）
  const focusNodeById = useCallback((nodeId: string) => {
    const target = projectRef.current.nodes.find((n) => n.id === nodeId);
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!target || !rect) return;
    setSelectedIds([nodeId]);
    const nextZoom = Math.max(projectRef.current.viewport.zoom, 0.85);
    setProject((cur) => ({
      ...cur,
      viewport: {
        zoom: nextZoom,
        x: rect.width / 2 - (target.x + target.width / 2) * nextZoom,
        y: rect.height / 2 - (target.y + target.height / 2) * nextZoom,
      },
    }));
  }, []);

  // Shift+2：聚焦当前选中节点集合
  const handleZoomToSelection = useCallback(() => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return;
    const picked = projectRef.current.nodes.filter((n) => selectedIds.includes(n.id));
    if (picked.length === 0) return;
    const minX = Math.min(...picked.map((n) => n.x));
    const minY = Math.min(...picked.map((n) => n.y));
    const maxX = Math.max(...picked.map((n) => n.x + n.width));
    const maxY = Math.max(...picked.map((n) => n.y + n.height));
    const pad = 96;
    const contentW = Math.max(280, maxX - minX);
    const contentH = Math.max(240, maxY - minY);
    const zoom = Math.min(
      1.2,
      Math.max(0.35, Math.min((rect.width - pad * 2) / contentW, (rect.height - pad * 2) / contentH))
    );
    setProject((cur) => ({
      ...cur,
      viewport: {
        zoom,
        x: (rect.width - contentW * zoom) / 2 - minX * zoom,
        y: (rect.height - contentH * zoom) / 2 - minY * zoom,
      },
    }));
  }, [selectedIds]);

  // MOMO 风格二次确认清空画布（支持 Cmd+Z 撤销恢复）
  const handleClearCanvas = useCallback(() => {
    if (!clearConfirmArmed) {
      setClearConfirmArmed(true);
      if (clearConfirmTimerRef.current) window.clearTimeout(clearConfirmTimerRef.current);
      clearConfirmTimerRef.current = window.setTimeout(() => setClearConfirmArmed(false), 2600);
      showToast("再点击一次「清空」确认清空整个画布（Cmd+Z 可撤销）");
      return;
    }
    if (clearConfirmTimerRef.current) window.clearTimeout(clearConfirmTimerRef.current);
    setClearConfirmArmed(false);
    pushHistory(projectRef.current);
    setProject((cur) => ({ ...cur, nodes: [], edges: [] }));
    setSelectedIds([]);
    setSelectedEdgeId(null);
    showToast("画布已清空（按 Cmd/Ctrl+Z 可恢复）");
  }, [clearConfirmArmed, pushHistory, showToast]);

  // 拖入或粘贴本地图片/视频/音频文件直接创建画布节点
  const handleImportLocalFiles = useCallback(
    async (files: File[], worldX: number, worldY: number) => {
      const supported = files.filter(
        (f) => f.type.startsWith("image/") || f.type.startsWith("video/") || f.type.startsWith("audio/")
      );
      if (supported.length === 0) return;

      let createdCount = 0;
      for (let idx = 0; idx < Math.min(supported.length, 8); idx++) {
        const file = supported[idx];
        const px = worldX + idx * 48;
        const py = worldY + idx * 48;
        const baseTitle = file.name.replace(/\.[^.]+$/, "").slice(0, 26) || "本地素材";

        try {
          let url = "";
          try {
            const uploaded = await apiClient.uploadMediaFile(file);
            url = uploaded.url;
          } catch {
            if (file.type.startsWith("image/")) {
              url = await new Promise<string>((resolve) => {
                const reader = new FileReader();
                reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
                reader.readAsDataURL(file);
              });
            }
          }
          if (!url) continue;

          if (file.type.startsWith("image/")) {
            addNodeAt("image", px, py, {
              title: baseTitle,
              status: "done",
              data: {
                uploadedUrl: url,
                generatedImages: [url],
                activeImageIndex: 0,
                imageMode: "图生图",
              },
            });
            createdCount += 1;
          } else if (file.type.startsWith("video/")) {
            addNodeAt("video", px, py, {
              title: baseTitle,
              status: "done",
              data: {
                generatedVideoUrl: url,
                usedRealApi: true,
              },
            });
            createdCount += 1;
          } else if (file.type.startsWith("audio/")) {
            addNodeAt("audio", px, py, {
              title: baseTitle,
              status: "done",
              data: {
                generatedAudioUrl: url,
                usedRealApi: true,
              },
            });
            createdCount += 1;
          }
        } catch {
          // skip failed file
        }
      }
      if (createdCount > 0) {
        showToast(`已导入 ${createdCount} 个本地媒体节点到画布`);
      }
    },
    [addNodeAt, showToast]
  );

  // Multi-node alignment & horizontal/vertical distribution
  const alignSelectedNodes = useCallback(
    (mode: "left" | "centerX" | "top" | "centerY" | "distributeX" | "distributeY") => {
      const targets = projectRef.current.nodes.filter((n) => selectedIds.includes(n.id));
      if (targets.length < 2) return;
      pushHistory(projectRef.current);
      if (mode === "left") {
        const minX = Math.min(...targets.map((n) => n.x));
        setProject((cur) => ({
          ...cur,
          nodes: cur.nodes.map((n) => (selectedIds.includes(n.id) ? { ...n, x: minX } : n)),
        }));
      } else if (mode === "centerX") {
        const avgCx =
          targets.reduce((sum, n) => sum + n.x + n.width / 2, 0) / targets.length;
        setProject((cur) => ({
          ...cur,
          nodes: cur.nodes.map((n) =>
            selectedIds.includes(n.id) ? { ...n, x: Math.round(avgCx - n.width / 2) } : n
          ),
        }));
      } else if (mode === "top") {
        const minY = Math.min(...targets.map((n) => n.y));
        setProject((cur) => ({
          ...cur,
          nodes: cur.nodes.map((n) => (selectedIds.includes(n.id) ? { ...n, y: minY } : n)),
        }));
      } else if (mode === "centerY") {
        const avgCy =
          targets.reduce((sum, n) => sum + n.y + n.height / 2, 0) / targets.length;
        setProject((cur) => ({
          ...cur,
          nodes: cur.nodes.map((n) =>
            selectedIds.includes(n.id) ? { ...n, y: Math.round(avgCy - n.height / 2) } : n
          ),
        }));
      } else if (mode === "distributeX") {
        const sorted = [...targets].sort((a, b) => a.x - b.x);
        const startX = sorted[0].x;
        const posMap = new Map<string, number>();
        let cursor = startX;
        sorted.forEach((n) => {
          posMap.set(n.id, cursor);
          cursor += n.width + 64;
        });
        setProject((cur) => ({
          ...cur,
          nodes: cur.nodes.map((n) =>
            posMap.has(n.id) ? { ...n, x: posMap.get(n.id)! } : n
          ),
        }));
      } else if (mode === "distributeY") {
        const sorted = [...targets].sort((a, b) => a.y - b.y);
        const startY = sorted[0].y;
        const posMap = new Map<string, number>();
        let cursor = startY;
        sorted.forEach((n) => {
          posMap.set(n.id, cursor);
          cursor += n.height + 52;
        });
        setProject((cur) => ({
          ...cur,
          nodes: cur.nodes.map((n) =>
            posMap.has(n.id) ? { ...n, y: posMap.get(n.id)! } : n
          ),
        }));
      }
    },
    [selectedIds, pushHistory]
  );

  // Resize grouping Frame via bottom-right drag handle
  const handleResizeFramePointerDown = useCallback(
    (e: React.PointerEvent, nodeId: string) => {
      e.stopPropagation();
      const frame = projectRef.current.nodes.find((n) => n.id === nodeId);
      if (!frame || frame.locked) return;
      pushHistory(projectRef.current);
      const startX = e.clientX;
      const startY = e.clientY;
      const origW = frame.width;
      const origH = frame.height;

      const onMove = (ev: PointerEvent) => {
        const zoom = projectRef.current.viewport.zoom;
        const nextW = Math.max(260, Math.round(origW + (ev.clientX - startX) / zoom));
        const nextH = Math.max(180, Math.round(origH + (ev.clientY - startY) / zoom));
        setProject((cur) => ({
          ...cur,
          nodes: cur.nodes.map((n) =>
            n.id === nodeId ? { ...n, width: nextW, height: nextH } : n
          ),
        }));
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [pushHistory]
  );

  // Create a brand new blank infinite canvas project
  const handleCreateBlankProject = useCallback(() => {
    const now = Date.now();
    const blank: CanvasProject = {
      id: nextId("proj"),
      name: `空白画布 ${savedProjects.length + 1}`,
      description: "空白无限画布，双击空白处即可添加任意创作节点",
      updatedAt: now,
      viewport: { x: 80, y: 80, zoom: 0.9 },
      nodes: [
        createNode("text", 120, 140, { title: "创意提示词" }),
        createNode("image", 490, 110, { title: "首帧画面 · Seedream 5.5" }),
      ],
      edges: [],
    };
    setProject(blank);
    setSelectedIds([]);
    setPast([]);
    setFuture([]);
    showToast("已新建空白画布项目");
  }, [savedProjects.length, showToast]);

  const upsertJob = useCallback((job: GenJob) => {
    setJobs((prev) => {
      const idx = prev.findIndex((j) => j.id === job.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = job;
        return next;
      }
      return [job, ...prev].slice(0, 50);
    });
  }, []);

  // Execute a single node: SHA-256 指纹缓存 + 真实多协议 API + 瞬时自动重试 + 优雅降级
  const runSingleNode = useCallback(
    async (nodeId: string, opts?: { force?: boolean; signal?: AbortSignal }) => {
      const curProj = projectRef.current;
      const node = curProj.nodes.find((n) => n.id === nodeId);
      if (!node || node.muted) return;
      if (opts?.signal?.aborted) return;

      const incomingEdges = curProj.edges.filter((e) => e.targetId === nodeId);
      const upstreamNodes = incomingEdges
        .map((e) => curProj.nodes.find((n) => n.id === e.sourceId))
        .filter(Boolean) as CanvasNode[];

      const upstreamPrompt = upstreamNodes
        .map((u) => {
          if (u.kind === "script" && u.data.shots?.length) {
            return u.data.shots[0].description;
          }
          return u.data.prompt || u.data.synopsis || "";
        })
        .filter(Boolean)
        .join("，");

      // 递归穿透收集上游参考图（若直接上游节点尚未生成自身图片，自动沿连线继续向上找参考图，防环去重）
      const collectUpstreamImages = (targetId: string, depth = 0, seen = new Set<string>()): string[] => {
        if (depth > 5) return [];
        const imgs: string[] = [];
        const inEdges = curProj.edges.filter((e) => e.targetId === targetId);
        for (const e of inEdges) {
          if (seen.has(e.sourceId)) continue;
          seen.add(e.sourceId);
          const u = curProj.nodes.find((n) => n.id === e.sourceId);
          if (!u) continue;
          const own =
            u.data.generatedImages?.[u.data.activeImageIndex || 0] ||
            u.data.snapshotUrl ||
            u.data.uploadedUrl ||
            u.data.lastFrameUrl ||
            "";
          if (own) {
            imgs.push(own);
          } else {
            imgs.push(...collectUpstreamImages(u.id, depth + 1, seen));
          }
        }
        return Array.from(new Set(imgs));
      };

      const upstreamImages = collectUpstreamImages(nodeId);

      // 显式区分首帧与尾帧输入端口
      const firstFrameEdge = incomingEdges.find((e) => e.targetPortId === "in-image");
      const tailFrameEdge = incomingEdges.find((e) => e.targetPortId === "in-tail-image");
      const getNodeImg = (id?: string) => {
        if (!id) return undefined;
        const u = curProj.nodes.find((n) => n.id === id);
        return (
          u?.data.generatedImages?.[u.data.activeImageIndex || 0] ||
          u?.data.snapshotUrl ||
          u?.data.uploadedUrl ||
          u?.data.lastFrameUrl
        );
      };
      // 资产卡（角色/道具/场景 的三视图）只能当参考图，绝不能当首帧/尾帧，
      // 否则视频第一帧就是白底三视图拼贴（用户看到「视频里出现三视图」就是这个原因）。
      const isSheetCard = (n?: CanvasNode) => !!n && /^(角色|道具|场景)\s?·/.test(n.title || "");
      const edgeSource = (edge?: CanvasEdge) =>
        curProj.nodes.find((n) => n.id === edge?.sourceId);
      const firstSrc = edgeSource(firstFrameEdge);
      const tailSrc = edgeSource(tailFrameEdge);
      const firstFrameUrl =
        (!isSheetCard(firstSrc) ? getNodeImg(firstSrc?.id) : undefined) || node.data.firstFrameUrl;
      const tailFrameUrl =
        (!isSheetCard(tailSrc) ? getNodeImg(tailSrc?.id) : undefined) || node.data.tailFrameUrl;
      const hasSheetReference = incomingEdges.some((e) => isSheetCard(edgeSource(e)));

      // 视频节点连了关键帧但关键帧还没出图时，直接拦住：
      // 否则只能退回「文生视频 + 三视图参考」，出来的片子必然不对。
      if (
        node.kind === "video" &&
        firstSrc &&
        !isSheetCard(firstSrc) &&
        !getNodeImg(firstSrc.id) &&
        firstSrc.kind === "image"
      ) {
        throw new Error(
          `首帧节点「${firstSrc.title}」还没有图：请先生成这张关键帧，再来出视频（不然只能拿三视图当首帧）`
        );
      }

      const fingerprint = await computeNodeFingerprint(node, upstreamPrompt, upstreamImages);
      const cacheEnabled = appConfig?.enableCache ?? true;

      const capMap: Record<NodeKind, GenJob["capability"]> = {
        text: "chat",
        script: "script",
        image: "image",
        asset: "image",
        relight: "image",
        multiAngle: "image",
        video: "video",
        audio: "audio",
        comfy: "comfy",
        threeD: "image",
        smartEdit: "concat",
        frame: "chat",
        note: "chat",
      };

      const jobId = nextId("job");
      const startedAt = Date.now();

      // 内容指纹缓存命中直接跳过（D-30）
      if (
        !opts?.force &&
        cacheEnabled &&
        node.status === "done" &&
        node.data.cacheFingerprint === fingerprint
      ) {
        upsertJob({
          id: jobId,
          nodeId: node.id,
          nodeTitle: node.title,
          capability: capMap[node.kind],
          model: node.data.model,
          status: "succeeded",
          progress: 100,
          message: "输入与参数未变，命中 SHA-256 指纹缓存",
          retries: 0,
          fromCache: true,
          usedRealApi: node.data.usedRealApi,
          startedAt,
          finishedAt: Date.now(),
        });
        return;
      }

      const jobBase: GenJob = {
        id: jobId,
        nodeId: node.id,
        nodeTitle: node.title,
        capability: capMap[node.kind],
        model: node.data.model,
        status: "running",
        progress: 15,
        message: "正在执行...",
        retries: 0,
        startedAt,
      };
      upsertJob(jobBase);
      updateNode(nodeId, { status: "running", progress: 18 });

      const effectivePrompt =
        [upstreamPrompt, node.data.prompt].filter(Boolean).join("，") || node.title;
      const seed = node.data.seed || Math.floor(Math.random() * 900000) + 100000;
      const maxRetries = appConfig?.autoRetry ?? true ? 1 : 0;

      let attempt = 0;

      while (attempt <= maxRetries) {
        if (opts?.signal?.aborted) {
          updateNode(nodeId, { status: "idle", progress: 0 });
          upsertJob({ ...jobBase, status: "canceled", message: "用户已停止运行", finishedAt: Date.now() });
          return;
        }

        try {
          if (node.kind === "script") {
            const res = await apiClient.generateStoryboard(
              upstreamPrompt || node.data.synopsis || "",
              node.data.genre,
              opts?.signal
            );
            updateNodeData(nodeId, {
              shots: res.shots,
              cacheFingerprint: fingerprint,
              usedRealApi: true,
              lastError: undefined,
              lastRunMs: Date.now() - startedAt,
            });
          } else if (
            node.kind === "image" ||
            node.kind === "asset" ||
            node.kind === "relight" ||
            node.kind === "multiAngle"
          ) {
            const compiledPrompt =
              node.kind === "relight"
                ? compileRelightPrompt(node.data, effectivePrompt)
                : node.kind === "multiAngle"
                ? compileMultiAnglePrompt(node.data, effectivePrompt)
                : effectivePrompt;
            const count = node.kind === "image" ? node.data.batchCount || 1 : 1;

            // 节点里可能残留演示假模型名（如「Seedream 5.5」），真实请求会回落到渠道首个模型；
            // 这里提前算出真正会用的模型并写回节点，保证「渲染中」提示和下拉框都显示真实模型。
            const imgModels = (() => {
              const providers = appConfig?.providers || [];
              const pid = node.data.providerId || appConfig?.defaults?.imageProviderId;
              const p =
                providers.find((x) => x.id === pid) ||
                providers.find((x) => x.enabled && (x.imageModels?.length || 0) > 0);
              return p?.imageModels || [];
            })();
            const rawModel = node.data.model || "";
            const rawOk = rawModel && (imgModels.length === 0 || imgModels.includes(rawModel));
            const preferred = appConfig?.defaults?.imageModel;
            const preferredOk =
              preferred && (imgModels.length === 0 || imgModels.includes(preferred));
            const effectiveModel = rawOk
              ? rawModel
              : preferredOk
              ? (preferred as string)
              : imgModels[0] || rawModel;
            if (effectiveModel && effectiveModel !== rawModel) {
              updateNodeData(nodeId, { model: effectiveModel });
            }

            const res = await apiClient.generateImage(
              {
                prompt: compiledPrompt,
                negativePrompt: node.data.negativePrompt,
                providerId: node.data.providerId,
                model: effectiveModel,
                aspectRatio: node.data.aspectRatio,
                resolution: node.data.resolution,
                count,
                referenceImages: upstreamImages,
              },
              opts?.signal
            );
            const prevHist = Array.isArray(node.data.history) ? [...node.data.history] : [];
            const prevImg = node.data.generatedImages?.[node.data.activeImageIndex || 0];
            if (prevImg && !prevHist.some((h) => h.url === prevImg)) {
              prevHist.push({
                id: nextId("hist"),
                url: prevImg,
                kind: "image",
                prompt: node.data.prompt,
                model: node.data.model,
                createdAt: Date.now() - 1000,
              });
            }
            const nextHist = [
              ...prevHist,
              ...res.images.map((url) => ({
                id: nextId("hist"),
                url,
                kind: "image" as const,
                prompt: compiledPrompt,
                model: res.model || node.data.model,
                createdAt: Date.now(),
              })),
            ].slice(-20);
            updateNodeData(nodeId, {
              generatedImages: res.images,
              activeImageIndex: 0,
              history: nextHist,
              activeHistoryIndex: nextHist.length - 1,
              seed,
              model: res.model || effectiveModel,
              cacheFingerprint: fingerprint,
              usedRealApi: true,
              lastError: undefined,
              lastRunMs: Date.now() - startedAt,
            });
          } else if (node.kind === "video") {
            const created = await apiClient.createVideo(
              {
                prompt: `${effectivePrompt}，运镜：${node.data.cameraMove || "推镜 Dolly In"}${
                  hasSheetReference
                    ? "。参考图只用于还原人物、道具、场景的造型与配色，最终画面必须是单一电影级镜头的实拍效果，禁止出现三视图排列、分格设定图、白底展示图或拼贴排版"
                    : ""
                }`,
                providerId: node.data.providerId,
                model: node.data.model,
                duration: node.data.duration || 5,
                resolution: node.data.resolution,
                aspectRatio: node.data.aspectRatio,
                firstFrameUrl,
                tailFrameUrl,
                // 关键帧之外，把连进来的角色/道具/场景参考图一起送上去（否则 Muse 只收到首帧一张）
                referenceImages: upstreamImages,
              },
              opts?.signal
            );
            let finalVideoUrl = created.videoUrl;
            if (!finalVideoUrl && created.taskId) {
              // BeefTV 的 10 秒 480p 片子实测要 9 分钟以上，原来的 8.7 分钟上限会误判超时；
              // 这里放宽到 ~35 分钟，还没出片就转后台继续查，不把任务判死。
              for (let poll = 0; poll < 600; poll++) {
                if (opts?.signal?.aborted) throw new DOMException("Canceled", "AbortError");
                await new Promise((r) => setTimeout(r, 3500));
                const polled = await apiClient.pollVideo(
                  created.taskId,
                  created.providerId,
                  opts?.signal
                );
                updateNode(nodeId, { status: "running", progress: polled.progress });
                upsertJob({
                  ...jobBase,
                  usedRealApi: true,
                  model: created.model,
                  progress: polled.progress,
                  message: `云端视频渲染中 (${polled.progress}%)...`,
                });
                if (polled.status === "succeeded" && polled.videoUrl) {
                  finalVideoUrl = polled.videoUrl;
                  break;
                }
                if (polled.status === "failed") {
                  throw new Error(polled.error || "视频生成任务失败");
                }
              }
              if (!finalVideoUrl) {
                // 转后台：节点保留任务 id，页面刷新后也会自动续查
                updateNodeData(nodeId, {
                  pendingVideoTaskId: created.taskId,
                  pendingVideoProviderId: created.providerId,
                });
                updateNode(nodeId, { status: "running", progress: 99 });
                startPendingVideoPoll(nodeId, created.taskId, created.providerId);
                upsertJob({
                  ...jobBase,
                  usedRealApi: true,
                  model: created.model,
                  progress: 99,
                  message: "云端仍在渲染，已转后台继续查询（可继续编辑画布）",
                });
                showToast("视频仍在云端渲染，已转后台续查，出片后会自动落到节点上");
                return;
              }
            }
            if (!finalVideoUrl) {
              throw new Error("视频生成超时或未返回有效视频地址");
            }
            const prevVidHist = Array.isArray(node.data.history) ? [...node.data.history] : [];
            if (
              node.data.generatedVideoUrl &&
              !prevVidHist.some((h) => h.url === node.data.generatedVideoUrl)
            ) {
              prevVidHist.push({
                id: nextId("hist"),
                url: node.data.generatedVideoUrl,
                kind: "video",
                prompt: node.data.prompt,
                model: node.data.model,
                createdAt: Date.now() - 1000,
              });
            }
            const nextVidHist = [
              ...prevVidHist,
              {
                id: nextId("hist"),
                url: finalVideoUrl,
                kind: "video" as const,
                prompt: effectivePrompt,
                model: created.model || node.data.model,
                createdAt: Date.now(),
              },
            ].slice(-20);
            updateNodeData(nodeId, {
              generatedVideoUrl: finalVideoUrl,
              generatedPoster: firstFrameUrl,
              history: nextVidHist,
              activeHistoryIndex: nextVidHist.length - 1,
              seed,
              cacheFingerprint: fingerprint,
              usedRealApi: true,
              lastError: undefined,
              lastRunMs: Date.now() - startedAt,
            });
          } else if (node.kind === "audio") {
            const textToSpeak = node.data.audioText || upstreamPrompt || node.title;
            const res = await apiClient.generateAudio(
              {
                text: textToSpeak,
                voice: node.data.voicePreset,
                providerId: node.data.providerId,
                model: node.data.model,
              },
              opts?.signal
            );
            updateNodeData(nodeId, {
              generatedAudioUrl: res.audioUrl,
              cacheFingerprint: fingerprint,
              usedRealApi: true,
              lastError: undefined,
              lastRunMs: Date.now() - startedAt,
            });
          } else if (node.kind === "comfy") {
            const res = await apiClient.runComfyWorkflow(
              {
                workflowJson: node.data.comfyWorkflowJson || "",
                prompt: effectivePrompt,
                promptNodeId: node.data.comfyPromptNodeId,
                endpoint: node.data.comfyEndpoint,
              },
              opts?.signal
            );
            updateNodeData(nodeId, {
              generatedImages: res.images,
              activeImageIndex: 0,
              cacheFingerprint: fingerprint,
              usedRealApi: true,
              lastError: undefined,
              lastRunMs: Date.now() - startedAt,
            });
          } else if (node.kind === "text") {
            const res = await apiClient.polishPrompt(
              node.data.prompt || "",
              node.data.styleTag,
              opts?.signal
            );
            updateNodeData(nodeId, {
              prompt: res.text,
              cacheFingerprint: fingerprint,
              usedRealApi: true,
              lastError: undefined,
            });
          }

          updateNode(nodeId, { status: "done", progress: 100 });
          upsertJob({
            ...jobBase,
            status: "succeeded",
            progress: 100,
            retries: attempt,
            usedRealApi: true,
            message: "真实模型执行完成",
            finishedAt: Date.now(),
          });
          return;
        } catch (err) {
          if ((err as Error)?.name === "AbortError") {
            updateNode(nodeId, { status: "idle", progress: 0 });
            upsertJob({
              ...jobBase,
              status: "canceled",
              retries: attempt,
              message: "已中止执行",
              finishedAt: Date.now(),
            });
            return;
          }
          if (attempt < maxRetries && isTransientError(err)) {
            attempt += 1;
            upsertJob({
              ...jobBase,
              retries: attempt,
              message: `瞬时错误，正在自动第 ${attempt} 次重试...`,
            });
            await new Promise((r) => setTimeout(r, 1500));
            continue;
          }
          const rawMsg = err instanceof Error ? err.message : "节点执行失败";
          const errMsg =
            rawMsg === "NO_PROVIDER_CONFIGURED"
              ? node.kind === "audio"
                ? "没有可用的音频（TTS）渠道：请到「设置 → 模型渠道」为已启用的渠道补一个音频模型，否则配音节点无法合成"
                : "未配置模型 API Key，请点击右上角齿轮「设置」配置渠道"
              : rawMsg;
          updateNode(nodeId, { status: "error", progress: 0 });
          updateNodeData(nodeId, { lastError: errMsg });
          upsertJob({
            ...jobBase,
            status: "failed",
            progress: 0,
            retries: attempt,
            error: errMsg,
            finishedAt: Date.now(),
          });
          showToast(`节点「${node.title}」失败：${errMsg}`);
          return;
        }
      }
    },
    [appConfig, showToast, updateNode, updateNodeData, upsertJob, startPendingVideoPoll]
  );

  // Stop currently running DAG pipeline (全链路 AbortSignal)
  const handleStopPipeline = useCallback(() => {
    pipelineAbortRef.current?.abort();
    pipelineAbortRef.current = null;
    setIsPipelineRunning(false);
    showToast("已中止正在运行的工作流");
  }, [showToast]);

  // Stratified concurrent DAG pipeline execution (借鉴 my-ai-workbench 分层并发)
  const runPipeline = useCallback(
    async (startNodeId?: string) => {
      if (isPipelineRunning) return;
      const controller = new AbortController();
      pipelineAbortRef.current = controller;
      setIsPipelineRunning(true);
      try {
        const { nodes, edges } = projectRef.current;
        const layers = buildExecutionLayers(nodes, edges, startNodeId);
        const concurrency = appConfig?.maxConcurrency || 2;
        let total = 0;

        for (const layer of layers) {
          if (controller.signal.aborted) break;
          total += layer.nodeIds.length;
          await runWithConcurrency(layer.nodeIds, concurrency, controller.signal, async (id) => {
            await runSingleNode(id, { signal: controller.signal });
          });
        }

        if (!controller.signal.aborted) {
          showToast(`分层 DAG 执行完成，共处理 ${total} 个节点（${layers.length} 层）`);
          apiClient
            .getConfig()
            .then((res) => setUsageSummary(res.usage))
            .catch(() => {});
        }
      } finally {
        pipelineAbortRef.current = null;
        setIsPipelineRunning(false);
      }
    },
    [appConfig?.maxConcurrency, isPipelineRunning, runSingleNode, showToast]
  );

  // Auto-Layout DAG into neat left-to-right columns (and refit Frames around their enclosed nodes)
  const handleAutoLayout = useCallback(() => {
    pushHistory(projectRef.current);
    setLeftDrawer(null);
    setProject((cur) => {
      const workNodes = cur.nodes.filter((n) => n.kind !== "frame" && n.kind !== "note");
      const frameNodes = cur.nodes.filter((n) => n.kind === "frame");
      const noteNodes = cur.nodes.filter((n) => n.kind === "note");

      // 记录整理前每个分组画框包含的子节点，以便整理后自动重新包络适配
      const frameChildren = new Map<string, string[]>();
      frameNodes.forEach((f) => {
        const inside = workNodes
          .filter((n) => {
            const cx = n.x + n.width / 2;
            const cy = n.y + n.height / 2;
            return cx >= f.x && cx <= f.x + f.width && cy >= f.y && cy <= f.y + f.height;
          })
          .map((n) => n.id);
        frameChildren.set(f.id, inside);
      });

      const depth = new Map<string, number>();
      workNodes.forEach((n) => depth.set(n.id, 0));

      for (let pass = 0; pass < workNodes.length; pass++) {
        cur.edges.forEach((e) => {
          const dSrc = depth.get(e.sourceId) ?? 0;
          const dTgt = depth.get(e.targetId) ?? 0;
          if (dTgt <= dSrc) depth.set(e.targetId, dSrc + 1);
        });
      }

      // 分类竖排：角色卡 → 道具卡 → 场景卡 → 音频，各自竖着排成一列，列的顺序固定。
      // 老版本只按拓扑深度分列，资产卡被上下游关系打散，一眼看过去全是乱的。
      const assetBucket = (n: CanvasNode): "character" | "prop" | "scene" | null => {
        if (n.kind !== "image") return null;
        const t = n.title.trim();
        if (t.startsWith("角色 ·")) return "character";
        if (t.startsWith("道具 ·")) return "prop";
        if (t.startsWith("场景 ·")) return "scene";
        return null;
      };
      const groupRules: Array<(n: CanvasNode) => boolean> = [
        // 剧本卡永远排第一列，它是整条链路的源头
        (n) => n.kind === "script",
        (n) => assetBucket(n) === "character",
        (n) => assetBucket(n) === "prop",
        (n) => assetBucket(n) === "scene",
        (n) => n.kind === "audio",
      ];

      const COL_START_Y = 110;
      const COL_ROW_GAP = 40;
      const COL_X_GAP = 104;
      let cursorX = 96;
      const laidOut: CanvasNode[] = [];
      const groupedIds = new Set<string>();

      groupRules.forEach((rule) => {
        const list = workNodes.filter((n) => !groupedIds.has(n.id) && rule(n));
        if (list.length === 0) return;
        list.forEach((n) => groupedIds.add(n.id));
        const colWidth = Math.max(320, ...list.map((n) => n.width));
        // 列内按标题排序，保证每次「整理画布」结果一致，不会来回跳
        const ordered = [...list].sort((a, b) => a.title.localeCompare(b.title));
        let cursorY = COL_START_Y;
        ordered.forEach((n) => {
          laidOut.push({ ...n, x: cursorX, y: cursorY });
          cursorY += n.height + COL_ROW_GAP;
        });
        cursorX += colWidth + COL_X_GAP;
      });

      // 其余节点（关键帧 / 视频 / 成片等）仍按拓扑泳道，排在分类列右侧
      const restNodes = workNodes.filter((n) => !groupedIds.has(n.id));
      const columns = new Map<number, CanvasNode[]>();
      restNodes.forEach((n) => {
        const col = depth.get(n.id) ?? 0;
        if (!columns.has(col)) columns.set(col, []);
        columns.get(col)!.push(n);
      });

      // 分镜 / 视频等剩余节点也严格竖排：同一层就一列，从上往下依次排，不再拆成两栏
      const COL_STEP_GAP = 152;
      const sortedCols = [...columns.keys()].sort((a, b) => a - b);
      sortedCols.forEach((colIdx) => {
        // 同一层内按标题排序，关键帧/视频就会 S01→S08 顺序落位，不会打乱成 S01/S02/S07/S03
        const list = [...columns.get(colIdx)!].sort((a, b) => a.title.localeCompare(b.title));
        if (list.length === 0) return;
        const laneWidth = Math.max(320, ...list.map((n) => n.width));
        let cursorY = COL_START_Y;
        list.forEach((n) => {
          laidOut.push({ ...n, x: cursorX, y: cursorY });
          cursorY += n.height + COL_ROW_GAP;
        });
        cursorX += laneWidth + COL_STEP_GAP;
      });

      const laidMap = new Map(laidOut.map((n) => [n.id, n]));
      const refittedFrames = frameNodes.map((f) => {
        const childIds = frameChildren.get(f.id) || [];
        const children = childIds.map((id) => laidMap.get(id)).filter(Boolean) as CanvasNode[];
        if (children.length === 0) return f;
        const minX = Math.min(...children.map((n) => n.x)) - 34;
        const minY = Math.min(...children.map((n) => n.y)) - 54;
        const maxX = Math.max(...children.map((n) => n.x + n.width)) + 34;
        const maxY = Math.max(...children.map((n) => n.y + n.height)) + 36;
        return {
          ...f,
          x: Math.round(minX),
          y: Math.round(minY),
          width: Math.max(360, Math.round(maxX - minX)),
          height: Math.max(260, Math.round(maxY - minY)),
        };
      });

      // 将团队批注便签整齐排布在最右侧独立批注列，避免压盖任何工作流节点
      let noteY = 110;
      const laidOutNotes = noteNodes.map((n) => {
        const placed = { ...n, x: cursorX, y: noteY };
        noteY += n.height + 44;
        return placed;
      });

      const allNodes = [...refittedFrames, ...laidOut, ...laidOutNotes];
      // 整理完直接把视图适配到新布局，不然整理后画布还停在旧位置，看着像「没生效」
      let viewport = cur.viewport;
      const rect = viewportRef.current?.getBoundingClientRect();
      if (rect && allNodes.length > 0) {
        const minX = Math.min(...allNodes.map((n) => n.x));
        const minY = Math.min(...allNodes.map((n) => n.y));
        const maxX = Math.max(...allNodes.map((n) => n.x + n.width));
        const maxY = Math.max(...allNodes.map((n) => n.y + n.height));
        const pad = 72;
        // 整理完顺手收起「节点工具箱」抽屉，让整片布局完整露出来
        const insetLeft = 0;
        const usableW = Math.max(320, rect.width - insetLeft);
        const contentW = Math.max(300, maxX - minX);
        const contentH = Math.max(300, maxY - minY);
        const zoom = Math.min(
          1.15,
          Math.max(
            0.25,
            Math.min((usableW - pad * 2) / contentW, (rect.height - pad * 2) / contentH)
          )
        );
        viewport = {
          x: insetLeft + (usableW - contentW * zoom) / 2 - minX * zoom,
          y: (rect.height - contentH * zoom) / 2 - minY * zoom,
          zoom,
        };
      }

      return { ...cur, nodes: allNodes, viewport };
    });
    showToast("已按分类顺序整理：剧本 → 角色 → 道具 → 场景 → 配音 → 分镜 → 视频 → 成片");
  }, [pushHistory, showToast]);

  // Fit all nodes cleanly into viewport
  const handleFitView = useCallback(() => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect || projectRef.current.nodes.length === 0) return;
    const ns = projectRef.current.nodes;
    const minX = Math.min(...ns.map((n) => n.x));
    const minY = Math.min(...ns.map((n) => n.y));
    const maxX = Math.max(...ns.map((n) => n.x + n.width));
    const maxY = Math.max(...ns.map((n) => n.y + n.height));
    const pad = 72;
    const contentW = Math.max(300, maxX - minX);
    const contentH = Math.max(300, maxY - minY);
    const zoom = Math.min(
      1.15,
      Math.max(0.25, Math.min((rect.width - pad * 2) / contentW, (rect.height - pad * 2) / contentH))
    );
    const x = (rect.width - contentW * zoom) / 2 - minX * zoom;
    const y = (rect.height - contentH * zoom) / 2 - minY * zoom;
    setProject((cur) => ({ ...cur, viewport: { x, y, zoom } }));
  }, []);

  // Save node output to Asset Library (仅保存真实生成或上传的媒体资产)
  const handleSaveToAsset = useCallback(
    (node: CanvasNode) => {
      const thumb =
        node.data.generatedImages?.[node.data.activeImageIndex || 0] ||
        node.data.generatedPoster ||
        node.data.snapshotUrl ||
        node.data.uploadedUrl;
      if (!thumb) {
        showToast(`节点「${node.title}」暂无可沉淀的图像或视频产物`);
        return;
      }
      const asset: SavedAsset = {
        id: nextId("asset"),
        name: node.title,
        type:
          node.kind === "video"
            ? "video"
            : node.kind === "threeD"
            ? "3d"
            : node.kind === "asset"
            ? "character"
            : "image",
        thumbnailUrl: thumb,
        prompt: node.data.prompt || "",
        model: node.data.model || "libTV",
        createdAt: Date.now(),
      };
      setSavedAssets(saveAsset(asset));
      apiClient.saveAsset(asset).then((r) => setSavedAssets(r.assets)).catch(() => {});
      showToast(`已将「${node.title}」沉淀到左侧资产库`);
    },
    [showToast]
  );

  // Expand a Script node's storyboard shots into connected Image + Video + SmartEdit nodes!
  const handleExpandStoryboard = useCallback(
    (scriptNode: CanvasNode) => {
      const shots = scriptNode.data.shots || [];
      if (shots.length === 0) {
        showToast("当前剧本节点尚无分镜，请先点击「拆解/导入分镜」");
        return;
      }

      pushHistory(projectRef.current);
      const newNodes: CanvasNode[] = [];
      const newEdges: CanvasEdge[] = [];
      const startX = scriptNode.x + scriptNode.width + 90;
      const startY = scriptNode.y - 40;

      const editNode = createNode("smartEdit", startX + 820, startY + 120, {
        title: "智能剪辑 · 分镜合集",
      });

      // 全量展开（原实现只取前 3 个镜头，导致长剧本后半段必须手工建节点）；上限 12 组防止一次铺爆画布
      const expandableShots = shots.slice(0, 12);
      expandableShots.forEach((shot, i) => {
        const rowY = startY + i * 390;
        const imgNode = createNode("image", startX, rowY, {
          title: `${shot.shotNo} · ${shot.shotSize}`,
          data: {
            prompt: shot.description,
            model: "Seedream 5.5",
            aspectRatio: "16:9",
            resolution: "720p",
          },
        });
        const vidNode = createNode("video", startX + 410, rowY, {
          title: `${shot.shotNo} · MAGI-2`,
          data: {
            prompt: shot.description,
            model: "MAGI-2",
            cameraMove:
              (shot.cameraMove as CanvasNodeData["cameraMove"]) || "推镜 Dolly In",
            duration: (shot.duration === 5 || shot.duration === 15 ? shot.duration : 10) as CanvasNodeData["duration"],
            aspectRatio: "16:9",
            resolution: "720p",
          },
        });
        newNodes.push(imgNode, vidNode);
        newEdges.push(
          {
            id: nextId("edge"),
            sourceId: scriptNode.id,
            sourcePortId: "out-script",
            targetId: imgNode.id,
            targetPortId: "in-text",
            type: "text",
          },
          {
            id: nextId("edge"),
            sourceId: imgNode.id,
            sourcePortId: "out-image",
            targetId: vidNode.id,
            targetPortId: "in-image",
            type: "image",
          },
          {
            id: nextId("edge"),
            sourceId: vidNode.id,
            sourcePortId: "out-video",
            targetId: editNode.id,
            targetPortId: "in-video",
            type: "video",
          }
        );
      });

      newNodes.push(editNode);
      setProject((cur) => ({
        ...cur,
        nodes: [...cur.nodes, ...newNodes],
        edges: [...cur.edges, ...newEdges],
      }));
      showToast(
        `已从剧本自动展开 ${expandableShots.length} 组镜头并接入智能剪辑${
          shots.length > expandableShots.length ? `（共 ${shots.length} 个，本次展开前 12 个）` : ""
        }`
      );
      setExpandedOmnibarNodeId(null);
    },
    [pushHistory, showToast]
  );

  // 从剧本提取角色／场景／道具，一次性建资产节点并自动连到对应分镜的参考图端口
  // 规则：每张卡按剧本里的标签自动提取；连线按「场景 > 角色 > 道具」优先级，单镜最多挂 5 个参考（模型吃不下更多）
  const handleExtractAssets = useCallback(
    (scriptNode: CanvasNode) => {
      const text = scriptNode.data.synopsis || "";
      const assets = parseScriptAssets(text, scriptNode.data.shots);
      if (assets.length === 0) {
        showToast(
          "未从剧本中识别到资产：请使用【镜头N】+ [场景画面]/[人物]/[兵器／法宝] 的标签写法，或先点「拆解/导入分镜」"
        );
        return;
      }

      pushHistory(projectRef.current);
      const existing = projectRef.current.nodes;
      const bp = NODE_BLUEPRINTS.image;
      const newNodes: CanvasNode[] = [];
      const madeByKey = new Map<string, CanvasNode>();
      const MAX_REFS_PER_SHOT = 6;
      const labelOf = (type: string, name: string) =>
        `${type === "character" ? "角色" : type === "scene" ? "场景" : "道具"} · ${name}`;

      // 幂等：同名资产卡已存在就复用，只补缺的，避免重复建卡；随后按新的相关性规则重连参考图
      const typeOfLabel: Record<string, "character" | "scene" | "prop"> = {
        角色: "character",
        场景: "scene",
        道具: "prop",
      };
      const existingAssets = new Map<string, CanvasNode>();
      existing.forEach((n) => {
        if (n.kind !== "image") return;
        const m = n.title.trim().match(/^(角色|场景|道具)\s*·\s*(.+)$/);
        if (!m) return;
        const t = typeOfLabel[m[1]];
        if (t) existingAssets.set(`${t}|${m[2].trim()}`, n);
      });

      let reusedCount = 0;
      assets.forEach((asset, i) => {
        const key = `${asset.type}|${asset.name}`;
        const reused = existingAssets.get(key);
        if (reused) {
          reusedCount += 1;
          madeByKey.set(key, reused);
          return;
        }
        const col = Math.floor(i / 4);
        const row = i % 4;
        const rawX = scriptNode.x - (bp.width + 60) * (col + 1);
        const rawY = scriptNode.y + row * (bp.height + 30);
        const pos = findNonOverlappingPos(rawX, rawY, bp.width, bp.height, [
          ...existing,
          ...newNodes,
        ]);
        const node = createNode("image", pos.x, pos.y, {
          title: labelOf(asset.type, asset.name),
          data: {
            prompt: asset.prompt,
            imageMode: asset.type === "character" ? "角色三视图" : "文生图",
            aspectRatio: "16:9",
            resolution: "720p",
            styleTag: "电影写实",
          },
        });
        newNodes.push(node);
        madeByKey.set(key, node);
      });

      const imageNodesByShot = existing.filter(
        (n) => n.kind === "image" && /^S\d/.test(n.title.trim())
      );
      // 打分用的是「这一镜自己的文本」：关键帧标题 + 剧本镜头的画面/台词
      const shotText = (shotNo: string) => {
        const shot = (scriptNode.data.shots || []).find((s) => (s.shotNo || "").trim() === shotNo);
        const keyTitle =
          imageNodesByShot.find((n) => n.title.trim().startsWith(shotNo))?.title || "";
        return [keyTitle, shot?.description, shot?.dialogue].filter(Boolean).join(" ");
      };
      const plan = planShotReferences(assets, shotText, MAX_REFS_PER_SHOT);

      // 先摘掉这批资产卡原有到关键帧的参考图连线，再按新规则重接（不重复、不留残边）
      const assetNodeIds = new Set([...madeByKey.values()].map((n) => n.id));
      const keptEdges = projectRef.current.edges.filter(
        (e) => !(e.type === "image" && assetNodeIds.has(e.sourceId))
      );
      const newEdges: CanvasEdge[] = [];
      plan.byShot.forEach((plannedAssets, shotNo) => {
        const target = imageNodesByShot.find((n) => n.title.trim().startsWith(shotNo));
        if (!target) return;
        plannedAssets.forEach((asset) => {
          const node = madeByKey.get(`${asset.type}|${asset.name}`);
          if (!node) return;
          newEdges.push({
            id: nextId("edge"),
            sourceId: node.id,
            sourcePortId: "out-image",
            targetId: target.id,
            targetPortId: "in-image",
            type: "image",
          });
        });
      });

      setProject((cur) => ({
        ...cur,
        nodes: [...cur.nodes, ...newNodes],
        edges: [...keptEdges, ...newEdges],
      }));

      let msg = `按剧本重连 ${assets.length} 个资产（复用 ${reusedCount} / 新建 ${newNodes.length}），参考图连线 ${newEdges.length} 条（单镜上限 ${MAX_REFS_PER_SHOT} 个）`;
      if (plan.backfilled.length > 0) {
        msg += `；兜底补连 ${plan.backfilled
          .map((b) => `${labelOf(b.type, b.name)}→${b.shotNo}`)
          .join("、")}`;
      }
      if (plan.dropped.length > 0) {
        msg += `；超上限未接入 ${plan.dropped
          .map((d) => `${d.shotNo} ${labelOf(d.type, d.name)}`)
          .join("、")}`;
      }
      showToast(msg);
      // 批量建卡不保留指令框，避免遮挡刚排好的资产区
      setExpandedOmnibarNodeId(null);
    },
    [pushHistory, showToast]
  );

  // 从剧本台词自动拆配音轨：按说话人聚合，一人一条 audio 节点并接进智能剪辑
  const handleExtractVoice = useCallback(
    (scriptNode: CanvasNode) => {
      const text = scriptNode.data.synopsis || "";
      const tracks = parseScriptDialogue(text);
      if (tracks.length === 0) {
        showToast("未从剧本中识别到台词：需要【镜头N】块里带「台词：角色（情绪）：内容」的行");
        return;
      }

      pushHistory(projectRef.current);
      const existing = projectRef.current.nodes;
      const bp = NODE_BLUEPRINTS.audio;
      const newNodes: CanvasNode[] = [];

      // 排在剧本节点下方、每行 4 条，避免像原来那样一路向左排到画布外
      tracks.forEach((track, i) => {
        const col = i % 4;
        const row = Math.floor(i / 4);
        const rawX = scriptNode.x + col * (bp.width + 40);
        const rawY = scriptNode.y + scriptNode.height + 60 + row * (bp.height + 40);
        const pos = findNonOverlappingPos(rawX, rawY, bp.width, bp.height, [...existing, ...newNodes]);
        newNodes.push(
          createNode("audio", pos.x, pos.y, {
            title: `配音 · ${track.speaker}`,
            data: {
              audioMode: "AI 配音",
              voicePreset: track.voicePreset,
              audioText: track.text,
            },
          })
        );
      });

      // 接到成片节点（智能剪辑）的音频输入
      const editNode = existing.find((n) => n.kind === "smartEdit");
      const newEdges: CanvasEdge[] = [];
      if (editNode) {
        newNodes.forEach((node) => {
          newEdges.push({
            id: nextId("edge"),
            sourceId: node.id,
            sourcePortId: "out-audio",
            targetId: editNode.id,
            targetPortId: "in-audio",
            type: "audio",
          });
        });
      }

      setProject((cur) => ({
        ...cur,
        nodes: [...cur.nodes, ...newNodes],
        edges: [...cur.edges, ...newEdges],
      }));
      showToast(
        `已从剧本拆出 ${tracks.length} 条配音轨（${tracks.map((t) => t.speaker).join("、")}）${
          editNode ? `，已接入「${editNode.title}」` : "，未找到智能剪辑节点，请手动连线"
        }`
      );
      setExpandedOmnibarNodeId(null);
    },
    [pushHistory, showToast]
  );

  // 宫格图片切分为独立图像节点（借鉴 BeefTV 4/9 宫格切分）
  const handleSplitGridImage = useCallback(
    async (sourceNode: CanvasNode, grid: 2 | 3) => {
      const imgUrl =
        sourceNode.data.generatedImages?.[sourceNode.data.activeImageIndex || 0] ||
        sourceNode.data.uploadedUrl;
      if (!imgUrl) return;
      try {
        const img = new Image();
        img.crossOrigin = "anonymous";
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error("加载图像失败"));
          img.src = imgUrl;
        });
        const cellW = Math.floor(img.naturalWidth / grid);
        const cellH = Math.floor(img.naturalHeight / grid);
        const createdNodes: CanvasNode[] = [];
        const createdEdges: CanvasEdge[] = [];
        const startX = sourceNode.x + sourceNode.width + 90;
        const startY = sourceNode.y;

        pushHistory(projectRef.current);
        let idx = 0;
        for (let r = 0; r < grid; r++) {
          for (let c = 0; c < grid; c++) {
            const canvas = document.createElement("canvas");
            canvas.width = cellW;
            canvas.height = cellH;
            const ctx = canvas.getContext("2d");
            if (ctx) {
              ctx.drawImage(img, c * cellW, r * cellH, cellW, cellH, 0, 0, cellW, cellH);
              const dataUrl = canvas.toDataURL("image/png");
              const child = createNode("image", startX + c * 360, startY + r * 360, {
                title: `${sourceNode.title} · 分镜 ${idx + 1}`,
                status: "done",
                data: {
                  prompt: sourceNode.data.prompt,
                  generatedImages: [dataUrl],
                  activeImageIndex: 0,
                  imageMode: "图生图",
                },
              });
              createdNodes.push(child);
              createdEdges.push({
                id: nextId("e"),
                sourceId: sourceNode.id,
                sourcePortId: "out-image",
                targetId: child.id,
                targetPortId: "in-image",
                type: "image",
              });
            }
            idx += 1;
          }
        }
        setProject((cur) => ({
          ...cur,
          nodes: [...cur.nodes, ...createdNodes],
          edges: [...cur.edges, ...createdEdges],
        }));
        showToast(`已切分为 ${createdNodes.length} 个独立图像节点`);
      } catch (err) {
        showToast(`宫格切分失败：${err instanceof Error ? err.message : "未知错误"}`);
      }
    },
    [pushHistory, showToast]
  );

  // 视频末帧续接（借鉴 my-ai-workbench videoExtend）
  const handleExtendVideoLastFrame = useCallback(
    async (videoNode: CanvasNode) => {
      let lastFrameUrl = videoNode.data.lastFrameUrl || videoNode.data.generatedPoster;
      if (videoNode.data.generatedVideoUrl) {
        try {
          const res = await apiClient.extractLastFrame(videoNode.data.generatedVideoUrl);
          lastFrameUrl = res.imageUrl;
          updateNodeData(videoNode.id, { lastFrameUrl });
        } catch {
          // 未安装 FFmpeg 或远端视频时沿用封面图
        }
      }

      pushHistory(projectRef.current);
      const nextVid = createNode("video", videoNode.x + videoNode.width + 90, videoNode.y, {
        title: `${videoNode.title} · 末帧续接`,
        data: {
          prompt: `承接上一段结尾画面继续推进：${videoNode.data.prompt || ""}`,
          model: videoNode.data.model,
          videoMode: "末帧续接",
          duration: videoNode.data.duration || 5,
          firstFrameUrl: lastFrameUrl,
          parentJobId: videoNode.id,
        },
      });
      setProject((cur) => ({
        ...cur,
        nodes: [...cur.nodes, nextVid],
        edges: [
          ...cur.edges,
          {
            id: nextId("e"),
            sourceId: videoNode.id,
            sourcePortId: "out-video",
            targetId: nextVid.id,
            targetPortId: "in-image",
            type: "image",
          },
        ],
      }));
      setSelectedIds([nextVid.id]);
      showToast("已提取末帧并创建续接视频节点");
    },
    [pushHistory, showToast, updateNodeData]
  );

  // 查找某图像节点可用于前后对比的来源图（优先上游参考图，其次历史版本上一张）
  const getCompareSourceForNode = useCallback((node: CanvasNode): { url: string; label: string } | null => {
    const curImg =
      node.data.generatedImages?.[node.data.activeImageIndex || 0] ||
      node.data.uploadedUrl;
    const incoming = projectRef.current.edges.filter((e) => e.targetId === node.id);
    for (const e of incoming) {
      const up = projectRef.current.nodes.find((n) => n.id === e.sourceId);
      const upImg =
        up?.data.generatedImages?.[up.data.activeImageIndex || 0] ||
        up?.data.snapshotUrl ||
        up?.data.uploadedUrl;
      if (upImg && upImg !== curImg) {
        return { url: upImg, label: `上游：${up?.title || "原图"}` };
      }
    }
    const hist = (node.data.history || []).filter((h) => h.kind === "image" && h.url !== curImg);
    if (hist.length > 0) {
      const prev = hist[hist.length - 1];
      return { url: prev.url, label: `历史版本 · ${prev.model || "上一版"}` };
    }
    return null;
  }, []);

  // 仿 LibTV 节点上方悬浮快捷加工工具栏动作处理（FFmpeg 真实分离音视频 / 逐帧拉片 / 去字幕 + 派生节点 + 对比原图）
  const handleFloatingAction = useCallback(
    async (action: FloatingActionType, node: CanvasNode) => {
      const videoUrl = node.data.generatedVideoUrl;
      const imgUrl =
        node.data.generatedImages?.[node.data.activeImageIndex || 0] ||
        node.data.uploadedUrl;

      if ((action === "fullscreen" || action === "compare") && imgUrl) {
        const cmp = getCompareSourceForNode(node);
        setLightbox({
          url: imgUrl,
          title: node.title,
          compareUrl: cmp?.url,
          compareLabel: cmp?.label,
          initialCompare: action === "compare",
        });
        return;
      }
      if (action === "textPolish") {
        runSingleNode(node.id, { force: true });
        return;
      }
      if (action === "textToVideo" || action === "textToAudio") {
        const target = action === "textToVideo" ? "video" : "audio";
        pushHistory(projectRef.current);
        const pos = findNonOverlappingPos(
          node.x + node.width + 90,
          node.y,
          340,
          340,
          projectRef.current.nodes
        );
        const nextNode = createNode(target, pos.x, pos.y, {
          title: target === "video" ? "文生视频镜头" : "文字生音乐 · BGM",
          data:
            target === "video"
              ? { prompt: node.data.prompt || "", videoMode: "文生视频" }
              : { audioText: node.data.prompt || "", audioMode: "背景音乐" },
        });
        setProject((cur) => ({
          ...cur,
          nodes: [...cur.nodes, nextNode],
          edges: [
            ...cur.edges,
            {
              id: nextId("e"),
              sourceId: node.id,
              sourcePortId: "out-text",
              targetId: nextNode.id,
              targetPortId: "in-text",
              type: "text",
            },
          ],
        }));
        setSelectedIds([nextNode.id]);
        showToast(`已从文本节点派生「${nextNode.title}」`);
        return;
      }
      if (action === "saveAsset") {
        handleSaveToAsset(node);
        return;
      }
      if (action === "splitGrid") {
        handleSplitGridImage(node, node.data.imageMode === "9宫格分镜" ? 3 : 2);
        return;
      }
      if (action === "lastFrame") {
        handleExtendVideoLastFrame(node);
        return;
      }

      if (action === "splitAV" && videoUrl) {
        setFloatingBusyAction("splitAV");
        try {
          const res = await apiClient.splitAudioVideo(videoUrl);
          pushHistory(projectRef.current);
          const muteVid = createNode("video", node.x + node.width + 90, node.y - 40, {
            title: `${node.title} · 纯画面`,
            status: "done",
            data: { ...node.data, generatedVideoUrl: res.videoUrl },
          });
          const newNodes: CanvasNode[] = [muteVid];
          const newEdges: CanvasEdge[] = [
            {
              id: nextId("e"),
              sourceId: node.id,
              sourcePortId: "out-video",
              targetId: muteVid.id,
              targetPortId: "in-image",
              type: "video",
            },
          ];
          if (res.hasAudio && res.audioUrl) {
            const audNode = createNode("audio", node.x + node.width + 90, node.y + 340, {
              title: `${node.title} · 提取音轨`,
              status: "done",
              data: { generatedAudioUrl: res.audioUrl, audioMode: "AI 配音" },
            });
            newNodes.push(audNode);
          }
          setProject((cur) => ({
            ...cur,
            nodes: [...cur.nodes, ...newNodes],
            edges: [...cur.edges, ...newEdges],
          }));
          showToast(
            res.hasAudio
              ? "FFmpeg 已分离出纯画面视频节点与独立音轨节点"
              : "已提取纯画面视频节点（原视频本身不含音轨）"
          );
        } catch (err) {
          showToast(`分离音视频失败：${err instanceof Error ? err.message : "未知错误"}`);
        } finally {
          setFloatingBusyAction(null);
        }
        return;
      }

      if (action === "extractFrames" && videoUrl) {
        setFloatingBusyAction("extractFrames");
        try {
          const res = await apiClient.extractKeyFrames(videoUrl, 4);
          pushHistory(projectRef.current);
          const createdNodes: CanvasNode[] = [];
          const createdEdges: CanvasEdge[] = [];
          res.frames.forEach((fUrl, idx) => {
            const n = createNode("image", node.x + node.width + 90 + (idx % 2) * 360, node.y + Math.floor(idx / 2) * 370, {
              title: `${node.title} · 拉片帧 0${idx + 1}`,
              status: "done",
              data: {
                generatedImages: [fUrl],
                activeImageIndex: 0,
                imageMode: "图生图",
                prompt: node.data.prompt,
              },
            });
            createdNodes.push(n);
            createdEdges.push({
              id: nextId("e"),
              sourceId: node.id,
              sourcePortId: "out-video",
              targetId: n.id,
              targetPortId: "in-image",
              type: "image",
            });
          });
          setProject((cur) => ({
            ...cur,
            nodes: [...cur.nodes, ...createdNodes],
            edges: [...cur.edges, ...createdEdges],
          }));
          showToast(`FFmpeg 逐帧拉片完成，已提取 ${res.frames.length} 个分镜帧节点`);
        } catch (err) {
          showToast(`逐帧拉片失败：${err instanceof Error ? err.message : "未知错误"}`);
        } finally {
          setFloatingBusyAction(null);
        }
        return;
      }

      if (action === "removeSubtitle" && videoUrl) {
        setFloatingBusyAction("removeSubtitle");
        try {
          const res = await apiClient.removeSubtitle(videoUrl, "crop");
          pushHistory(projectRef.current);
          const cleanNode = createNode("video", node.x + node.width + 90, node.y, {
            title: `${node.title} · 去字幕版`,
            status: "done",
            data: { ...node.data, generatedVideoUrl: res.videoUrl },
          });
          setProject((cur) => ({
            ...cur,
            nodes: [...cur.nodes, cleanNode],
            edges: [
              ...cur.edges,
              {
                id: nextId("e"),
                sourceId: node.id,
                sourcePortId: "out-video",
                targetId: cleanNode.id,
                targetPortId: "in-image",
                type: "video",
              },
            ],
          }));
          showToast("FFmpeg 去字幕处理完成，已生成纯净视频节点");
        } catch (err) {
          showToast(`去字幕失败：${err instanceof Error ? err.message : "未知错误"}`);
        } finally {
          setFloatingBusyAction(null);
        }
        return;
      }

      // 其余派生类快捷动作：在右侧寻找无重叠位置创建对应节点并连线
      pushHistory(projectRef.current);
      const safePos = findNonOverlappingPos(
        node.x + node.width + 90,
        node.y,
        340,
        340,
        projectRef.current.nodes
      );
      const nextX = safePos.x;
      const nextY = safePos.y;
      let created: CanvasNode | null = null;
      let edgeType: PortType = "image";
      let fromPort = node.kind === "video" ? "out-video" : "out-image";
      let toPort = "in-image";

      if (action === "img2vid") {
        created = createNode("video", nextX, nextY, {
          title: `${node.title} · 图生视频`,
          data: { prompt: node.data.prompt || "", videoMode: "图生视频" },
        });
      } else if (action === "relight") {
        created = createNode("relight", nextX, nextY, {
          title: `${node.title} · 电影打光`,
        });
      } else if (action === "multiAngle") {
        created = createNode("multiAngle", nextX, nextY, {
          title: `${node.title} · 多角度机位`,
        });
      } else if (action === "imgEdit") {
        created = createNode("image", nextX, nextY, {
          title: `${node.title} · 元素编辑`,
          data: { imageMode: "图生图", prompt: node.data.prompt || "保留主体结构，精修画面元素与细节" },
        });
      } else if (action === "imgUpscale") {
        created = createNode("image", nextX, nextY, {
          title: `${node.title} · 4K高清增强`,
          data: {
            imageMode: "图生图",
            resolution: "4K",
            prompt: `${node.data.prompt || ""}，超高清4K细节增强，锐利材质纹理，电影级画质`,
          },
        });
      } else if (action === "panorama") {
        created = createNode("image", nextX, nextY, {
          title: `${node.title} · 720°全景图`,
          data: {
            imageMode: "图生图",
            aspectRatio: "2.35:1",
            prompt: `基于参考场景扩展生成 360/720 度等距圆柱投影电影级全景图：${node.data.prompt || ""}`,
          },
        });
      } else if (action === "reshoot" || action === "upscale" || action === "mocap") {
        edgeType = "video";
        fromPort = "out-video";
        const labelMap = {
          reshoot: "片段重拍",
          upscale: "高清重制",
          mocap: "深度动作捕捉",
        };
        const suffixMap = {
          reshoot: "保持角色与场景连贯，优化表演与电影运镜重新拍摄",
          upscale: "4K超清画质重制，锐化细节与光影层次",
          mocap: "精准保持参考视频人物动作轨迹与节奏，进行角色动作驱动演绎",
        };
        created = createNode("video", nextX, nextY, {
          title: `${node.title} · ${labelMap[action]}`,
          data: {
            prompt: `${node.data.prompt || ""}，${suffixMap[action]}`,
            duration: node.data.duration || 5,
            firstFrameUrl: node.data.generatedPoster || node.data.lastFrameUrl,
          },
        });
      }

      if (created) {
        setProject((cur) => ({
          ...cur,
          nodes: [...cur.nodes, created!],
          edges: [
            ...cur.edges,
            {
              id: nextId("e"),
              sourceId: node.id,
              sourcePortId: fromPort,
              targetId: created!.id,
              targetPortId: toPort,
              type: edgeType,
            },
          ],
        }));
        setSelectedIds([created.id]);
        showToast(`已派生「${created.title}」并自动连线`);
      }
    },
    [
      handleExtendVideoLastFrame,
      handleSaveToAsset,
      handleSplitGridImage,
      pushHistory,
      showToast,
    ]
  );

  // 仿 LibTV 文本节点快捷入口（文生视频 / 反推提示词 / 文字生音乐）
  const handleQuickDeriveFromText = useCallback(
    async (textNode: CanvasNode, target: "video" | "audio" | "reverse") => {
      if (target === "reverse") {
        try {
          const res = await apiClient.reversePrompt(textNode.data.prompt || textNode.title);
          updateNodeData(textNode.id, { prompt: res.text, lastError: undefined });
          updateNode(textNode.id, { status: "done" });
          showToast(`已通过 ${res.model} 反推生成电影级提示词`);
        } catch (err) {
          showToast(`反推失败：${err instanceof Error ? err.message : "请先配置对话模型"}`);
        }
        return;
      }
      pushHistory(projectRef.current);
      const pos = findNonOverlappingPos(
        textNode.x + textNode.width + 90,
        textNode.y,
        340,
        340,
        projectRef.current.nodes
      );
      const nextNode = createNode(target, pos.x, pos.y, {
        title: target === "video" ? "文生视频镜头" : "文字生音乐 · BGM",
        data:
          target === "video"
            ? { prompt: textNode.data.prompt || "", videoMode: "文生视频" }
            : { audioText: textNode.data.prompt || "", audioMode: "背景音乐" },
      });
      setProject((cur) => ({
        ...cur,
        nodes: [...cur.nodes, nextNode],
        edges: [
          ...cur.edges,
          {
            id: nextId("e"),
            sourceId: textNode.id,
            sourcePortId: "out-text",
            targetId: nextNode.id,
            targetPortId: "in-text",
            type: "text",
          },
        ],
      }));
      setSelectedIds([nextNode.id]);
      showToast(`已从文本节点派生「${nextNode.title}」`);
    },
    [pushHistory, showToast, updateNode, updateNodeData]
  );

  // 方案 A1：节点左右 + 快捷添加上下游节点并自动连线
  const handleQuickAddAround = useCallback(
    (e: React.MouseEvent, node: CanvasNode, side: "left" | "right") => {
      if (side === "right") {
        const outPort = node.outputs[0];
        if (!outPort) return;
        setQuickPalette({
          screenX: e.clientX + 12,
          screenY: e.clientY - 40,
          worldX: node.x + node.width + 96,
          worldY: node.y,
          filterType: outPort.type,
          direction: "downstream",
          fromPort: { nodeId: node.id, portId: outPort.id, type: outPort.type },
        });
      } else {
        const inPort = node.inputs[0];
        if (!inPort) return;
        setQuickPalette({
          screenX: e.clientX - 280,
          screenY: e.clientY - 40,
          worldX: node.x - 400,
          worldY: node.y,
          filterType: inPort.type,
          direction: "upstream",
          connectTo: { nodeId: node.id, portId: inPort.id, type: inPort.type },
        });
      }
      setQuickSearch("");
    },
    []
  );

  // 仿 LibTV 节点下方上下文指令框一键生成（直接驱动当前选中的节点，不再另起炉灶新建节点）
  const handleOmnibarGenerate = useCallback(
    async (payload: OmnibarGeneratePayload) => {
      const targetNode = projectRef.current.nodes.find((n) => n.id === payload.targetNodeId);
      if (!targetNode) return;

      if (payload.mode === "text-node") {
        runSingleNode(targetNode.id, { force: true });
        return;
      }

      // 将指令框中补充的参考图自动连线到当前选中节点
      if (payload.references.length > 0) {
        pushHistory(projectRef.current);
        const curNodes = projectRef.current.nodes;
        const curEdges = projectRef.current.edges;
        const newNodes: CanvasNode[] = [];
        const newEdges: CanvasEdge[] = [];

        payload.references.forEach((ref, i) => {
          const targetPortId =
            i === 1 && targetNode.kind === "video" ? "in-tail-image" : "in-image";
          if (ref.sourceNodeId && curNodes.some((n) => n.id === ref.sourceNodeId)) {
            const exists = curEdges.some(
              (e) => e.sourceId === ref.sourceNodeId && e.targetId === targetNode.id
            );
            if (!exists) {
              newEdges.push({
                id: nextId("e"),
                sourceId: ref.sourceNodeId,
                sourcePortId: "out-image",
                targetId: targetNode.id,
                targetPortId,
                type: "image",
              });
            }
          } else {
            const pos = findNonOverlappingPos(
              targetNode.x - 360,
              targetNode.y + i * 290,
              290,
              270,
              [...curNodes, ...newNodes]
            );
            const refNode = createNode("asset", pos.x, pos.y, {
              title: `参考图 ${i + 1} · ${ref.label.slice(0, 12)}`,
              status: "done",
              data: { uploadedUrl: ref.url, generatedImages: [ref.url], activeImageIndex: 0 },
            });
            newNodes.push(refNode);
            newEdges.push({
              id: nextId("e"),
              sourceId: refNode.id,
              sourcePortId: "out-image",
              targetId: targetNode.id,
              targetPortId,
              type: "image",
            });
          }
        });

        if (newNodes.length > 0 || newEdges.length > 0) {
          setProject((cur) => ({
            ...cur,
            nodes: [...cur.nodes, ...newNodes],
            edges: [...cur.edges, ...newEdges],
          }));
        }
      }

      updateNodeData(targetNode.id, {
        prompt: payload.prompt,
        model: payload.model || undefined,
        aspectRatio: payload.aspectRatio,
        resolution: payload.resolution,
        duration: payload.duration,
        batchCount: payload.batchCount,
        firstFrameUrl: payload.references[0]?.url || targetNode.data.firstFrameUrl,
        tailFrameUrl:
          payload.references.length >= 2 ? payload.references[1]?.url : targetNode.data.tailFrameUrl,
      });
      showToast(`已启动「${targetNode.title}」真实模型生成`);
      window.setTimeout(() => runSingleNode(targetNode.id, { force: true }), 80);
    },
    [pushHistory, runSingleNode, showToast, updateNodeData]
  );

  // 框选封装可复用工作流模板（借鉴 BeefTV reusable-workflow）
  const handleSaveSelectionAsWorkflow = useCallback(async () => {
    const cur = projectRef.current;
    const picked =
      selectedIds.length > 0
        ? cur.nodes.filter((n) => selectedIds.includes(n.id))
        : cur.nodes;
    if (picked.length === 0) {
      showToast("画布为空，请先选中或添加节点");
      return;
    }
    const pickedSet = new Set(picked.map((n) => n.id));
    const minX = Math.min(...picked.map((n) => n.x));
    const minY = Math.min(...picked.map((n) => n.y));
    const normNodes = picked.map((n) => ({ ...n, x: n.x - minX, y: n.y - minY }));
    const normEdges = cur.edges.filter(
      (e) => pickedSet.has(e.sourceId) && pickedSet.has(e.targetId)
    );
    const wf: ReusableWorkflowTemplate = {
      id: nextId("wf"),
      name: `${cur.name} · 封装流程 (${normNodes.length}节点)`,
      description: `包含 ${normNodes.map((n) => n.title).slice(0, 3).join(" → ")}`,
      createdAt: Date.now(),
      nodes: normNodes,
      edges: normEdges,
    };
    try {
      const res = await apiClient.saveWorkflow(wf);
      setCustomWorkflows(res.workflows);
    } catch {
      setCustomWorkflows((prev) => [wf, ...prev]);
    }
    setLeftDrawer("templates");
    showToast(`已将 ${normNodes.length} 个节点封装为可复用工作流模板`);
  }, [selectedIds, showToast]);

  // 将自定义工作流实例化插入到画布
  const handleInsertCustomWorkflow = useCallback(
    (wf: ReusableWorkflowTemplate) => {
      pushHistory(projectRef.current);
      const baseX = 120;
      const baseY =
        projectRef.current.nodes.length > 0
          ? Math.max(...projectRef.current.nodes.map((n) => n.y + n.height)) + 80
          : 100;
      const idMap = new Map<string, string>();
      const newNodes = wf.nodes.map((n) => {
        const nid = nextId(n.kind);
        idMap.set(n.id, nid);
        return {
          ...n,
          id: nid,
          x: baseX + n.x,
          y: baseY + n.y,
          status: "idle" as const,
          data: { ...n.data, cacheFingerprint: undefined },
        };
      });
      const newEdges = wf.edges
        .filter((e) => idMap.has(e.sourceId) && idMap.has(e.targetId))
        .map((e) => ({
          ...e,
          id: nextId("e"),
          sourceId: idMap.get(e.sourceId)!,
          targetId: idMap.get(e.targetId)!,
        }));
      setProject((cur) => ({
        ...cur,
        nodes: [...cur.nodes, ...newNodes],
        edges: [...cur.edges, ...newEdges],
      }));
      setSelectedIds(newNodes.map((n) => n.id));
      showToast(`已插入自定义工作流实例「${wf.name}」`);
    },
    [pushHistory, showToast]
  );

  // 执行 Agent 规划的方案卡片（借鉴 BeefTV 先规划后确认执行）
  const handleExecuteAgentPlan = useCallback(
    (messageId: string, plan: AgentPlan) => {
      pushHistory(projectRef.current);
      const baseX =
        projectRef.current.nodes.length > 0
          ? Math.min(...projectRef.current.nodes.map((n) => n.x))
          : 80;
      const baseY =
        projectRef.current.nodes.length > 0
          ? Math.max(...projectRef.current.nodes.map((n) => n.y + n.height)) + 90
          : 100;

      const tempToReal = new Map<string, CanvasNode>();
      const newNodes: CanvasNode[] = [];
      const newEdges: CanvasEdge[] = [];
      let colIdx = 0;

      for (const op of plan.operations) {
        if (op.type === "create_node") {
          const safeKind: NodeKind = NODE_BLUEPRINTS[op.kind] ? op.kind : "image";
          const created = createNode(
            safeKind,
            op.x ?? baseX + colIdx * 400,
            op.y ?? baseY,
            {
              title: op.title || NODE_BLUEPRINTS[safeKind].title,
              data: op.data,
            }
          );
          tempToReal.set(op.tempId, created);
          newNodes.push(created);
          colIdx += 1;
        }
      }

      for (const op of plan.operations) {
        if (op.type === "connect") {
          const src = tempToReal.get(op.fromTempId);
          const tgt = tempToReal.get(op.toTempId);
          if (src && tgt) {
            const sPort =
              src.outputs.find((p) => p.type === op.portType) || src.outputs[0];
            const tPort =
              tgt.inputs.find((p) => p.type === op.portType) || tgt.inputs[0];
            if (sPort && tPort) {
              newEdges.push({
                id: nextId("e"),
                sourceId: src.id,
                sourcePortId: sPort.id,
                targetId: tgt.id,
                targetPortId: tPort.id,
                type: sPort.type,
              });
            }
          }
        }
      }

      setProject((cur) => ({
        ...cur,
        nodes: [...cur.nodes, ...newNodes],
        edges: [...cur.edges, ...newEdges],
      }));
      setAgentMessages((prev) =>
        prev.map((m) =>
          m.id === messageId && m.plan ? { ...m, plan: { ...m.plan, executed: true } } : m
        )
      );
      window.setTimeout(() => handleFitView(), 120);
      showToast(`已按方案搭建 ${newNodes.length} 个节点与 ${newEdges.length} 条连线`);
    },
    [handleFitView, pushHistory, showToast]
  );

  // AI Agent Command Executor — 严格调用真实 LLM /api/agent，未配置 API Key 时明确提示引导设置
  const handleRunAgentCommand = useCallback(
    async (prompt: string) => {
      const userMsg: AgentMessage = {
        id: nextId("msg"),
        role: "user",
        content: prompt,
        timestamp: Date.now(),
      };
      setAgentMessages((prev) => [...prev, userMsg]);
      setAgentBusy(true);

      const canvasSummary = projectRef.current.nodes
        .map((n) => `[${n.kind}] ${n.title} (status=${n.status})`)
        .join("\n");

      try {
        const res = await apiClient.runAgent(prompt, canvasSummary || "画布为空");
        setAgentMessages((prev) => [
          ...prev,
          {
            id: nextId("msg"),
            role: "assistant",
            content: res.reply,
            plan: res.plan || undefined,
            timestamp: Date.now(),
          },
        ]);
      } catch (err) {
        const raw = err instanceof Error ? err.message : "Agent 调用失败";
        const msg =
          raw === "NO_PROVIDER_CONFIGURED"
            ? "尚未配置对话模型 API Key。请点击顶栏右上角齿轮「设置」添加 OpenAI / Gemini / Anthropic 渠道后重试。"
            : `AI 导演助手调用失败：${raw}`;
        setAgentMessages((prev) => [
          ...prev,
          {
            id: nextId("msg"),
            role: "assistant",
            content: msg,
            timestamp: Date.now(),
          },
        ]);
        showToast(msg);
      } finally {
        setAgentBusy(false);
      }
    },
    [showToast]
  );

  // Keyboard shortcuts (LibTV + MOMO-Canvas unified keyboard workflow)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Control" || e.key === "Meta") {
        ctrlPressedRef.current = true;
      }
      const target = e.target as HTMLElement;
      const isInput =
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable;

      if (e.code === "Space" && !isInput) {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      // 全局快捷键：画布缩放、Ctrl+F 搜索节点、Ctrl+K Spotlight
      if (e.metaKey || e.ctrlKey) {
        if (e.key === "=" || e.key === "+") {
          e.preventDefault();
          setProject((cur) => ({
            ...cur,
            viewport: { ...cur.viewport, zoom: Math.min(2.4, cur.viewport.zoom * 1.15) },
          }));
          return;
        }
        if (e.key === "-" || e.key === "_") {
          e.preventDefault();
          setProject((cur) => ({
            ...cur,
            viewport: { ...cur.viewport, zoom: Math.max(0.2, cur.viewport.zoom / 1.15) },
          }));
          return;
        }
        if (e.key === "0") {
          e.preventDefault();
          setProject((cur) => ({
            ...cur,
            viewport: { ...cur.viewport, zoom: 1 },
          }));
          return;
        }
        if (e.key.toLowerCase() === "f") {
          e.preventDefault();
          setSpotlightOpen(false);
          setSlashMenuOpen(false);
          setNodeSearchOpen(true);
          setNodeSearchQuery("");
          setNodeSearchIdx(0);
          return;
        }
        if (e.key.toLowerCase() === "k") {
          e.preventDefault();
          setNodeSearchOpen(false);
          setSlashMenuOpen(false);
          setSpotlightOpen((v) => !v);
          setSpotlightQuery("");
          setSpotlightIdx(0);
          return;
        }
      }

      if (e.key === "Escape") {
        setContextMenu(null);
        setQuickPalette(null);
        setConnecting(null);
        setWireHoverNodeId(null);
        setProximityTarget(null);
        setShortcutsOpen(false);
        setSettingsOpen(false);
        setLightbox(null);
        setNodeSearchOpen(false);
        setSpotlightOpen(false);
        setSlashMenuOpen(false);
        setZoomMenuOpen(false);
        setImmersiveMode(false);
        setExpandedOmnibarNodeId(null);
        return;
      }

      // 画布级快捷键（「/」魔法菜单与 Cmd/Ctrl 组合键）在输入框聚焦时也要生效：
      // 标题输入框聚焦时按「/」会把字符敲进标题、Cmd+A 会被输入框吞掉（见 06-slash-magic 验证），
      // 其余按键（打字、退格、Tab、单字母）仍交由输入框处理。
      const isCanvasShortcut =
        e.key === "/" ||
        ((e.metaKey || e.ctrlKey) &&
          ["a", "z", "y", "d", "c", "v", "g"].includes(e.key.toLowerCase()));
      if (isInput && !isCanvasShortcut) return;

      if (e.key === "Tab") {
        e.preventDefault();
        setImmersiveMode((v) => !v);
        return;
      }

      if (e.key === "/") {
        e.preventDefault();
        if (selectedIds.length === 1) {
          setSlashMenuOpen(true);
          setSlashQuery("");
          setSlashIdx(0);
        } else {
          setSpotlightOpen(true);
          setSpotlightQuery("");
          setSpotlightIdx(0);
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a") {
        e.preventDefault();
        setSelectedIds(projectRef.current.nodes.map((n) => n.id));
        showToast(`已全选 ${projectRef.current.nodes.length} 个节点`);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        duplicateNodes(selectedIds);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "c") {
        if (selectedIds.length > 0) {
          copyNodesToClipboard(selectedIds);
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "v") {
        // 若本地节点剪贴板有内容则优先粘贴节点（否则交由全局 paste 事件检查图片剪贴板）
        if (pasteFromClipboard()) {
          e.preventDefault();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "g") {
        e.preventDefault();
        groupSelectionIntoFrame();
      } else if (e.key === "Backspace" || e.key === "Delete") {
        if (selectedEdgeId) {
          pushHistory(projectRef.current);
          setProject((cur) => ({
            ...cur,
            edges: cur.edges.filter((edge) => edge.id !== selectedEdgeId),
          }));
          setSelectedEdgeId(null);
        } else if (selectedIds.length > 0) {
          deleteNodes(selectedIds);
        }
      } else if (e.shiftKey && (e.key === "@" || e.code === "Digit2")) {
        e.preventDefault();
        handleZoomToSelection();
      } else if (e.key.toLowerCase() === "a" && selectedIds.length >= 2) {
        e.preventDefault();
        const picked = projectRef.current.nodes.filter((n) => selectedIds.includes(n.id));
        const spanX = Math.max(...picked.map((n) => n.x)) - Math.min(...picked.map((n) => n.x));
        const spanY = Math.max(...picked.map((n) => n.y)) - Math.min(...picked.map((n) => n.y));
        alignSelectedNodes(spanX >= spanY ? "top" : "left");
        showToast(spanX >= spanY ? "已快速顶对齐选中节点 (A)" : "已快速左对齐选中节点 (A)");
      } else if (e.key.toLowerCase() === "v") {
        setToolMode("select");
      } else if (e.key.toLowerCase() === "h") {
        setToolMode("pan");
      } else if (e.key.toLowerCase() === "f") {
        handleFitView();
      } else if (e.key === "1") {
        // 数字键 1：循环缩放预设 50% -> 100% -> 适应画布（与底部缩放下拉一致）
        e.preventDefault();
        const z = projectRef.current.viewport.zoom;
        if (Math.abs(z - 0.5) < 0.04) {
          setProject((cur) => ({ ...cur, viewport: { ...cur.viewport, zoom: 1 } }));
          showToast("缩放 100%");
        } else if (Math.abs(z - 1) < 0.04) {
          handleFitView();
        } else {
          setProject((cur) => ({ ...cur, viewport: { ...cur.viewport, zoom: 0.5 } }));
          showToast("缩放 50%");
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpacePressed(false);
      if (e.key === "Control" || e.key === "Meta") ctrlPressedRef.current = false;
    };
    const onBlur = () => {
      setSpacePressed(false);
      ctrlPressedRef.current = false;
    };

    const onGlobalPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (isInput) return;

      const items = Array.from(e.clipboardData?.items || []);
      const mediaFiles = items
        .filter((it) => it.kind === "file" && it.type.startsWith("image/"))
        .map((it) => it.getAsFile())
        .filter((f): f is File => Boolean(f));
      if (mediaFiles.length > 0) {
        e.preventDefault();
        const rect = viewportRef.current?.getBoundingClientRect();
        const w = screenToWorld(
          rect ? rect.left + rect.width * 0.5 : 500,
          rect ? rect.top + rect.height * 0.45 : 300
        );
        void handleImportLocalFiles(mediaFiles, w.x - 165, w.y - 160);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    window.addEventListener("paste", onGlobalPaste);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("paste", onGlobalPaste);
    };
  }, [
    selectedIds,
    selectedEdgeId,
    handleUndo,
    handleRedo,
    duplicateNodes,
    copyNodesToClipboard,
    pasteFromClipboard,
    deleteNodes,
    groupSelectionIntoFrame,
    alignSelectedNodes,
    handleFitView,
    handleZoomToSelection,
    handleImportLocalFiles,
    screenToWorld,
    pushHistory,
    showToast,
  ]);

  // Native non-passive Wheel Zoom & Pan (彻底阻止 Chrome/Edge Ctrl+滚轮整页缩放)
  useEffect(() => {
    const onNativeWheel = (e: WheelEvent) => {
      const vp = viewportRef.current;
      if (!vp) return;
      const rect = vp.getBoundingClientRect();
      const insideViewport =
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom;

      // 只要按下 Ctrl/Cmd + 滚轮，全局阻止浏览器整页缩放；鼠标在画布内则以鼠标为中心缩放画布
      if (e.ctrlKey || e.metaKey || ctrlPressedRef.current) {
        e.preventDefault();
        if (!insideViewport) return;

        // 兼容触控板细粒度 deltaY 与鼠标滚轮步进
        const clampedDelta = Math.max(-120, Math.min(120, e.deltaY));
        const factor = Math.exp(-clampedDelta * 0.0022);
        setProject((cur) => {
          const nextZoom = Math.min(2.4, Math.max(0.2, cur.viewport.zoom * factor));
          const mx = e.clientX - rect.left;
          const my = e.clientY - rect.top;
          const wx = (mx - cur.viewport.x) / cur.viewport.zoom;
          const wy = (my - cur.viewport.y) / cur.viewport.zoom;
          return {
            ...cur,
            viewport: {
              x: mx - wx * nextZoom,
              y: my - wy * nextZoom,
              zoom: nextZoom,
            },
          };
        });
        return;
      }

      if (!insideViewport) return;

      // 若鼠标位于节点内部可滚动文本框/列表上，保留其自身滚动
      // 注意：event.target 可能是 window/document/文本节点等非 Element，直接调 closest 会抛错并让整段平移静默失效
      const target = e.target as EventTarget | null;
      if (target && typeof (target as Element).closest === "function") {
        const scrollable = (target as Element).closest(
          "textarea, [data-scrollable], .overflow-y-auto"
        );
        if (scrollable && scrollable !== vp) {
          const el = scrollable as HTMLElement;
          if (el.scrollHeight > el.clientHeight + 2) {
            return;
          }
        }
      }

      e.preventDefault();
      const rawDx = e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX;
      const rawDy = e.shiftKey && e.deltaX === 0 ? 0 : e.deltaY;
      // 触控板细粒度滚动做限幅，避免一划把画布甩到几十万像素外
      const dx = Math.max(-160, Math.min(160, rawDx));
      const dy = Math.max(-160, Math.min(160, rawDy));
      setProject((cur) => ({
        ...cur,
        viewport: {
          ...cur.viewport,
          x: Math.max(-1_000_000, Math.min(1_000_000, cur.viewport.x - dx)),
          y: Math.max(-1_000_000, Math.min(1_000_000, cur.viewport.y - dy)),
        },
      }));
    };

    window.addEventListener("wheel", onNativeWheel, { passive: false });
    return () => window.removeEventListener("wheel", onNativeWheel);
  }, []);

  // Dragging canvas background (Pan or Marquee Selection)
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) return;
    setContextMenu(null);
    setQuickPalette(null);
    setSelectedEdgeId(null);
    setZoomMenuOpen(false);
    setExpandedOmnibarNodeId(null);

    const isPanning = toolMode === "pan" || spacePressed || e.button === 1;
    if (isPanning) {
      e.preventDefault(); // 阻止 Windows 浏览器中键自动滚屏圆圈
      const startX = e.clientX;
      const startY = e.clientY;
      const origVp = { ...projectRef.current.viewport };
      setIsInteractingCanvas(true);

      const onMove = (ev: PointerEvent) => {
        setProject((cur) => ({
          ...cur,
          viewport: {
            ...cur.viewport,
            x: origVp.x + (ev.clientX - startX),
            y: origVp.y + (ev.clientY - startY),
          },
        }));
      };
      const onUp = () => {
        setIsInteractingCanvas(false);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      return;
    }

    // Marquee selection
    setSelectedIds([]);
    const startWorld = screenToWorld(e.clientX, e.clientY);
    setMarquee({ x1: startWorld.x, y1: startWorld.y, x2: startWorld.x, y2: startWorld.y });
    setIsInteractingCanvas(true);

    const onMove = (ev: PointerEvent) => {
      const curW = screenToWorld(ev.clientX, ev.clientY);
      setMarquee((m) => (m ? { ...m, x2: curW.x, y2: curW.y } : null));
      const minX = Math.min(startWorld.x, curW.x);
      const maxX = Math.max(startWorld.x, curW.x);
      const minY = Math.min(startWorld.y, curW.y);
      const maxY = Math.max(startWorld.y, curW.y);
      const hit = projectRef.current.nodes
        .filter(
          (n) =>
            n.x + n.width >= minX &&
            n.x <= maxX &&
            n.y + n.height >= minY &&
            n.y <= maxY
        )
        .map((n) => n.id);
      setSelectedIds(hit);
    };

    const onUp = () => {
      setMarquee(null);
      setIsInteractingCanvas(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Dragging one or multiple nodes (with magnetic snap alignment, MOMO proximity auto-connect & Frame child movement)
  const handleNodePointerDown = (e: React.PointerEvent, nodeId: string) => {
    if (e.button !== 0 || toolMode === "pan" || spacePressed) return;
    e.stopPropagation();
    setContextMenu(null);
    setQuickPalette(null);
    setSelectedEdgeId(null);
    setZoomMenuOpen(false);
    setExpandedOmnibarNodeId(null);

    const clickedNode = projectRef.current.nodes.find((n) => n.id === nodeId);
    if (!clickedNode) return;

    let dragIds: string[];
    if (e.shiftKey) {
      dragIds = selectedIds.includes(nodeId)
        ? selectedIds.filter((id) => id !== nodeId)
        : [...selectedIds, nodeId];
      setSelectedIds(dragIds);
    } else if (selectedIds.includes(nodeId)) {
      dragIds = selectedIds;
    } else {
      dragIds = [nodeId];
      setSelectedIds([nodeId]);
    }

    if (clickedNode.locked) return;

    // 按住 Alt + 拖动节点时，原地快速复制并直接拖拽新副本
    let activePrimaryId = nodeId;
    if (e.altKey && clickedNode.kind !== "frame") {
      pushHistory(projectRef.current);
      const idMap = new Map<string, string>();
      const originals = projectRef.current.nodes.filter(
        (n) => dragIds.includes(n.id) && !n.locked
      );
      const copies = originals.map((n) => {
        const copyId = nextId(n.kind);
        idMap.set(n.id, copyId);
        return {
          ...n,
          id: copyId,
          title: `${n.title} 副本`,
          status: "idle" as const,
          progress: undefined,
          data: {
            ...n.data,
            cacheFingerprint: undefined,
            lastError: undefined,
          },
        };
      });
      const copiedEdges = projectRef.current.edges
        .filter((edge) => idMap.has(edge.sourceId) && idMap.has(edge.targetId))
        .map((edge) => ({
          ...edge,
          id: nextId("edge"),
          sourceId: idMap.get(edge.sourceId)!,
          targetId: idMap.get(edge.targetId)!,
        }));
      const nextProj = {
        ...projectRef.current,
        nodes: [...projectRef.current.nodes, ...copies],
        edges: [...projectRef.current.edges, ...copiedEdges],
      };
      projectRef.current = nextProj;
      setProject(nextProj);
      dragIds = copies.map((c) => c.id);
      activePrimaryId = idMap.get(nodeId) || dragIds[0];
      setSelectedIds(dragIds);
    }

    // If dragging a Frame, also include enclosed nodes
    if (clickedNode.kind === "frame") {
      const enclosed = projectRef.current.nodes
        .filter(
          (n) =>
            n.id !== clickedNode.id &&
            n.x >= clickedNode.x &&
            n.y >= clickedNode.y &&
            n.x + n.width <= clickedNode.x + clickedNode.width &&
            n.y + n.height <= clickedNode.y + clickedNode.height
        )
        .map((n) => n.id);
      dragIds = [...new Set([...dragIds, ...enclosed])];
    }

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const initialPositions = new Map<string, { x: number; y: number }>();
    projectRef.current.nodes.forEach((n) => {
      if (dragIds.includes(n.id) && !n.locked) {
        initialPositions.set(n.id, { x: n.x, y: n.y });
      }
    });

    let moved = false;
    let latestProximity: ProximityCandidate | null = null;

    const onMove = (ev: PointerEvent) => {
      const zoom = projectRef.current.viewport.zoom;
      let dx = (ev.clientX - startClientX) / zoom;
      let dy = (ev.clientY - startClientY) / zoom;

      if (!moved && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
        moved = true;
        setIsInteractingCanvas(true);
        pushHistory(projectRef.current);
      }

      // Magnetic snap for primary node
      const origPrimary = initialPositions.get(activePrimaryId);
      let snapX: number | undefined;
      let snapY: number | undefined;
      if (snapEnabled && origPrimary && dragIds.length === 1) {
        const candX = origPrimary.x + dx;
        const candY = origPrimary.y + dy;
        const threshold = 9;
        for (const other of projectRef.current.nodes) {
          if (other.id === activePrimaryId) continue;
          if (Math.abs(other.x - candX) < threshold) {
            dx = other.x - origPrimary.x;
            snapX = other.x;
          }
          if (Math.abs(other.y - candY) < threshold) {
            dy = other.y - origPrimary.y;
            snapY = other.y;
          }
        }
      }
      setSnapGuides({ x: snapX, y: snapY });

      // MOMO 风格贴近自动连线检测（单节点拖动时实时预告）
      if (moved && origPrimary && dragIds.length === 1) {
        const activeNode = projectRef.current.nodes.find((n) => n.id === activePrimaryId);
        if (activeNode) {
          const prox = findProximityCandidate(
            activeNode,
            Math.round(origPrimary.x + dx),
            Math.round(origPrimary.y + dy),
            projectRef.current.nodes,
            projectRef.current.edges
          );
          latestProximity = prox;
          setProximityTarget(prox);
        }
      }

      setProject((cur) => ({
        ...cur,
        nodes: cur.nodes.map((n) => {
          const init = initialPositions.get(n.id);
          if (!init) return n;
          return { ...n, x: Math.round(init.x + dx), y: Math.round(init.y + dy) };
        }),
      }));
    };

    const onUp = () => {
      setSnapGuides({});
      setIsInteractingCanvas(false);
      setProximityTarget(null);
      if (latestProximity) {
        const p = latestProximity;
        setProject((cur) => {
          const exists = cur.edges.some(
            (edge) =>
              edge.sourceId === p.sourceId &&
              edge.sourcePortId === p.sourcePortId &&
              edge.targetId === p.targetId &&
              edge.targetPortId === p.targetPortId
          );
          if (exists || wouldCreateCycle(cur.edges, p.sourceId, p.targetId)) return cur;
          return {
            ...cur,
            edges: [
              ...cur.edges,
              {
                id: nextId("edge"),
                sourceId: p.sourceId,
                sourcePortId: p.sourcePortId,
                targetId: p.targetId,
                targetPortId: p.targetPortId,
                type: p.type,
              },
            ],
          };
        });
        showToast("贴近自动连线成功");
      }
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Dragging wire from a port (MOMO-style strong snap to target node body + bidirectional empty-drop quick palette)
  const handlePortPointerDown = (
    e: React.PointerEvent,
    nodeId: string,
    port: NodePort,
    dir: "out" | "in"
  ) => {
    e.stopPropagation();
    const world = screenToWorld(e.clientX, e.clientY);
    const initial: ConnectingState = {
      nodeId,
      portId: port.id,
      type: port.type,
      dir,
      cursorX: world.x,
      cursorY: world.y,
    };
    setConnecting(initial);
    setIsInteractingCanvas(true);

    const resolveTargetNodeOnBody = (clientX: number, clientY: number) => {
      const el = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
      const cardEl = el?.closest("[data-node-id]") as HTMLElement | null;
      const hitId = cardEl?.getAttribute("data-node-id");
      if (!hitId || hitId === nodeId) return null;
      const hitNode = projectRef.current.nodes.find((n) => n.id === hitId);
      const fromNode = projectRef.current.nodes.find((n) => n.id === nodeId);
      if (!hitNode || !fromNode) return null;
      const pair =
        dir === "out"
          ? findBestPortPair(fromNode, hitNode, projectRef.current.edges, port, undefined)
          : findBestPortPair(hitNode, fromNode, projectRef.current.edges, undefined, port);
      if (!pair) return null;
      return {
        hitNode,
        sourceId: dir === "out" ? fromNode.id : hitNode.id,
        sourcePortId: pair.sourcePort.id,
        targetId: dir === "out" ? hitNode.id : fromNode.id,
        targetPortId: pair.targetPort.id,
        type: pair.type,
      };
    };

    const onMove = (ev: PointerEvent) => {
      const w = screenToWorld(ev.clientX, ev.clientY);
      setConnecting((c) => (c ? { ...c, cursorX: w.x, cursorY: w.y } : null));
      const snap = resolveTargetNodeOnBody(ev.clientX, ev.clientY);
      setWireHoverNodeId(snap ? snap.hitNode.id : null);
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setWireHoverNodeId(null);
      setIsInteractingCanvas(false);

      const el = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
      const isOnPort = el?.getAttribute("aria-label")?.includes("端口");

      if (!isOnPort) {
        // 1) MOMO 强吸附：松手落在任意兼容节点本体上即自动接匹配端口
        const snap = resolveTargetNodeOnBody(ev.clientX, ev.clientY);
        if (snap) {
          pushHistory(projectRef.current);
          setProject((cur) => ({
            ...cur,
            edges: [
              ...cur.edges,
              {
                id: nextId("edge"),
                sourceId: snap.sourceId,
                sourcePortId: snap.sourcePortId,
                targetId: snap.targetId,
                targetPortId: snap.targetPortId,
                type: snap.type,
              },
            ],
          }));
          showToast(`已自动吸附连线至「${snap.hitNode.title}」`);
          setConnecting(null);
          return;
        }

        // 2) 落在画布空白处：双向支持输出口（建下游）和输入口（建上游）快速节点面板
        const w = screenToWorld(ev.clientX, ev.clientY);
        if (dir === "out") {
          setQuickPalette({
            screenX: ev.clientX,
            screenY: ev.clientY,
            worldX: w.x,
            worldY: w.y,
            filterType: port.type,
            direction: "downstream",
            fromPort: { nodeId, portId: port.id, type: port.type },
          });
          setQuickSearch("");
          setQuickPaletteIdx(0);
        } else {
          setQuickPalette({
            screenX: ev.clientX,
            screenY: ev.clientY,
            worldX: w.x - 320,
            worldY: w.y,
            filterType: port.type,
            direction: "upstream",
            connectTo: { nodeId, portId: port.id, type: port.type },
          });
          setQuickSearch("");
          setQuickPaletteIdx(0);
        }
      }
      setConnecting(null);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const handlePortPointerUp = (
    e: React.PointerEvent,
    targetNodeId: string,
    targetPort: NodePort,
    dir: "out" | "in"
  ) => {
    e.stopPropagation();
    setWireHoverNodeId(null);
    setIsInteractingCanvas(false);
    if (!connecting || connecting.nodeId === targetNodeId || connecting.dir === dir) {
      setConnecting(null);
      return;
    }

    const sourceId = connecting.dir === "out" ? connecting.nodeId : targetNodeId;
    const sourcePortId = connecting.dir === "out" ? connecting.portId : targetPort.id;
    const sourceType = connecting.dir === "out" ? connecting.type : targetPort.type;
    const destId = connecting.dir === "out" ? targetNodeId : connecting.nodeId;
    const destPortId = connecting.dir === "out" ? targetPort.id : connecting.portId;
    const destType = connecting.dir === "out" ? targetPort.type : connecting.type;

    if (!isPortTypeCompatible(sourceType, destType)) {
      showToast("端口数据类型不匹配，请连接到相同颜色类型的端口");
      setConnecting(null);
      return;
    }

    if (wouldCreateCycle(projectRef.current.edges, sourceId, destId)) {
      showToast("该连线会形成环形依赖，已自动拦截");
      setConnecting(null);
      return;
    }

    const exists = projectRef.current.edges.some(
      (edge) =>
        edge.sourceId === sourceId &&
        edge.sourcePortId === sourcePortId &&
        edge.targetId === destId &&
        edge.targetPortId === destPortId
    );
    if (!exists) {
      pushHistory(projectRef.current);
      setProject((cur) => ({
        ...cur,
        edges: [
          ...cur.edges,
          {
            id: nextId("edge"),
            sourceId,
            sourcePortId,
            targetId: destId,
            targetPortId: destPortId,
            type: sourceType,
          },
        ],
      }));
    }
    setConnecting(null);
  };

  // Export & Import JSON workflow
  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(project, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${project.name.replace(/\s+/g, "_")}.studiotv.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("已导出画布工作流 JSON 文件");
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (Array.isArray(parsed.nodes) && Array.isArray(parsed.edges)) {
          pushHistory(projectRef.current);
          setProject(
            sanitizeLoadedProject({
              ...parsed,
              id: nextId("proj"),
              updatedAt: Date.now(),
            })
          );
          showToast(`成功导入工作流「${parsed.name || "画布"}」`);
        }
      } catch {
        showToast("JSON 文件格式无效");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const primarySelectedNode = useMemo(() => {
    if (selectedIds.length !== 1) return null;
    return project.nodes.find((n) => n.id === selectedIds[0]) || null;
  }, [project.nodes, selectedIds]);

  const primaryUpstreamNodes = useMemo(() => {
    if (!primarySelectedNode) return [];
    return project.edges
      .filter((e) => e.targetId === primarySelectedNode.id)
      .map((e) => project.nodes.find((n) => n.id === e.sourceId))
      .filter(Boolean) as CanvasNode[];
  }, [primarySelectedNode, project.edges, project.nodes]);

  const nodeKindList = Object.values(NODE_BLUEPRINTS);

  const filteredQuickNodes = useMemo(() => {
    const q = quickSearch.trim().toLowerCase();
    return nodeKindList.filter((bp) => {
      const matchQuery =
        !q ||
        bp.title.toLowerCase().includes(q) ||
        bp.description.toLowerCase().includes(q);
      const matchPort = !quickPalette?.filterType
        ? true
        : quickPalette.direction === "upstream"
        ? bp.outputs.some(
            (p) =>
              p.type === quickPalette.filterType ||
              (p.type === "3d" && quickPalette.filterType === "image")
          )
        : bp.inputs.some(
            (p) =>
              p.type === quickPalette.filterType ||
              (quickPalette.filterType === "3d" && p.type === "image")
          );
      return matchQuery && matchPort;
    });
  }, [nodeKindList, quickSearch, quickPalette]);

  // Minimap metrics
  const minimapBounds = useMemo(() => {
    if (project.nodes.length === 0) {
      return { minX: 0, minY: 0, width: 1600, height: 900 };
    }
    const minX = Math.min(...project.nodes.map((n) => n.x)) - 120;
    const minY = Math.min(...project.nodes.map((n) => n.y)) - 120;
    const maxX = Math.max(...project.nodes.map((n) => n.x + n.width)) + 120;
    const maxY = Math.max(...project.nodes.map((n) => n.y + n.height)) + 120;
    return {
      minX,
      minY,
      width: Math.max(800, maxX - minX),
      height: Math.max(500, maxY - minY),
    };
  }, [project.nodes]);

  const renderKindIcon = (kind: NodeKind) => {
    const cls = "size-4 shrink-0";
    switch (kind) {
      case "text":
        return <Type className={cls} style={{ color: "#a78bfa" }} />;
      case "script":
        return <ScrollText className={cls} style={{ color: "#c084fc" }} />;
      case "image":
        return <ImageIcon className={cls} style={{ color: "#09caf5" }} />;
      case "video":
        return <Video className={cls} style={{ color: "#34d399" }} />;
      case "audio":
        return <Music className={cls} style={{ color: "#fbbf24" }} />;
      case "threeD":
        return <Box className={cls} style={{ color: "#f472b6" }} />;
      case "smartEdit":
        return <Scissors className={cls} style={{ color: "#38bdf8" }} />;
      case "asset":
        return <Layers className={cls} style={{ color: "#2dd4bf" }} />;
      case "relight":
        return <Sun className={cls} style={{ color: "#f59e0b" }} />;
      case "multiAngle":
        return <Compass className={cls} style={{ color: "#06b6d4" }} />;
      case "comfy":
        return <Cpu className={cls} style={{ color: "#10b981" }} />;
      case "frame":
        return <Frame className={cls} style={{ color: "#09caf5" }} />;
      case "note":
        return <StickyNote className={cls} style={{ color: "#fbbf24" }} />;
    }
  };

  // Spotlight 全局搜索项（同时搜索 13 类节点 + 内置与自定义工作流模板，借鉴 MOMO Ctrl+K）
  const spotlightItems = useMemo(() => {
    const q = spotlightQuery.trim().toLowerCase();
    const nodes = nodeKindList
      .filter(
        (bp) =>
          !q ||
          bp.title.toLowerCase().includes(q) ||
          bp.description.toLowerCase().includes(q) ||
          bp.kind.toLowerCase().includes(q) ||
          bp.category.toLowerCase().includes(q)
      )
      .map((bp) => ({
        id: `spot-node-${bp.kind}`,
        type: "node" as const,
        title: bp.title,
        subtitle: bp.description,
        badge: bp.category,
        kind: bp.kind,
      }));

    const customTpls = customWorkflows
      .filter((wf) => !q || wf.name.toLowerCase().includes(q) || wf.description.toLowerCase().includes(q) || "模板".includes(q))
      .map((wf) => ({
        id: `spot-cwf-${wf.id}`,
        type: "customTpl" as const,
        title: wf.name,
        subtitle: wf.description,
        badge: "自定义模板",
        workflow: wf,
      }));

    const builtinTpls = WORKFLOW_TEMPLATES.filter(
      (t) =>
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.tag.toLowerCase().includes(q) ||
        "模板".includes(q)
    ).map((t) => ({
      id: `spot-tpl-${t.key}`,
      type: "builtinTpl" as const,
      title: t.name,
      subtitle: t.description,
      badge: t.tag,
      template: t,
    }));

    return q ? [...customTpls, ...builtinTpls, ...nodes] : [...nodes, ...customTpls, ...builtinTpls];
  }, [spotlightQuery, nodeKindList, customWorkflows]);

  // LibTV 特色斜杠命令（选中节点按 `/` 呼出快捷魔法动作）
  const slashMagicActions = useMemo(() => {
    if (!primarySelectedNode) return [];
    const list: Array<{ id: string; label: string; desc: string; action: FloatingActionType }> =
      primarySelectedNode.kind === "video"
        ? [
            { id: "mocap", label: "深度动作捕捉", desc: "基于视频动作轨迹派生驱动节点", action: "mocap" },
            { id: "upscale", label: "4K 高清重制", desc: "派生超清视频重制节点", action: "upscale" },
            { id: "reshoot", label: "片段重拍", desc: "沿用首帧优化表演与电影运镜", action: "reshoot" },
            { id: "lastFrame", label: "末帧续接", desc: "抽取末帧并创建下一镜头续接视频", action: "lastFrame" },
            { id: "extractFrames", label: "逐帧拉片", desc: "FFmpeg 均匀提取关键分镜帧", action: "extractFrames" },
            { id: "splitAV", label: "分离音视频", desc: "拆分为纯画面视频与独立音轨节点", action: "splitAV" },
            { id: "removeSubtitle", label: "去除字幕", desc: "FFmpeg 裁除视频底部字幕", action: "removeSubtitle" },
          ]
        : primarySelectedNode.kind === "text"
        ? [
            { id: "textPolish", label: "AI 提示词润色", desc: "调用大模型扩写为电影级视觉描述", action: "textPolish" },
            { id: "textToVideo", label: "派生文生视频", desc: "自动创建下游视频生成节点并连线", action: "textToVideo" },
            { id: "textToAudio", label: "派生音频/配乐", desc: "自动创建下游配乐或配音节点并连线", action: "textToAudio" },
          ]
        : [
            { id: "img2vid", label: "图生视频", desc: "以当前画面为首帧创建视频节点", action: "img2vid" },
            { id: "relight", label: "电影打光精修", desc: "连接交互式布光方位与色温精修节点", action: "relight" },
            { id: "multiAngle", label: "多角度机位", desc: "锁定角色一致性自由旋转水平/俯仰视角", action: "multiAngle" },
            { id: "imgEdit", label: "元素编辑", desc: "派生图生图元素精修与局部调整节点", action: "imgEdit" },
            { id: "imgUpscale", label: "4K 高清增强", desc: "提升纹理与细节锐度至 4K 质感", action: "imgUpscale" },
            { id: "splitGrid", label: "4/9 宫格切分", desc: "将宫格分镜图拆分为多个独立图像节点", action: "splitGrid" },
            { id: "panorama", label: "720° 全景扩展", desc: "将当前场景扩展为宽银幕全景画面", action: "panorama" },
            { id: "saveAsset", label: "沉淀为角色资产", desc: "保存至左侧资产库供跨镜头复用", action: "saveAsset" },
          ];
    const q = slashQuery.trim().toLowerCase();
    return q
      ? list.filter((it) => it.label.toLowerCase().includes(q) || it.desc.toLowerCase().includes(q))
      : list;
  }, [primarySelectedNode, slashQuery]);

  // Node search filtered list (for Ctrl+F keyboard nav)
  const filteredSearchNodes = useMemo(() => {
    const q = nodeSearchQuery.trim().toLowerCase();
    return project.nodes.filter((n) => {
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        (n.data.prompt || "").toLowerCase().includes(q) ||
        (n.data.synopsis || "").toLowerCase().includes(q) ||
        n.kind.toLowerCase().includes(q)
      );
    });
  }, [project.nodes, nodeSearchQuery]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0d0e12] text-[#f7f7f7]">
      {/* TOP CANVAS HEADER BAR (hidden in Tab immersive focus mode) */}
      {!immersiveMode && (
      <header className="z-40 flex h-[56px] shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#131418]/95 px-4 backdrop-blur-md">
        {/* Left: Brand + Editable Project Name + Save Status */}
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex items-center gap-2">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#09caf5] to-[#147dff] text-[#04202f] shadow-[0_2px_10px_rgba(9,202,245,0.3)]">
              <Film className="size-4 stroke-[2.5]" />
            </span>
            <span className="hidden text-[15px] font-bold italic tracking-tight text-[#f7f7f7] md:inline">
              StudioTV
            </span>
          </div>

          <span className="h-4 w-px bg-white/10" />

          <input
            type="text"
            value={project.name}
            onChange={(e) => setProject((cur) => ({ ...cur, name: e.target.value }))}
            onBlur={() => flushSaveProject(projectRef.current, false)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                (e.currentTarget as HTMLInputElement).blur();
              }
            }}
            aria-label="项目名称"
            className="w-[140px] truncate rounded-md px-2 py-1 text-[14px] font-semibold text-[#f7f7f7] transition-colors hover:bg-white/[0.06] focus:bg-white/10 focus:outline-none sm:w-[220px]"
          />

          <span className="hidden shrink-0 whitespace-nowrap rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-[2px] text-[10.5px] text-white/55 md:inline">
            {autoSaveLabel}
          </span>
        </div>

        {/* Center: Undo / Redo / Auto Layout / Group / Edge Style / Snap / Clear / Import-Export */}
        <div className="hidden shrink-0 items-center gap-0.5 whitespace-nowrap rounded-xl border border-white/[0.08] bg-[#0e0f13] p-1 lg:flex">
          <button
            type="button"
            disabled={past.length === 0}
            onClick={handleUndo}
            aria-label="撤销"
            title="撤销 (Cmd+Z)"
            className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-white/80 hover:bg-white/10 disabled:opacity-30"
          >
            <Undo2 className="size-3.5" />
          </button>
          <button
            type="button"
            disabled={future.length === 0}
            onClick={handleRedo}
            aria-label="重做"
            title="重做 (Cmd+Shift+Z)"
            className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-white/80 hover:bg-white/10 disabled:opacity-30"
          >
            <Redo2 className="size-3.5" />
          </button>
          <span className="mx-1 h-4 w-px bg-white/10" />
          <button
            type="button"
            onClick={handleAutoLayout}
            title="按拓扑顺序整理画布并重新适配分组画框"
            className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2 text-[11px] text-white/85 hover:bg-white/10"
          >
            <LayoutGrid className="size-3.5 text-[#09caf5]" />
            <span>整理画布</span>
          </button>
          <button
            type="button"
            onClick={groupSelectionIntoFrame}
            title="将选中节点编组为分组画框 (Cmd+G)"
            className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2 text-[11px] text-white/85 hover:bg-white/10"
          >
            <Frame className="size-3.5 text-[#09caf5]" />
            <span>编组</span>
          </button>
          <button
            type="button"
            onClick={() => setEdgeStyle((s) => (s === "bezier" ? "step" : "bezier"))}
            title="切换连线样式：贝塞尔曲线 / 直角折线"
            className={`inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2 text-[11px] hover:bg-white/10 ${
              edgeStyle === "step" ? "text-[#09caf5]" : "text-white/75"
            }`}
          >
            <GitBranch className="size-3.5" />
            <span>{edgeStyle === "bezier" ? "曲线" : "折线"}</span>
          </button>
          <button
            type="button"
            onClick={() => setSnapEnabled((v) => !v)}
            aria-label="磁吸对齐开关"
            title={snapEnabled ? "已开启磁吸对齐辅助线" : "已关闭磁吸对齐"}
            className={`flex size-7 cursor-pointer items-center justify-center rounded-lg hover:bg-white/10 ${
              snapEnabled ? "text-[#09caf5]" : "text-white/40"
            }`}
          >
            <Magnet className="size-3.5" />
          </button>
          <span className="mx-1 h-4 w-px bg-white/10" />
          <button
            type="button"
            onClick={handleExportJson}
            aria-label="导出工作流 JSON"
            title="导出工作流 JSON"
            className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-white/75 hover:bg-white/10 hover:text-white"
          >
            <Download className="size-3.5" />
          </button>
          <label
            title="导入工作流 JSON"
            className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-white/75 hover:bg-white/10 hover:text-white"
          >
            <Upload className="size-3.5" />
            <input aria-label="导入工作流 JSON" type="file" accept=".json" onChange={handleImportJson} className="hidden" />
          </label>
          <span className="mx-1 h-4 w-px bg-white/10" />
          <button
            type="button"
            onClick={handleClearCanvas}
            aria-label={clearConfirmArmed ? "再点一次确认清空画布" : "清空画布"}
            title={clearConfirmArmed ? "再点一次确认清空整个画布（Cmd+Z 可恢复）" : "清空画布（需点击两次确认，可撤销）"}
            className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] transition-colors ${
              clearConfirmArmed
                ? "bg-red-500/25 font-semibold text-red-300 ring-1 ring-red-400/60"
                : "text-white/50 hover:bg-red-500/15 hover:text-red-300"
            }`}
          >
            <Trash2 className="size-3.5" />
            {clearConfirmArmed && <span>确认清空?</span>}
          </button>
        </div>

        {/* Right: Spotlight + Agent Toggle + Workflow + Queue + Settings + Inspector + Run All */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setSpotlightOpen(true);
              setSpotlightQuery("");
              setSpotlightIdx(0);
            }}
            title="Spotlight 快速添加节点或工作流模板 (Cmd/Ctrl+K)"
            className="hidden h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-[11px] text-white/65 transition-colors hover:border-[#09caf5]/45 hover:text-white 2xl:inline-flex"
          >
            <Search className="size-3 text-[#09caf5]" />
            <span>快速命令</span>
            <kbd className="rounded bg-white/10 px-1 py-0.5 font-mono text-[9.5px] text-white/60">⌘K</kbd>
          </button>

          <button
            type="button"
            aria-label="打开 AI Agent 导演助手"
            onClick={() => {
              setAgentOpen((v) => !v);
              setTaskDrawerOpen(false);
              if (!agentOpen) setInspectorOpen(false);
            }}
            className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-[12px] font-medium transition-colors ${
              agentOpen
                ? "border-[#09caf5] bg-[#08b6dd26] text-[#04caf6]"
                : "border-white/12 bg-white/[0.05] text-white hover:bg-white/10"
            }`}
          >
            <Bot className="size-3.5" />
            <span className="hidden sm:inline">AI Agent</span>
          </button>

          <button
            type="button"
            onClick={handleSaveSelectionAsWorkflow}
            title="将当前选中（或全部）节点封装为可复用工作流模板"
            className="hidden h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 text-[11px] text-white/80 hover:border-[#09caf5]/50 hover:text-white xl:inline-flex"
          >
            <PackagePlus className="size-3.5 text-[#04caf6]" />
            <span>封装流程</span>
          </button>

          <button
            type="button"
            aria-label="异步任务队列"
            onClick={() => {
              setTaskDrawerOpen((v) => !v);
              setAgentOpen(false);
            }}
            title="异步任务队列与缓存状态"
            className={`relative flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border ${
              taskDrawerOpen
                ? "border-[#09caf5]/60 bg-[#08b6dd1f] text-[#04caf6]"
                : "border-white/10 bg-white/[0.04] text-white/70 hover:text-white"
            }`}
          >
            <Activity className="size-3.5" />
            {jobs.some((j) => j.status === "running") && (
              <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-[#09caf5] animate-ping" />
            )}
          </button>

          <button
            type="button"
            aria-label="模型渠道与引擎设置"
            onClick={() => setSettingsOpen(true)}
            title="配置模型 API Key / ComfyUI / FFmpeg / DAG 并发"
            className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-white/80 hover:border-[#09caf5]/60 hover:text-[#04caf6]"
          >
            <Settings className="size-3.5" />
          </button>

          <button
            type="button"
            aria-label="切换属性检查器"
            onClick={() => {
              setInspectorOpen((v) => {
                const next = !v;
                if (next) {
                  setAgentOpen(false);
                  setTaskDrawerOpen(false);
                }
                return next;
              });
            }}
            title="切换属性检查器"
            className={`hidden size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border lg:flex ${
              inspectorOpen && !agentOpen && !taskDrawerOpen
                ? "border-[#09caf5]/60 bg-[#08b6dd1f] text-[#04caf6]"
                : "border-white/10 bg-white/[0.04] text-white/70 hover:text-white"
            }`}
          >
            <SlidersHorizontal className="size-3.5" />
          </button>

          {isPipelineRunning ? (
            <button
              type="button"
              onClick={handleStopPipeline}
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-red-500 px-3 text-[12px] font-semibold text-white transition-colors hover:bg-red-400"
            >
              <Square className="size-3 fill-current" />
              <span>停止运行</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => runPipeline()}
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-gradient-to-r from-[#09caf5] to-[#26b0ff] px-2.5 text-[12px] font-semibold text-[#04202f] shadow-[0_2px_12px_rgba(9,202,245,0.32)] transition-all hover:brightness-110 sm:px-3"
            >
              <Play className="size-3.5 fill-current" />
              <span className="sm:hidden">运行</span>
              <span className="hidden sm:inline">一键运行工作流</span>
            </button>
          )}
        </div>
      </header>
      )}

      {/* BODY: Left Rail + Collapsible Left Drawer + Infinite Canvas + Right Inspector/Agent */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Left Slim Tool Rail */}
        {!immersiveMode && (
        <nav
          aria-label="画布工具导航"
          className="z-30 flex w-[52px] shrink-0 flex-col items-center justify-between border-r border-white/[0.08] bg-[#111216] py-3"
        >
          <div className="flex flex-col items-center gap-2">
            {(
              [
                { id: "add", icon: Plus, label: "添加节点" },
                { id: "projects", icon: FolderKanban, label: "我的画布项目" },
                { id: "templates", icon: Workflow, label: "精选工作流模板" },
                { id: "assets", icon: FolderOpen, label: "资产库" },
                { id: "layers", icon: ListTree, label: "画布节点大纲" },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = leftDrawer === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-label={item.label}
                  title={item.label}
                  onClick={() => setLeftDrawer(active ? null : item.id)}
                  className={`flex size-9 cursor-pointer items-center justify-center rounded-xl transition-all ${
                    active
                      ? "bg-[#09caf5] text-[#04202f] shadow-[0_2px_10px_rgba(9,202,245,0.35)]"
                      : "text-white/60 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Icon className="size-4" />
                </button>
              );
            })}
          </div>

          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              aria-label="沉浸专注模式"
              title="沉浸专注模式 (Tab)"
              onClick={() => setImmersiveMode(true)}
              className="flex size-9 cursor-pointer items-center justify-center rounded-xl text-white/50 hover:bg-white/10 hover:text-white"
            >
              <Maximize className="size-4" />
            </button>
            <button
              type="button"
              aria-label="画布快捷键指南"
              title="画布快捷键指南"
              onClick={() => setShortcutsOpen(true)}
              className="flex size-9 cursor-pointer items-center justify-center rounded-xl text-white/50 hover:bg-white/10 hover:text-white"
            >
              <HelpCircle className="size-4" />
            </button>
          </div>
        </nav>
        )}

        {/* Collapsible Left Drawer (overlay on mobile/tablet, docked on desktop >= 1024px) */}
        {!immersiveMode && leftDrawer && (
          <aside className="absolute inset-y-0 left-[52px] z-30 flex h-full w-[252px] shrink-0 flex-col border-r border-white/[0.08] bg-[#121318]/96 shadow-2xl backdrop-blur-md lg:static lg:z-20 lg:shadow-none">
            <div className="flex items-center justify-between border-b border-white/[0.08] px-3.5 py-2.5">
              <span className="text-[13px] font-semibold text-white">
                {leftDrawer === "add"
                  ? "节点工具箱"
                  : leftDrawer === "projects"
                  ? `我的画布项目 (${savedProjects.length})`
                  : leftDrawer === "templates"
                  ? "精选画布模板"
                  : leftDrawer === "assets"
                  ? "项目资产库"
                  : `节点大纲 (${project.nodes.length})`}
              </span>
              <button
                type="button"
                aria-label="关闭侧边抽屉"
                onClick={() => setLeftDrawer(null)}
                className="cursor-pointer rounded p-1 text-white/45 hover:bg-white/10 hover:text-white"
              >
                <X className="size-3.5" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-3">
              {leftDrawer === "add" && (
                <>
                  <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/35 px-2.5 py-1.5">
                    <Search className="size-3.5 shrink-0 text-white/40" />
                    <input
                      type="text"
                      aria-label="搜索节点工具箱"
                      value={toolboxSearch}
                      onChange={(e) => setToolboxSearch(e.target.value)}
                      placeholder="搜索节点（支持直接拖拽入画布）..."
                      className="w-full bg-transparent text-[11px] text-white placeholder:text-white/35 focus:outline-none"
                    />
                    {toolboxSearch && (
                      <button
                        type="button"
                        aria-label="清空节点工具箱搜索"
                        onClick={() => setToolboxSearch("")}
                        className="cursor-pointer text-white/40 hover:text-white"
                      >
                        <X className="size-3" />
                      </button>
                    )}
                  </div>
                  {(["创意剧本", "视觉生成", "音频与剪辑", "导演与协作"] as const).map((cat) => {
                    const q = toolboxSearch.trim().toLowerCase();
                    const catItems = nodeKindList.filter(
                      (bp) =>
                        bp.category === cat &&
                        (!q ||
                          bp.title.toLowerCase().includes(q) ||
                          bp.description.toLowerCase().includes(q) ||
                          bp.kind.toLowerCase().includes(q))
                    );
                    if (catItems.length === 0) return null;
                    return (
                      <div key={cat} className="space-y-1.5">
                        <div className="flex items-center justify-between px-1 text-[10.5px] font-medium text-white/45">
                          <span>{cat}</span>
                          <span className="font-mono text-[9.5px] text-white/30">{catItems.length}</span>
                        </div>
                        {catItems.map((bp) => (
                          <button
                            key={bp.kind}
                            type="button"
                            draggable
                            onDragStart={(ev) => {
                              ev.dataTransfer.setData("application/x-libtv-node-kind", bp.kind);
                              ev.dataTransfer.effectAllowed = "copy";
                            }}
                            onClick={() => {
                              const rect = viewportRef.current?.getBoundingClientRect();
                              const cx = rect ? rect.left + rect.width * 0.45 : 500;
                              const cy = rect ? rect.top + rect.height * 0.42 : 300;
                              const w = screenToWorld(cx, cy);
                              addNodeAt(
                                bp.kind,
                                w.x - bp.width / 2 + (Math.random() - 0.5) * 80,
                                w.y - bp.height / 2 + (Math.random() - 0.5) * 80
                              );
                            }}
                            className="group flex w-full cursor-grab items-start gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.025] p-2.5 text-left transition-all hover:border-[#09caf5]/45 hover:bg-[#08b6dd12] active:cursor-grabbing"
                          >
                            <div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] transition-transform group-hover:scale-105">
                              {renderKindIcon(bp.kind)}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-[12px] font-medium text-white/95">{bp.title}</div>
                              <div className="mt-0.5 line-clamp-2 text-[10.5px] leading-snug text-white/48">
                                {bp.description}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    );
                  })}
                </>
              )}

              {leftDrawer === "projects" && (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCreateBlankProject}
                      className="flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#09caf5] text-[12px] font-semibold text-[#04202f] hover:bg-[#5ddcff]"
                    >
                      <Plus className="size-3.5" />
                      <span>新建空白画布</span>
                    </button>
                    {savedProjects.length > 3 && (
                      <button
                        type="button"
                        title="一键清理历史重复的空白默认模板"
                        onClick={() => {
                          apiClient
                            .dedupeProjects(project.id)
                            .then((res) => {
                              setSavedProjects(res.projects);
                              showToast(
                                res.removed > 0
                                  ? `已清理 ${res.removed} 个重复默认画布`
                                  : "当前列表已无重复的默认模板"
                              );
                            })
                            .catch(() => showToast("清理重复项目失败"));
                        }}
                        className="flex h-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/12 bg-white/[0.05] px-2.5 text-[11px] text-white/75 hover:border-[#09caf5]/50 hover:text-white"
                      >
                        去重
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/30 px-2 py-1.5">
                    <Search className="size-3.5 shrink-0 text-white/40" />
                    <input
                      type="text"
                      value={projectSearch}
                      onChange={(e) => setProjectSearch(e.target.value)}
                      placeholder="搜索画布项目..."
                      className="w-full bg-transparent text-[11px] text-white placeholder:text-white/35 focus:outline-none"
                    />
                    {projectSearch && (
                      <button
                        type="button"
                        aria-label="清空项目搜索"
                        onClick={() => setProjectSearch("")}
                        className="cursor-pointer text-white/40 hover:text-white"
                      >
                        <X className="size-3" />
                      </button>
                    )}
                  </div>

                  {savedProjects
                    .filter((p) => {
                      const q = projectSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        (p.name || "未命名画布").toLowerCase().includes(q) ||
                        p.id.toLowerCase().includes(q)
                      );
                    })
                    .map((p) => {
                      const isCurrent = p.id === project.id;
                      const dt = p.updatedAt ? new Date(p.updatedAt) : null;
                      const timeLabel = dt
                        ? `${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
                            dt.getDate()
                          ).padStart(2, "0")} ${String(dt.getHours()).padStart(2, "0")}:${String(
                            dt.getMinutes()
                          ).padStart(2, "0")}`
                        : "";
                      return (
                        <div
                          key={p.id}
                          className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 text-left transition-colors ${
                            isCurrent
                              ? "border-[#09caf5]/60 bg-[#08b6dd14]"
                              : "border-white/[0.08] bg-white/[0.03] hover:border-white/20"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (isCurrent) return;
                              flushSaveProject(projectRef.current, false);
                              try {
                                window.localStorage.setItem("libtv_last_project_id", p.id);
                              } catch {
                                // ignore
                              }
                              setProject(sanitizeLoadedProject(p));
                              setSelectedIds([]);
                              setPast([]);
                              setFuture([]);
                              showToast(`已切换到画布「${p.name || "未命名画布"}」`);
                            }}
                            className="min-w-0 flex-1 cursor-pointer text-left"
                          >
                            <div className="truncate text-[12px] font-medium text-white">
                              {p.name?.trim() || "未命名画布"}
                            </div>
                            <div className="mt-0.5 flex items-center justify-between gap-1 text-[10px] text-white/45">
                              <span>
                                {(p.nodes || []).length} 节点 · {(p.edges || []).length} 连线
                              </span>
                              {timeLabel && <span className="font-mono text-[9px]">{timeLabel}</span>}
                            </div>
                          </button>
                          {!isCurrent && (
                            <button
                              type="button"
                              aria-label="删除画布项目"
                              title="删除画布项目"
                              onClick={() => {
                                // 乐观过滤当前 UI 列表，静默同步 localStorage，最终以服务端列表为准，绝不闪烁
                                deleteProject(p.id);
                                setSavedProjects((prev) => prev.filter((item) => item.id !== p.id));
                                apiClient
                                  .deleteProject(p.id)
                                  .then((r) => {
                                    if (Array.isArray(r.projects)) setSavedProjects(r.projects);
                                  })
                                  .catch(() => {});
                                showToast("已删除画布项目");
                              }}
                              className="cursor-pointer rounded p-1 text-white/40 hover:bg-red-500/20 hover:text-red-400"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                </div>
              )}

              {leftDrawer === "templates" && (
                <>
                  <button
                    type="button"
                    onClick={handleSaveSelectionAsWorkflow}
                    className="mb-2 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#09caf5]/40 bg-[#09caf5]/15 py-2 text-[11px] font-semibold text-[#04caf6] hover:bg-[#09caf5]/25"
                  >
                    <PackagePlus className="size-3.5" />
                    <span>封装当前画布/选区为可复用模板</span>
                  </button>

                  {customWorkflows.length > 0 && (
                    <div className="mb-3 space-y-1.5">
                      <div className="text-[10px] font-medium text-white/45">
                        我封装的可复用工作流 ({customWorkflows.length})
                      </div>
                      {customWorkflows.map((wf) => (
                        <div
                          key={wf.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/5 p-2.5"
                        >
                          <button
                            type="button"
                            onClick={() => handleInsertCustomWorkflow(wf)}
                            className="flex flex-1 cursor-pointer flex-col text-left"
                          >
                            <span className="text-[11px] font-semibold text-emerald-300">
                              {wf.name}
                            </span>
                            <span className="line-clamp-1 text-[10px] text-white/55">
                              {wf.description}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              apiClient
                                .deleteWorkflow(wf.id)
                                .then((r) => setCustomWorkflows(r.workflows))
                                .catch(() =>
                                  setCustomWorkflows((p) => p.filter((x) => x.id !== wf.id))
                                );
                            }}
                            className="cursor-pointer rounded p-1 text-white/40 hover:bg-red-500/20 hover:text-red-400"
                          >
                            <Trash2 className="size-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {WORKFLOW_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.key}
                      type="button"
                      onClick={() => {
                        pushHistory(projectRef.current);
                        setProject(tpl.build());
                        setSelectedIds([]);
                        showToast(`已加载「${tpl.name}」工作流模板`);
                      }}
                      className="flex w-full cursor-pointer flex-col gap-1 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 text-left transition-colors hover:border-[#09caf5]/50 hover:bg-[#08b6dd14]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] font-semibold text-white">{tpl.name}</span>
                        <span className="rounded bg-[#08b6dd1f] px-1.5 py-0.5 text-[10px] text-[#04caf6]">
                          {tpl.tag}
                        </span>
                      </div>
                      <p className="text-[11px] leading-snug text-white/55">{tpl.description}</p>
                    </button>
                  ))}
                </>
              )}

              {leftDrawer === "assets" && (
                <>
                  {savedAssets.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[11px] text-white/45">
                      点击任意生图/视频/3D节点右上角的书签图标，即可将素材沉淀至此复用。
                    </div>
                  ) : (
                    savedAssets.map((asset) => (
                      <button
                        key={asset.id}
                        type="button"
                        onClick={() => {
                          const rect = viewportRef.current?.getBoundingClientRect();
                          const w = screenToWorld(
                            rect ? rect.left + rect.width * 0.45 : 460,
                            rect ? rect.top + rect.height * 0.42 : 280
                          );
                          addNodeAt("asset", w.x - 140, w.y - 120, {
                            title: asset.name,
                            status: "done",
                            data: {
                              uploadedUrl: asset.thumbnailUrl,
                              prompt: asset.prompt,
                              assetRole: "角色主体",
                            },
                          });
                          showToast(`已将资产「${asset.name}」添加到画布`);
                        }}
                        className="group w-full cursor-pointer overflow-hidden rounded-xl border border-white/10 bg-[#111216] text-left hover:border-[#09caf5]"
                      >
                        <img
                          src={asset.thumbnailUrl}
                          alt={asset.name}
                          className="aspect-video w-full object-cover"
                        />
                        <div className="p-2">
                          <div className="truncate text-[12px] font-medium text-white">
                            {asset.name}
                          </div>
                          <div className="text-[10px] text-white/50">点击复用为一致性节点</div>
                        </div>
                      </button>
                    ))
                  )}
                </>
              )}

              {leftDrawer === "layers" &&
                project.nodes.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      setSelectedIds([n.id]);
                      const rect = viewportRef.current?.getBoundingClientRect();
                      if (rect) {
                        const zoom = project.viewport.zoom;
                        setProject((cur) => ({
                          ...cur,
                          viewport: {
                            zoom,
                            x: rect.width / 2 - (n.x + n.width / 2) * zoom,
                            y: rect.height / 2 - (n.y + n.height / 2) * zoom,
                          },
                        }));
                      }
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[12px] transition-colors ${
                      selectedIds.includes(n.id)
                        ? "bg-[#08b6dd26] text-[#04caf6]"
                        : "text-white/80 hover:bg-white/[0.06]"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {renderKindIcon(n.kind)}
                      <span className="truncate">{n.title}</span>
                    </span>
                    <span className="text-[10px] text-white/40">{n.status}</span>
                  </button>
                ))}
            </div>
          </aside>
        )}

        {/* INFINITE INTERACTIVE CANVAS STAGE */}
        <main
          aria-label="无限画布工作区"
          ref={viewportRef}
          onPointerDown={handleCanvasPointerDown}
          onDragOver={(e) => {
            e.preventDefault();
            if (e.dataTransfer.types.includes("application/x-libtv-node-kind")) {
              e.dataTransfer.dropEffect = "copy";
              return;
            }
            if (e.dataTransfer.types.includes("Files")) {
              e.dataTransfer.dropEffect = "copy";
              if (!fileDropActive) setFileDropActive(true);
            }
          }}
          onDragLeave={(e) => {
            if (e.currentTarget === e.target) {
              setFileDropActive(false);
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            setFileDropActive(false);
            const w = screenToWorld(e.clientX, e.clientY);
            const nodeKind = e.dataTransfer.getData("application/x-libtv-node-kind") as NodeKind;
            if (nodeKind && NODE_BLUEPRINTS[nodeKind]) {
              const bp = NODE_BLUEPRINTS[nodeKind];
              addNodeAt(nodeKind, w.x - bp.width / 2, w.y - bp.height / 2);
              showToast(`已拖入「${bp.title}」节点`);
              return;
            }
            const files = Array.from(e.dataTransfer.files || []);
            if (files.length > 0) {
              void handleImportLocalFiles(files, w.x - 160, w.y - 140);
            }
          }}
          onDoubleClick={(e) => {
            if ((e.target as HTMLElement).closest("[data-node-id]")) return;
            const w = screenToWorld(e.clientX, e.clientY);
            setQuickPalette({
              screenX: e.clientX,
              screenY: e.clientY,
              worldX: w.x,
              worldY: w.y,
            });
            setQuickSearch("");
            setQuickPaletteIdx(0);
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            const w = screenToWorld(e.clientX, e.clientY);
            setContextMenu({
              screenX: e.clientX,
              screenY: e.clientY,
              worldX: w.x,
              worldY: w.y,
            });
          }}
          style={{
            backgroundImage: `radial-gradient(rgba(255,255,255,0.12) ${Math.max(1, 1.1 * project.viewport.zoom)}px, transparent 0)`,
            backgroundSize: `${24 * project.viewport.zoom}px ${24 * project.viewport.zoom}px`,
            backgroundPosition: `${project.viewport.x}px ${project.viewport.y}px`,
            cursor:
              toolMode === "pan" || spacePressed
                ? "grab"
                : connecting
                ? "crosshair"
                : "default",
          }}
          className="relative flex-1 select-none touch-none overflow-hidden bg-[#0c0d11]"
        >
          {/* 沉浸模式退出浮动胶囊 */}
          {immersiveMode && (
            <button
              type="button"
              onClick={() => setImmersiveMode(false)}
              className="animate-float-in absolute right-4 top-4 z-40 inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#09caf5]/45 bg-[#14151b]/90 px-3.5 py-1.5 text-[11px] font-medium text-white shadow-2xl backdrop-blur-md hover:border-[#09caf5] hover:bg-[#1a1c24]"
            >
              <Minimize className="size-3.5 text-[#09caf5]" />
              <span>退出沉浸模式</span>
              <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9.5px] text-white/65">Tab</kbd>
            </button>
          )}

          {/* 拖入本地媒体文件全画布提示遮罩 */}
          {fileDropActive && (
            <div className="pointer-events-none absolute inset-4 z-50 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#09caf5] bg-[#09caf5]/10 backdrop-blur-[2px]">
              <Upload className="size-8 text-[#09caf5]" />
              <div className="text-[15px] font-semibold text-white">松手即可将本地媒体导入为画布节点</div>
              <div className="text-[12px] text-white/70">支持图片 (PNG/JPG/WebP)、视频 (MP4/WebM) 与音频文件</div>
            </div>
          )}

          {/* World Transform Container */}
          <div
            style={{
              transform: `translate(${project.viewport.x}px, ${project.viewport.y}px) scale(${project.viewport.zoom})`,
              transformOrigin: "0 0",
            }}
            className="absolute left-0 top-0 h-0 w-0"
          >
            {/* SVG Edges Layer (MOMO 风格：选中关联脉冲流光 + 悬停中点剪刀剪断 + 贴近自动连线预告) */}
            <svg
              className="pointer-events-none absolute left-0 top-0 overflow-visible"
              width="1"
              height="1"
            >
              {!edgesHidden && project.edges.map((edge) => {
                const src = project.nodes.find((n) => n.id === edge.sourceId);
                const tgt = project.nodes.find((n) => n.id === edge.targetId);
                if (!src || !tgt) return null;
                const p1 = getPortPosition(src, edge.sourcePortId, "out");
                const p2 = getPortPosition(tgt, edge.targetPortId, "in");
                const d = makeEdgePath(p1.x, p1.y, p2.x, p2.y, edgeStyle);
                const color = PORT_COLORS[edge.type];
                const isSel = selectedEdgeId === edge.id;
                const isHovered = hoveredEdgeId === edge.id;
                const isConnectedToSelection =
                  selectedIds.length > 0 &&
                  (selectedIds.includes(edge.sourceId) || selectedIds.includes(edge.targetId));
                const isDimmed = selectedIds.length > 0 && !isConnectedToSelection && !isSel && !isHovered;
                const isActive = tgt.status === "running" || src.status === "running";
                const midX = (p1.x + p2.x) / 2;
                const midY = (p1.y + p2.y) / 2;

                return (
                  <g
                    key={edge.id}
                    onMouseEnter={() => setHoveredEdgeId(edge.id)}
                    onMouseLeave={() => setHoveredEdgeId((cur) => (cur === edge.id ? null : cur))}
                  >
                    {/* Wide transparent hit target */}
                    <path
                      d={d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={18}
                      className="pointer-events-auto cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedEdgeId(isSel ? null : edge.id);
                        setSelectedIds([]);
                      }}
                    />
                    {/* Visible Bezier wire */}
                    <path
                      d={d}
                      fill="none"
                      stroke={isSel ? "#ffffff" : color}
                      strokeOpacity={isSel || isHovered || isConnectedToSelection ? 0.96 : isDimmed ? 0.28 : 0.72}
                      strokeWidth={isSel ? 3.2 : isHovered || isConnectedToSelection ? 2.8 : 2}
                      strokeLinecap="round"
                    />
                    {/* Directional pulse flow when connected node is selected */}
                    {isConnectedToSelection && !isActive && (
                      <path
                        d={d}
                        fill="none"
                        stroke="#7ae8ff"
                        strokeWidth={2.6}
                        className="edge-pulse-flow"
                      />
                    )}
                    {/* Animated pulse overlay when running */}
                    {isActive && (
                      <path
                        d={d}
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth={2.6}
                        className="animate-edge-flow"
                      />
                    )}
                    {/* Midpoint hover scissors / selected delete pill */}
                    {(isSel || isHovered) && (
                      <g
                        transform={`translate(${midX}, ${midY})`}
                        className="pointer-events-auto cursor-pointer"
                        onClick={(e) => {
                          e.stopPropagation();
                          pushHistory(projectRef.current);
                          setProject((cur) => ({
                            ...cur,
                            edges: cur.edges.filter((item) => item.id !== edge.id),
                          }));
                          setSelectedEdgeId(null);
                          setHoveredEdgeId(null);
                          showToast("已剪断连线（Cmd+Z 可撤销）");
                        }}
                      >
                        <circle
                          r={12}
                          fill={isSel ? "#ef4444" : "#181920"}
                          stroke={isSel ? "#ffffff" : "#ef4444"}
                          strokeWidth={1.6}
                        />
                        <text
                          textAnchor="middle"
                          dy="4"
                          fill="#ffffff"
                          fontSize="11"
                          fontWeight="bold"
                        >
                          ✂
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* MOMO 风格贴近自动连线预告虚线 */}
              {proximityTarget && (() => {
                const src = project.nodes.find((n) => n.id === proximityTarget.sourceId);
                const tgt = project.nodes.find((n) => n.id === proximityTarget.targetId);
                if (!src || !tgt) return null;
                const p1 = getPortPosition(src, proximityTarget.sourcePortId, "out");
                const p2 = getPortPosition(tgt, proximityTarget.targetPortId, "in");
                const d = makeEdgePath(p1.x, p1.y, p2.x, p2.y, edgeStyle);
                return (
                  <path
                    d={d}
                    fill="none"
                    stroke="#09caf5"
                    strokeWidth={2.8}
                    className="animate-edge-flow"
                  />
                );
              })()}

              {/* Live drag connection preview */}
              {connecting && (() => {
                const srcNode = project.nodes.find((n) => n.id === connecting.nodeId);
                if (!srcNode) return null;
                const p1 = getPortPosition(srcNode, connecting.portId, connecting.dir);
                const d =
                  connecting.dir === "out"
                    ? makeEdgePath(p1.x, p1.y, connecting.cursorX, connecting.cursorY, edgeStyle)
                    : makeEdgePath(connecting.cursorX, connecting.cursorY, p1.x, p1.y, edgeStyle);
                return (
                  <path
                    d={d}
                    fill="none"
                    stroke={PORT_COLORS[connecting.type]}
                    strokeWidth={2.6}
                    className="animate-edge-flow"
                  />
                );
              })()}
            </svg>

            {/* Snap Alignment Guide Lines */}
            {snapGuides.x !== undefined && (
              <div
                style={{ left: snapGuides.x, top: -4000, height: 8000 }}
                className="pointer-events-none absolute w-px border-l border-dashed border-[#09caf5]/70"
              />
            )}
            {snapGuides.y !== undefined && (
              <div
                style={{ top: snapGuides.y, left: -4000, width: 8000 }}
                className="pointer-events-none absolute h-px border-t border-dashed border-[#09caf5]/70"
              />
            )}

            {/* Nodes Layer */}
            {project.nodes.map((node) => {
              const incoming = project.edges.filter((e) => e.targetId === node.id);
              const upNodes = incoming
                .map((e) => project.nodes.find((n) => n.id === e.sourceId))
                .filter(Boolean) as CanvasNode[];

              const upPrompt = upNodes
                .map((u) =>
                  u.kind === "script" && u.data.shots?.length
                    ? u.data.shots[0].description
                    : u.data.prompt || ""
                )
                .filter(Boolean)
                .join("，");

              const upImages = upNodes
                .map(
                  (u) =>
                    u.data.generatedImages?.[u.data.activeImageIndex || 0] ||
                    u.data.snapshotUrl ||
                    u.data.uploadedUrl ||
                    ""
                )
                .filter(Boolean);

              const connectedVideos = upNodes.filter((u) => u.kind === "video");
              const connectedAudioNode = upNodes.find((u) => u.kind === "audio");
              const hasAudio = Boolean(connectedAudioNode);

              return (
                <CanvasNodeCard
                  key={node.id}
                  node={node}
                  selected={selectedIds.includes(node.id)}
                  upstreamNodes={upNodes}
                  upstreamPrompt={upPrompt}
                  upstreamImages={upImages}
                  connectedVideoNodes={connectedVideos}
                  connectedAudioUrl={connectedAudioNode?.data.generatedAudioUrl}
                  hasConnectedAudio={hasAudio}
                  projectName={project.name}
                  appConfig={appConfig}
                  proximityHighlight={proximityTarget?.hintNodeId === node.id}
                  wireTargetHighlight={wireHoverNodeId === node.id}
                  isConnectingFromPort={
                    connecting
                      ? {
                          nodeId: connecting.nodeId,
                          portId: connecting.portId,
                          type: connecting.type,
                          dir: connecting.dir,
                        }
                      : null
                  }
                  onPointerDownNode={handleNodePointerDown}
                  onRequestOmnibar={(id) => {
                    setExpandedOmnibarNodeId(id);
                    if (!omnibarHintRef.current) {
                      omnibarHintRef.current = true;
                      showToast("指令栏已展开：Esc 或点画布空白处可收起");
                    }
                  }}
                  onResizeFramePointerDown={handleResizeFramePointerDown}
                  onContextMenuNode={(e, id) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const isMulti = selectedIds.includes(id) && selectedIds.length > 1;
                    if (!isMulti) {
                      setSelectedIds([id]);
                    }
                    const w = screenToWorld(e.clientX, e.clientY);
                    setContextMenu({
                      screenX: e.clientX,
                      screenY: e.clientY,
                      worldX: w.x,
                      worldY: w.y,
                      nodeId: id,
                      multiSelect: isMulti,
                    });
                  }}
                  onPortPointerDown={handlePortPointerDown}
                  onPortPointerUp={handlePortPointerUp}
                  onUpdateNode={updateNode}
                  onUpdateData={updateNodeData}
                  onRunNode={(id) => runSingleNode(id, { force: true })}
                  onDuplicateNode={(id) => duplicateNodes([id])}
                  onDeleteNode={(id) => deleteNodes([id])}
                  onSaveToAsset={handleSaveToAsset}
                  onExpandStoryboard={handleExpandStoryboard}
                  onExtractAssets={handleExtractAssets}
                  onExtractVoice={handleExtractVoice}
                  zoom={project.viewport.zoom}
                  onLightboxImage={(url, title) => {
                    const cmp = getCompareSourceForNode(node);
                    setLightbox({
                      url,
                      title,
                      compareUrl: cmp?.url,
                      compareLabel: cmp?.label,
                    });
                  }}
                  onSplitGridImage={handleSplitGridImage}
                  onExtendVideoLastFrame={handleExtendVideoLastFrame}
                  onQuickDeriveFromText={handleQuickDeriveFromText}
                  onQuickAddAround={handleQuickAddAround}
                  onOpenSettings={() => setSettingsOpen(true)}
                  onSelectNode={(id) => setSelectedIds([id])}
                  onFocusNode={focusNodeById}
                  onNotify={showToast}
                />
              );
            })}

            {/* Marquee Selection Box */}
            {marquee && (
              <div
                style={{
                  left: Math.min(marquee.x1, marquee.x2),
                  top: Math.min(marquee.y1, marquee.y2),
                  width: Math.abs(marquee.x2 - marquee.x1),
                  height: Math.abs(marquee.y2 - marquee.y1),
                }}
                className="pointer-events-none absolute z-40 rounded border border-dashed border-[#09caf5] bg-[#09caf5]/12"
              />
            )}
          </div>

          {/* SELECTED NODE FLOATING ACTION BAR & SMART NON-OVERLAPPING CREATION OMNIBAR */}
          {!isInteractingCanvas &&
            selectedIds.length === 1 &&
            primarySelectedNode &&
            (() => {
              const vpEl = viewportRef.current;
              const vpRect = vpEl?.getBoundingClientRect();
              const vpW = vpEl?.clientWidth || 1000;
              const vpH = vpEl?.clientHeight || 760;
              const zoom = project.viewport.zoom;

              // 实测节点真实 DOM 矩形，彻底消除按默认高度估算导致的遮挡问题
              const cardEl = vpEl?.querySelector(
                `[data-node-id="${primarySelectedNode.id}"]`
              ) as HTMLElement | null;
              const cardRect = cardEl?.getBoundingClientRect();

              const nodeLeft =
                cardRect && vpRect
                  ? cardRect.left - vpRect.left
                  : project.viewport.x + primarySelectedNode.x * zoom;
              const nodeRight =
                cardRect && vpRect
                  ? cardRect.right - vpRect.left
                  : project.viewport.x + (primarySelectedNode.x + primarySelectedNode.width) * zoom;
              const nodeTop =
                cardRect && vpRect
                  ? cardRect.top - vpRect.top
                  : project.viewport.y + primarySelectedNode.y * zoom;
              const nodeBottom =
                cardRect && vpRect
                  ? cardRect.bottom - vpRect.top
                  : project.viewport.y + (primarySelectedNode.y + primarySelectedNode.height) * zoom;
              const nodeCenterX = (nodeLeft + nodeRight) / 2;

              const showFloatingBar =
                primarySelectedNode.kind === "video" ||
                primarySelectedNode.kind === "image" ||
                primarySelectedNode.kind === "asset" ||
                primarySelectedNode.kind === "relight" ||
                primarySelectedNode.kind === "multiAngle" ||
                primarySelectedNode.kind === "text";

              const toolbarHalfW = Math.min(320, Math.max(160, (vpW - 24) / 2));
              const toolbarLeft = Math.max(
                toolbarHalfW + 12,
                Math.min(nodeCenterX, vpW - toolbarHalfW - 12)
              );
              const toolbarTop =
                nodeTop - 48 >= 10
                  ? nodeTop - 48
                  : Math.min(vpH - 120, Math.max(10, nodeBottom + 10));

              const omnibarSupported =
                primarySelectedNode.kind === "text" ||
                primarySelectedNode.kind === "image" ||
                primarySelectedNode.kind === "video" ||
                primarySelectedNode.kind === "relight" ||
                primarySelectedNode.kind === "multiAngle";
              const isOmnibarDismissed = expandedOmnibarNodeId !== primarySelectedNode.id;

              const estOmniW =
                primarySelectedNode.kind === "text"
                  ? Math.min(500, vpW - 32)
                  : primarySelectedNode.kind === "video"
                  ? Math.min(640, vpW - 32)
                  : Math.min(580, vpW - 32);
              const estOmniH = primarySelectedNode.kind === "text" ? 156 : 216;
              // 指令栏严格跟随选中节点：正下方居中；下方放不下就翻到正上方；再不够才贴视口底边，
              // 但 x 始终锁在节点中线。不再为了“避开其他节点”把指令栏甩到视口底部——那样会和节点彻底脱节。
              const omniLeft = Math.max(
                estOmniW / 2 + 14,
                Math.min(nodeCenterX, Math.max(estOmniW / 2 + 14, vpW - estOmniW / 2 - 14))
              );
              const belowTop = nodeBottom + 12;
              const aboveTop = nodeTop - 12 - estOmniH;
              const omniTop =
                belowTop + estOmniH <= vpH - 12
                  ? belowTop
                  : aboveTop >= 12
                  ? aboveTop
                  : Math.max(12, vpH - estOmniH - 12);

              const hasCompareSource = Boolean(getCompareSourceForNode(primarySelectedNode));

              return (
                <>
                  {showFloatingBar && (
                    <div
                      style={{ left: toolbarLeft, top: toolbarTop }}
                      className="pointer-events-none absolute z-30 max-w-[calc(100%-24px)] -translate-x-1/2 overflow-x-auto no-scrollbar"
                    >
                      <FloatingNodeToolbar
                        node={primarySelectedNode}
                        busyAction={floatingBusyAction}
                        hasCompareSource={hasCompareSource}
                        omnibarDismissed={isOmnibarDismissed}
                        onToggleOmnibar={
                          omnibarSupported
                            ? () =>
                                setExpandedOmnibarNodeId((cur) =>
                                  cur === primarySelectedNode.id ? null : primarySelectedNode.id
                                )
                            : undefined
                        }
                        onAction={handleFloatingAction}
                      />
                    </div>
                  )}

                  {omnibarSupported && (
                    <CreationOmnibar
                      selectedNode={primarySelectedNode}
                      dismissed={isOmnibarDismissed}
                      onDismiss={() => setExpandedOmnibarNodeId(null)}
                      anchorStyle={{ left: omniLeft, top: omniTop }}
                      allNodes={project.nodes}
                      savedAssets={savedAssets}
                      appConfig={appConfig}
                      onGenerate={handleOmnibarGenerate}
                      onUpdateNodeData={updateNodeData}
                      onNotify={showToast}
                    />
                  )}
                </>
              );
            })()}

          {/* BOTTOM FLOATING CANVAS CONTROL DOCK */}
          <div className="absolute bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-2xl border border-white/12 bg-[#15161c]/95 p-1.5 shadow-[0_14px_40px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-xl">
            <button
              type="button"
              aria-label="选择与框选工具"
              title="选择与框选工具 (V)"
              onClick={() => setToolMode("select")}
              className={`flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-xl transition-colors ${
                toolMode === "select"
                  ? "bg-[#09caf5] text-[#04202f]"
                  : "text-white/75 hover:bg-white/10"
              }`}
            >
              <MousePointer2 className="size-4" />
            </button>
            <button
              type="button"
              aria-label="抓手平移画布"
              title="抓手平移画布 (H / 按住空格)"
              onClick={() => setToolMode("pan")}
              className={`flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-xl transition-colors ${
                toolMode === "pan"
                  ? "bg-[#09caf5] text-[#04202f]"
                  : "text-white/75 hover:bg-white/10"
              }`}
            >
              <Hand className="size-4" />
            </button>

            <span className="mx-0.5 h-4 w-px bg-white/10" />

            <button
              type="button"
              aria-label="快速添加节点"
              title="快速添加节点（双击画布空白处或按 Cmd+K）"
              onClick={() => {
                const rect = viewportRef.current?.getBoundingClientRect();
                if (!rect) return;
                const w = screenToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
                setQuickPalette({
                  screenX: rect.left + rect.width / 2 - 120,
                  screenY: rect.top + rect.height / 2 - 140,
                  worldX: w.x,
                  worldY: w.y,
                });
                setQuickSearch("");
                setQuickPaletteIdx(0);
              }}
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-xl bg-white/10 px-2.5 text-[12px] font-medium text-white hover:bg-white/20"
            >
              <Plus className="size-3.5" />
              <span className="hidden sm:inline">添加节点</span>
            </button>

            <button
              type="button"
              aria-label="添加团队批注便签"
              title="添加团队批注便签"
              onClick={() => {
                const rect = viewportRef.current?.getBoundingClientRect();
                const w = screenToWorld(
                  rect ? rect.left + rect.width / 2 : 500,
                  rect ? rect.top + rect.height / 2 : 300
                );
                addNodeAt("note", w.x - 120, w.y - 80);
              }}
              className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-xl text-amber-300 hover:bg-white/10"
            >
              <StickyNote className="size-4" />
            </button>

            <span className="mx-0.5 h-4 w-px bg-white/10" />

            <button
              type="button"
              aria-label="缩小画布"
              title="缩小画布 (Cmd+-)"
              onClick={() =>
                setProject((cur) => ({
                  ...cur,
                  viewport: { ...cur.viewport, zoom: Math.max(0.2, cur.viewport.zoom - 0.15) },
                }))
              }
              className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-xl text-white/75 hover:bg-white/10"
            >
              <ZoomOut className="size-4" />
            </button>

            {/* 缩放比例快捷下拉菜单 */}
            <div className="relative">
              <button
                type="button"
                aria-label="画布缩放预设菜单"
                title="点击选择缩放比例预设"
                onClick={(e) => {
                  e.stopPropagation();
                  setZoomMenuOpen((v) => !v);
                }}
                className="inline-flex h-8 min-w-[52px] shrink-0 cursor-pointer items-center justify-center gap-0.5 rounded-xl px-1.5 font-mono text-[11px] text-white/85 hover:bg-white/10"
              >
                <span>{Math.round(project.viewport.zoom * 100)}%</span>
                <ChevronUp className="size-3 text-white/45" />
              </button>
              {zoomMenuOpen && (
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  className="animate-float-in absolute bottom-full left-1/2 mb-2 w-[156px] -translate-x-1/2 rounded-xl border border-white/15 bg-[#16171d]/98 p-1.5 text-[11px] shadow-2xl backdrop-blur-xl"
                >
                  {[
                    { label: "25%", zoom: 0.25 },
                    { label: "33%", zoom: 0.33 },
                    { label: "50%", zoom: 0.5 },
                    { label: "67%", zoom: 0.67 },
                    { label: "75%", zoom: 0.75 },
                    { label: "100% 原始比例", zoom: 1 },
                    { label: "150%", zoom: 1.5 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setProject((cur) => ({
                          ...cur,
                          viewport: { ...cur.viewport, zoom: preset.zoom },
                        }));
                        setZoomMenuOpen(false);
                      }}
                      className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-white/85 hover:bg-white/10 hover:text-white"
                    >
                      <span>{preset.label}</span>
                      {Math.abs(project.viewport.zoom - preset.zoom) < 0.04 && (
                        <span className="size-1.5 rounded-full bg-[#09caf5]" />
                      )}
                    </button>
                  ))}
                  <div className="my-1 h-px bg-white/10" />
                  <button
                    type="button"
                    onClick={() => {
                      handleFitView();
                      setZoomMenuOpen(false);
                    }}
                    className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[#09caf5] hover:bg-[#09caf5]/15"
                  >
                    <span>适应全画布</span>
                    <kbd className="font-mono text-[9.5px] opacity-70">F</kbd>
                  </button>
                  {selectedIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        handleZoomToSelection();
                        setZoomMenuOpen(false);
                      }}
                      className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-white/85 hover:bg-white/10"
                    >
                      <span>聚焦选中</span>
                      <kbd className="font-mono text-[9.5px] opacity-60">⇧2</kbd>
                    </button>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              aria-label="放大画布"
              title="放大画布 (Cmd+=)"
              onClick={() =>
                setProject((cur) => ({
                  ...cur,
                  viewport: { ...cur.viewport, zoom: Math.min(2.4, cur.viewport.zoom + 0.15) },
                }))
              }
              className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-xl text-white/75 hover:bg-white/10"
            >
              <ZoomIn className="size-4" />
            </button>

            <button
              type="button"
              aria-label="自适应全局视野"
              title="自适应全局视野 (F)"
              onClick={handleFitView}
              className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-xl text-white/75 hover:bg-white/10"
            >
              <Maximize2 className="size-4" />
            </button>

            <span className="mx-0.5 h-4 w-px bg-white/10" />

            {/* 隐藏 / 显示连线 */}
            <button
              type="button"
              aria-label={edgesHidden ? "显示节点连线" : "隐藏节点连线"}
              title={edgesHidden ? "显示全部连线" : "隐藏全部连线（审片更清爽）"}
              onClick={() => setEdgesHidden((v) => !v)}
              className={`flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-xl transition-colors ${
                edgesHidden
                  ? "bg-[#09caf5]/20 text-[#09caf5]"
                  : "text-white/75 hover:bg-white/10"
              }`}
            >
              {edgesHidden ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>

            {/* Ctrl+F 画布节点搜索跳转 */}
            <button
              type="button"
              aria-label="搜索画布节点"
              title="搜索并定位画布节点 (Ctrl+F)"
              onClick={() => {
                setNodeSearchOpen(true);
                setNodeSearchQuery("");
                setNodeSearchIdx(0);
              }}
              className={`flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-xl transition-colors ${
                nodeSearchOpen
                  ? "bg-[#09caf5]/20 text-[#09caf5]"
                  : "text-white/75 hover:bg-white/10"
              }`}
            >
              <Search className="size-4" />
            </button>
          </div>

          {/* BOTTOM-RIGHT INTERACTIVE CLICK-TO-JUMP COLOR-CODED MINIMAP (collapsible) */}
          {!immersiveMode && (
          <div className="absolute bottom-4 right-4 z-20 hidden overflow-hidden rounded-xl border border-white/12 bg-[#14151b]/92 p-1.5 shadow-xl backdrop-blur-md lg:block">
            <div className="flex items-center justify-between gap-3 px-1 text-[9.5px] text-white/55">
              <span>{minimapCollapsed ? "小地图" : "小地图（点击跳转）"}</span>
              <div className="flex items-center gap-1.5">
                <span>{project.nodes.length} 节点 · {project.edges.length} 线</span>
                <button
                  type="button"
                  aria-label={minimapCollapsed ? "展开小地图" : "收起小地图"}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => setMinimapCollapsed((v) => !v)}
                  className="cursor-pointer rounded p-0.5 text-white/50 hover:bg-white/10 hover:text-white"
                >
                  {minimapCollapsed ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
                </button>
              </div>
            </div>
            {!minimapCollapsed && (
            <svg
              width={164}
              height={96}
              onPointerDown={(e) => {
                e.stopPropagation();
                const svgRect = e.currentTarget.getBoundingClientRect();
                const vpRect = viewportRef.current?.getBoundingClientRect();
                if (!vpRect) return;
                const jumpTo = (clientX: number, clientY: number) => {
                  const mx = clientX - svgRect.left;
                  const my = clientY - svgRect.top;
                  const worldX = minimapBounds.minX + (mx / 164) * minimapBounds.width;
                  const worldY = minimapBounds.minY + (my / 96) * minimapBounds.height;
                  setProject((cur) => ({
                    ...cur,
                    viewport: {
                      ...cur.viewport,
                      x: vpRect.width / 2 - worldX * cur.viewport.zoom,
                      y: vpRect.height / 2 - worldY * cur.viewport.zoom,
                    },
                  }));
                };
                jumpTo(e.clientX, e.clientY);
                const onMove = (ev: PointerEvent) => jumpTo(ev.clientX, ev.clientY);
                const onUp = () => {
                  window.removeEventListener("pointermove", onMove);
                  window.removeEventListener("pointerup", onUp);
                };
                window.addEventListener("pointermove", onMove);
                window.addEventListener("pointerup", onUp);
              }}
              className="mt-1 cursor-crosshair rounded-lg bg-[#0a0b0f]"
            >
              {/* Minimap edges */}
              {!edgesHidden &&
                project.edges.map((e) => {
                  const s = project.nodes.find((n) => n.id === e.sourceId);
                  const t = project.nodes.find((n) => n.id === e.targetId);
                  if (!s || !t) return null;
                  const x1 = ((s.x + s.width - minimapBounds.minX) / minimapBounds.width) * 164;
                  const y1 = ((s.y + s.height / 2 - minimapBounds.minY) / minimapBounds.height) * 96;
                  const x2 = ((t.x - minimapBounds.minX) / minimapBounds.width) * 164;
                  const y2 = ((t.y + t.height / 2 - minimapBounds.minY) / minimapBounds.height) * 96;
                  return (
                    <line
                      key={e.id}
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={PORT_COLORS[e.type]}
                      strokeOpacity={0.45}
                      strokeWidth={0.9}
                    />
                  );
                })}
              {/* Minimap color-coded nodes */}
              {project.nodes.map((n) => {
                const rx = ((n.x - minimapBounds.minX) / minimapBounds.width) * 164;
                const ry = ((n.y - minimapBounds.minY) / minimapBounds.height) * 96;
                const rw = Math.max(5, (n.width / minimapBounds.width) * 164);
                const rh = Math.max(4, (n.height / minimapBounds.height) * 96);
                const isSel = selectedIds.includes(n.id);
                return (
                  <rect
                    key={n.id}
                    x={rx}
                    y={ry}
                    width={rw}
                    height={rh}
                    rx={2}
                    fill={NODE_MINIMAP_COLORS[n.kind]}
                    fillOpacity={n.kind === "frame" ? 0.2 : isSel ? 0.95 : 0.62}
                    stroke={isSel ? "#ffffff" : n.kind === "frame" ? "#09caf5" : "none"}
                    strokeWidth={isSel ? 1 : 0.5}
                  />
                );
              })}
              {/* Live viewport indicator box */}
              {viewportRef.current && (() => {
                const r = viewportRef.current.getBoundingClientRect();
                const vx1 = ((-project.viewport.x / project.viewport.zoom - minimapBounds.minX) / minimapBounds.width) * 164;
                const vy1 = ((-project.viewport.y / project.viewport.zoom - minimapBounds.minY) / minimapBounds.height) * 96;
                const vw = (r.width / project.viewport.zoom / minimapBounds.width) * 164;
                const vh = (r.height / project.viewport.zoom / minimapBounds.height) * 96;
                return (
                  <rect
                    x={vx1}
                    y={vy1}
                    width={Math.max(12, vw)}
                    height={Math.max(8, vh)}
                    rx={2}
                    fill="rgba(9,202,245,0.08)"
                    stroke="#09caf5"
                    strokeWidth={1.1}
                  />
                );
              })()}
            </svg>
            )}
          </div>
          )}

          {/* FLOATING MULTI-SELECTION ALIGNMENT & BATCH ACTION BAR */}
          {selectedIds.length >= 2 && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="animate-float-in absolute left-1/2 top-3 z-30 flex -translate-x-1/2 items-center gap-0.5 rounded-2xl border border-[#09caf5]/40 bg-[#15161d]/96 px-2.5 py-1.5 text-[11px] shadow-2xl backdrop-blur-xl"
            >
              <span className="px-1.5 font-semibold text-[#09caf5]">
                已选 {selectedIds.length} 节点
              </span>
              <span className="mx-0.5 h-3.5 w-px bg-white/10" />
              <button
                type="button"
                aria-label="左对齐"
                title="左对齐"
                onClick={() => alignSelectedNodes("left")}
                className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-white/80 hover:bg-white/10 hover:text-white"
              >
                <AlignStartVertical className="size-3.5" />
              </button>
              <button
                type="button"
                aria-label="水平居中对齐"
                title="水平居中对齐"
                onClick={() => alignSelectedNodes("centerX")}
                className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-white/80 hover:bg-white/10 hover:text-white"
              >
                <AlignCenterVertical className="size-3.5" />
              </button>
              <button
                type="button"
                aria-label="顶对齐"
                title="顶对齐 (A)"
                onClick={() => alignSelectedNodes("top")}
                className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-white/80 hover:bg-white/10 hover:text-white"
              >
                <AlignStartHorizontal className="size-3.5" />
              </button>
              <button
                type="button"
                aria-label="垂直居中对齐"
                title="垂直居中对齐"
                onClick={() => alignSelectedNodes("centerY")}
                className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-white/80 hover:bg-white/10 hover:text-white"
              >
                <AlignCenterHorizontal className="size-3.5" />
              </button>
              <button
                type="button"
                aria-label="水平均匀排列"
                title="水平均匀排列"
                onClick={() => alignSelectedNodes("distributeX")}
                className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-white/80 hover:bg-white/10 hover:text-white"
              >
                <AlignHorizontalDistributeCenter className="size-3.5" />
              </button>
              <button
                type="button"
                aria-label="垂直均匀排列"
                title="垂直均匀排列"
                onClick={() => alignSelectedNodes("distributeY")}
                className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-white/80 hover:bg-white/10 hover:text-white"
              >
                <AlignVerticalDistributeCenter className="size-3.5" />
              </button>
              <span className="mx-0.5 h-3.5 w-px bg-white/10" />
              <button
                type="button"
                title="批量运行选中的工作节点"
                onClick={() => {
                  const targets = project.nodes.filter(
                    (n) => selectedIds.includes(n.id) && n.kind !== "frame" && n.kind !== "note"
                  );
                  targets.forEach((n) => void runSingleNode(n.id, { force: true }));
                  showToast(`已启动批量运行 ${targets.length} 个选中节点`);
                }}
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg bg-[#09caf5]/15 px-2 font-medium text-[#09caf5] hover:bg-[#09caf5]/25"
              >
                <Play className="size-3 fill-current" />
                <span>运行所选</span>
              </button>
              <button
                type="button"
                onClick={groupSelectionIntoFrame}
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-white/85 hover:bg-white/10"
              >
                <Frame className="size-3.5 text-[#09caf5]" />
                <span>编组</span>
              </button>
              <button
                type="button"
                onClick={() => duplicateNodes(selectedIds)}
                className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-white/80 hover:bg-white/10"
                title="复制选中 (Cmd+D)"
                aria-label="复制选中"
              >
                <Copy className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => deleteNodes(selectedIds)}
                className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-red-400 hover:bg-red-500/20"
                title="删除选中 (Del)"
                aria-label="删除选中"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          )}

          {/* Canvas Helper Hint (Top-Left, hidden during multi-selection or immersive mode) */}
          {!immersiveMode && selectedIds.length < 2 && (
            <div className="pointer-events-none absolute left-3 top-3 z-20 hidden rounded-lg border border-white/[0.06] bg-black/45 px-2.5 py-1 text-[11px] text-white/48 backdrop-blur-xs md:block">
              双击/⌘K 建节点 · / 魔法菜单 · 拖近自动连线 · 拖入本地媒体 · Tab 沉浸模式
            </div>
          )}

          {/* Ctrl+F 画布节点搜索跳转弹窗（支持 ↑↓ 回车全键盘导航） */}
          {nodeSearchOpen && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="animate-float-in absolute left-1/2 top-14 z-40 w-[360px] -translate-x-1/2 overflow-hidden rounded-2xl border border-[#09caf5]/40 bg-[#15161d]/98 shadow-2xl backdrop-blur-xl"
            >
              <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2.5">
                <Search className="size-3.5 text-[#09caf5]" />
                <input
                  autoFocus
                  type="text"
                  value={nodeSearchQuery}
                  onChange={(e) => {
                    setNodeSearchQuery(e.target.value);
                    setNodeSearchIdx(0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setNodeSearchOpen(false);
                    else if (e.key === "ArrowDown") {
                      e.preventDefault();
                      setNodeSearchIdx((i) => Math.min(i + 1, Math.max(0, filteredSearchNodes.length - 1)));
                    } else if (e.key === "ArrowUp") {
                      e.preventDefault();
                      setNodeSearchIdx((i) => Math.max(i - 1, 0));
                    } else if (e.key === "Enter") {
                      const hit = filteredSearchNodes[nodeSearchIdx] || filteredSearchNodes[0];
                      if (hit) {
                        focusNodeById(hit.id);
                        setNodeSearchOpen(false);
                      }
                    }
                  }}
                  placeholder="搜索节点标题、提示词或类型（↑↓ 选择，回车飞越）..."
                  className="w-full bg-transparent text-[12px] text-white placeholder:text-white/40 focus:outline-none"
                />
                <button
                  type="button"
                  aria-label="关闭节点搜索"
                  onClick={() => setNodeSearchOpen(false)}
                  className="cursor-pointer text-white/50 hover:text-white"
                >
                  <X className="size-3.5" />
                </button>
              </div>
              <div className="max-h-[260px] space-y-1 overflow-y-auto p-1.5">
                {filteredSearchNodes.length === 0 ? (
                  <div className="py-5 text-center text-[11px] text-white/40">未找到匹配的节点</div>
                ) : (
                  filteredSearchNodes.map((n, i) => (
                    <button
                      key={n.id}
                      type="button"
                      onMouseEnter={() => setNodeSearchIdx(i)}
                      onClick={() => {
                        focusNodeById(n.id);
                        setNodeSearchOpen(false);
                      }}
                      className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                        i === nodeSearchIdx ? "bg-[#08b6dd26] text-white" : "text-white/80 hover:bg-white/[0.06]"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {renderKindIcon(n.kind)}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[12px] font-medium text-white">{n.title}</span>
                          {n.data.prompt && (
                            <span className="block truncate text-[10px] text-white/45">{n.data.prompt}</span>
                          )}
                        </span>
                      </span>
                      <span className="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-white/50">
                        {NODE_BLUEPRINTS[n.kind]?.title || n.kind}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </main>

        {/* RIGHT INSPECTOR PANEL (未选中节点时展示画布概览，选中节点时展示节点属性) */}
        {!immersiveMode && inspectorOpen && !agentOpen && !taskDrawerOpen && (
          <InspectorPanel
            node={primarySelectedNode}
            upstreamNodes={primaryUpstreamNodes}
            appConfig={appConfig}
            projectStats={{
              name: project.name,
              nodeCount: project.nodes.length,
              edgeCount: project.edges.length,
            }}
            onClose={() => setInspectorOpen(false)}
            onUpdateNode={updateNode}
            onUpdateData={updateNodeData}
            onRunNode={(id) => runSingleNode(id, { force: true })}
            onRunDownstream={(id) => runPipeline(id)}
            onSaveToAsset={handleSaveToAsset}
            onOpenSettings={() => setSettingsOpen(true)}
            onAutoLayout={handleAutoLayout}
            onDisconnectUpstream={(nodeId, upstreamId) => {
              pushHistory(projectRef.current);
              setProject((cur) => ({
                ...cur,
                edges: cur.edges.filter(
                  (e) => !(e.targetId === nodeId && e.sourceId === upstreamId)
                ),
              }));
              showToast("已断开该上游连线");
            }}
          />
        )}

        {/* RIGHT AI AGENT SIDEBAR */}
        <AgentSidebar
          open={!immersiveMode && agentOpen}
          onClose={() => setAgentOpen(false)}
          messages={agentMessages}
          busy={agentBusy}
          onRunAgentCommand={handleRunAgentCommand}
          onExecutePlan={handleExecuteAgentPlan}
        />

        {/* RIGHT ASYNC TASK QUEUE DRAWER */}
        <TaskQueueDrawer
          open={!immersiveMode && taskDrawerOpen}
          jobs={jobs}
          onClose={() => setTaskDrawerOpen(false)}
          onRetryJob={(nodeId) => runSingleNode(nodeId, { force: true })}
          onClearFinished={() =>
            setJobs((prev) => prev.filter((j) => j.status === "running" || j.status === "queued"))
          }
        />
      </div>

      {/* MODEL & ENGINE SETTINGS MODAL */}
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        config={appConfig}
        usage={usageSummary}
        detectedFfmpeg={detectedFfmpeg}
        onConfigSaved={(next) => {
          setAppConfig(next);
          showToast("模型渠道与引擎配置已保存至本地服务端");
        }}
      />

      {/* RIGHT-CLICK CONTEXT MENU（支持多选批量菜单 / 单节点菜单 / 全量 13 类节点画布菜单） */}
      {contextMenu && (
        <div
          style={{
            left: Math.max(12, Math.min(contextMenu.screenX, window.innerWidth - 230)),
            top: Math.max(12, Math.min(contextMenu.screenY, window.innerHeight - 380)),
          }}
          className="animate-float-in fixed z-50 w-[216px] max-h-[75vh] overflow-y-auto rounded-xl border border-white/15 bg-[#16171d]/98 p-1.5 text-[12px] shadow-2xl backdrop-blur-xl"
          onClick={() => setContextMenu(null)}
        >
          {contextMenu.multiSelect && selectedIds.length > 1 ? (
            <>
              <div className="px-2.5 py-1 text-[10.5px] font-semibold text-[#09caf5]">
                批量操作 ({selectedIds.length} 个选中节点)
              </div>
              <button
                type="button"
                onClick={() => {
                  const targets = project.nodes.filter(
                    (n) => selectedIds.includes(n.id) && n.kind !== "frame" && n.kind !== "note"
                  );
                  targets.forEach((n) => void runSingleNode(n.id, { force: true }));
                  showToast(`已批量启动 ${targets.length} 个选中节点`);
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-white hover:bg-[#08b6dd26] hover:text-[#04caf6]"
              >
                <Play className="size-3.5" />
                <span>批量运行所选节点</span>
              </button>
              <button
                type="button"
                onClick={groupSelectionIntoFrame}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-white hover:bg-white/10"
              >
                <Frame className="size-3.5 text-[#09caf5]" />
                <span>编组为分组画框 (Cmd+G)</span>
              </button>
              <button
                type="button"
                onClick={handleSaveSelectionAsWorkflow}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-white hover:bg-white/10"
              >
                <PackagePlus className="size-3.5 text-[#09caf5]" />
                <span>封装为可复用模板</span>
              </button>
              <button
                type="button"
                onClick={() => copyNodesToClipboard(selectedIds)}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-white hover:bg-white/10"
              >
                <Copy className="size-3.5" />
                <span>跨画布复制 (Cmd+C)</span>
              </button>
              <button
                type="button"
                onClick={() => duplicateNodes(selectedIds)}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-white hover:bg-white/10"
              >
                <Copy className="size-3.5" />
                <span>就地复制副本 (Cmd+D)</span>
              </button>
              <div className="my-1 h-px bg-white/10" />
              <button
                type="button"
                onClick={() => deleteNodes(selectedIds)}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-red-400 hover:bg-red-500/20"
              >
                <Trash2 className="size-3.5" />
                <span>删除所选 ({selectedIds.length})</span>
              </button>
            </>
          ) : contextMenu.nodeId ? (
            <>
              <button
                type="button"
                onClick={() => runSingleNode(contextMenu.nodeId!)}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-white hover:bg-[#08b6dd26] hover:text-[#04caf6]"
              >
                <Play className="size-3.5" />
                <span>运行当前节点</span>
              </button>
              <button
                type="button"
                onClick={() => runPipeline(contextMenu.nodeId!)}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-white hover:bg-[#08b6dd26] hover:text-[#04caf6]"
              >
                <Sparkles className="size-3.5" />
                <span>运行下游链路</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedIds([contextMenu.nodeId!]);
                  setSlashMenuOpen(true);
                  setSlashQuery("");
                  setSlashIdx(0);
                }}
                className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-white hover:bg-white/10"
              >
                <span className="flex items-center gap-2">
                  <Zap className="size-3.5 text-[#09caf5]" />
                  <span>打开快捷魔法菜单</span>
                </span>
                <kbd className="rounded bg-white/10 px-1 font-mono text-[9.5px] text-white/55">/</kbd>
              </button>
              <button
                type="button"
                onClick={() => copyNodesToClipboard([contextMenu.nodeId!])}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-white hover:bg-white/10"
              >
                <Copy className="size-3.5" />
                <span>跨画布复制 (Cmd+C)</span>
              </button>
              <button
                type="button"
                onClick={() => duplicateNodes([contextMenu.nodeId!])}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-white hover:bg-white/10"
              >
                <Copy className="size-3.5" />
                <span>复制节点 (Cmd+D)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = project.nodes.find((n) => n.id === contextMenu.nodeId);
                  if (target) updateNode(target.id, { muted: !target.muted });
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-white hover:bg-white/10"
              >
                <EyeOff className="size-3.5" />
                <span>禁用 / 恢复节点</span>
              </button>
              {/* 节点右键 1~5 星作品评级 */}
              <div
                onClick={(e) => e.stopPropagation()}
                className="mt-1 flex items-center justify-between rounded-lg bg-white/[0.04] px-2.5 py-1.5"
              >
                <span className="text-[11px] text-white/60">评级</span>
                <div className="flex items-center gap-0.5">
                  {([1, 2, 3, 4, 5] as const).map((star) => {
                    const target = project.nodes.find((n) => n.id === contextMenu.nodeId);
                    const curRating = target?.data.rating || 0;
                    const active = star <= curRating;
                    return (
                      <button
                        key={star}
                        type="button"
                        aria-label={`评为 ${star} 星`}
                        onClick={() => {
                          if (!target) return;
                          const nextRating = curRating === star ? 0 : star;
                          updateNodeData(target.id, { rating: nextRating });
                          setContextMenu(null);
                          showToast(
                            nextRating > 0
                              ? `已为「${target.title}」评定 ${nextRating} 星`
                              : `已清除「${target.title}」星级`
                          );
                        }}
                        className="cursor-pointer p-0.5 transition-transform hover:scale-125"
                      >
                        <Star
                          className={`size-3.5 ${
                            active
                              ? "fill-amber-300 text-amber-300"
                              : "text-white/30 hover:text-amber-200"
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="my-1 h-px bg-white/10" />
              <button
                type="button"
                onClick={() => deleteNodes([contextMenu.nodeId!])}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-red-400 hover:bg-red-500/20"
              >
                <Trash2 className="size-3.5" />
                <span>删除节点</span>
              </button>
            </>
          ) : (
            <>
              <div className="px-2.5 py-1 text-[10px] font-medium text-white/40">在此处添加节点</div>
              {(
                [
                  { cat: "创意剧本", kinds: ["text", "script"] },
                  { cat: "视觉生成", kinds: ["image", "video", "asset", "relight", "multiAngle", "comfy"] },
                  { cat: "音频与剪辑", kinds: ["audio", "smartEdit"] },
                  { cat: "导演与协作", kinds: ["threeD", "frame", "note"] },
                ] as Array<{ cat: string; kinds: NodeKind[] }>
              ).map((group) => (
                <div key={group.cat}>
                  <div className="px-2.5 pb-0.5 pt-1.5 text-[10px] font-semibold text-[#09caf5]/80">
                    {group.cat}
                  </div>
                  {group.kinds.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => addNodeAt(k, contextMenu.worldX, contextMenu.worldY)}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-white/90 hover:bg-white/10"
                >
                  {renderKindIcon(k)}
                  <span>{NODE_BLUEPRINTS[k].title}</span>
                </button>
                  ))}
                </div>
              ))}
              <div className="my-1 h-px bg-white/10" />
              <button
                type="button"
                onClick={() => {
                  pasteFromClipboard();
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-white/85 hover:bg-white/10"
              >
                <Copy className="size-3.5 text-white/60" />
                <span>粘贴已复制节点 (Cmd+V)</span>
              </button>
              <button
                type="button"
                onClick={handleAutoLayout}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[#04caf6] hover:bg-white/10"
              >
                <Wand2 className="size-3.5" />
                <span>自动整理画布</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* DOUBLE-CLICK / WIRE-DROP / PLUS-BUTTON QUICK NODE SEARCH PALETTE (全键盘 ↑↓/Enter 支持) */}
      {quickPalette && (
        <div
          style={{
            left: Math.max(16, Math.min(quickPalette.screenX, window.innerWidth - 310)),
            top: Math.max(68, Math.min(quickPalette.screenY, window.innerHeight - 360)),
          }}
          className="animate-float-in fixed z-50 w-[280px] overflow-hidden rounded-2xl border border-white/15 bg-[#16171d]/98 shadow-2xl backdrop-blur-xl"
        >
          <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2">
            <Sparkles className="size-3.5 text-[#09caf5]" />
            <input
              autoFocus
              type="text"
              value={quickSearch}
              onChange={(e) => {
                setQuickSearch(e.target.value);
                setQuickPaletteIdx(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") setQuickPalette(null);
                else if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setQuickPaletteIdx((i) => Math.min(i + 1, Math.max(0, filteredQuickNodes.length - 1)));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setQuickPaletteIdx((i) => Math.max(i - 1, 0));
                } else if (e.key === "Enter") {
                  const bp = filteredQuickNodes[quickPaletteIdx] || filteredQuickNodes[0];
                  if (bp) {
                    addNodeAt(
                      bp.kind,
                      quickPalette.worldX,
                      quickPalette.worldY - 40,
                      undefined,
                      quickPalette.fromPort,
                      quickPalette.connectTo
                    );
                    setQuickPalette(null);
                  }
                }
              }}
              placeholder={
                quickPalette.direction === "upstream"
                  ? "选择上游节点并自动连线 (回车确认)..."
                  : quickPalette.filterType
                  ? "选择下游节点并自动连线 (回车确认)..."
                  : "搜索并添加画布节点 (↑↓/回车)..."
              }
              className="w-full bg-transparent text-[12px] text-white placeholder:text-white/40 focus:outline-none"
            />
            <button
              type="button"
              aria-label="关闭快速添加节点弹窗"
              onClick={() => setQuickPalette(null)}
              className="cursor-pointer text-white/50 hover:text-white"
            >
              <X className="size-3.5" />
            </button>
          </div>
          <div className="max-h-[260px] space-y-1 overflow-y-auto p-1.5">
            {filteredQuickNodes.length === 0 ? (
              <div className="py-5 text-center text-[11px] text-white/40">无兼容节点</div>
            ) : (
              filteredQuickNodes.map((bp, i) => (
                <button
                  key={bp.kind}
                  type="button"
                  onMouseEnter={() => setQuickPaletteIdx(i)}
                  onClick={() => {
                    addNodeAt(
                      bp.kind,
                      quickPalette.worldX,
                      quickPalette.worldY - 40,
                      undefined,
                      quickPalette.fromPort,
                      quickPalette.connectTo
                    );
                    setQuickPalette(null);
                  }}
                  className={`flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
                    i === quickPaletteIdx ? "bg-[#08b6dd26] text-white" : "hover:bg-white/[0.06]"
                  }`}
                >
                  {renderKindIcon(bp.kind)}
                  <div className="min-w-0 flex-1">
                    <div className="text-[12px] font-medium text-white">{bp.title}</div>
                    <div className="truncate text-[10px] text-white/50">{bp.description}</div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* MOMO 风格 Cmd/Ctrl+K SPOTLIGHT 全局命令面板（同时搜索节点与工作流模板） */}
      {spotlightOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 pt-[12vh] backdrop-blur-xs"
          onClick={() => setSpotlightOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-float-in w-[min(480px,calc(100%-32px))] overflow-hidden rounded-2xl border border-[#09caf5]/40 bg-[#15161d]/98 shadow-[0_28px_72px_rgba(0,0,0,0.85)] backdrop-blur-xl"
          >
            <div className="flex items-center gap-2.5 border-b border-white/10 px-4 py-3">
              <Sparkles className="size-4 text-[#09caf5]" />
              <input
                autoFocus
                type="text"
                value={spotlightQuery}
                onChange={(e) => {
                  setSpotlightQuery(e.target.value);
                  setSpotlightIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setSpotlightOpen(false);
                  else if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setSpotlightIdx((i) => Math.min(i + 1, Math.max(0, spotlightItems.length - 1)));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setSpotlightIdx((i) => Math.max(i - 1, 0));
                  } else if (e.key === "Enter") {
                    const item = spotlightItems[spotlightIdx] || spotlightItems[0];
                    if (!item) return;
                    if (item.type === "node") {
                      const rect = viewportRef.current?.getBoundingClientRect();
                      const w = screenToWorld(
                        rect ? rect.left + rect.width * 0.5 : 500,
                        rect ? rect.top + rect.height * 0.45 : 300
                      );
                      const bp = NODE_BLUEPRINTS[item.kind];
                      addNodeAt(item.kind, w.x - bp.width / 2, w.y - bp.height / 2);
                    } else if (item.type === "customTpl") {
                      handleInsertCustomWorkflow(item.workflow);
                    } else {
                      pushHistory(projectRef.current);
                      setProject(item.template.build());
                      setSelectedIds([]);
                      showToast(`已加载「${item.template.name}」工作流模板`);
                    }
                    setSpotlightOpen(false);
                  }
                }}
                placeholder="Spotlight：搜索节点或工作流模板（↑↓ 选择，回车插入）..."
                className="w-full bg-transparent text-[13px] text-white placeholder:text-white/40 focus:outline-none"
              />
              <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white/55">Esc</kbd>
            </div>
            <div className="max-h-[340px] space-y-1 overflow-y-auto p-2">
              {spotlightItems.length === 0 ? (
                <div className="py-8 text-center text-[12px] text-white/40">没有匹配的节点或模板</div>
              ) : (
                spotlightItems.map((it, i) => (
                  <button
                    key={it.id}
                    type="button"
                    onMouseEnter={() => setSpotlightIdx(i)}
                    onClick={() => {
                      if (it.type === "node") {
                        const rect = viewportRef.current?.getBoundingClientRect();
                        const w = screenToWorld(
                          rect ? rect.left + rect.width * 0.5 : 500,
                          rect ? rect.top + rect.height * 0.45 : 300
                        );
                        const bp = NODE_BLUEPRINTS[it.kind];
                        addNodeAt(it.kind, w.x - bp.width / 2, w.y - bp.height / 2);
                      } else if (it.type === "customTpl") {
                        handleInsertCustomWorkflow(it.workflow);
                      } else {
                        pushHistory(projectRef.current);
                        setProject(it.template.build());
                        setSelectedIds([]);
                        showToast(`已加载「${it.template.name}」工作流模板`);
                      }
                      setSpotlightOpen(false);
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left transition-colors ${
                      i === spotlightIdx ? "bg-[#08b6dd26] text-white" : "hover:bg-white/[0.05]"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.06]">
                        {it.type === "node" ? (
                          renderKindIcon(it.kind)
                        ) : (
                          <Workflow className="size-4 text-[#09caf5]" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-[12.5px] font-medium text-white">{it.title}</div>
                        <div className="truncate text-[10.5px] text-white/48">{it.subtitle}</div>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-md bg-white/[0.07] px-1.5 py-0.5 text-[10px] text-white/60">
                      {it.badge}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* LIBTV 风格 `/` 选中节点斜杠魔法菜单 */}
      {slashMenuOpen && primarySelectedNode && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 pt-[16vh] backdrop-blur-xs"
          onClick={() => setSlashMenuOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-float-in w-[min(420px,calc(100%-32px))] overflow-hidden rounded-2xl border border-[#09caf5]/45 bg-[#15161d]/98 shadow-2xl backdrop-blur-xl"
          >
            <div className="flex items-center gap-2 border-b border-white/10 px-3.5 py-2.5">
              <Zap className="size-4 text-[#09caf5]" />
              <input
                autoFocus
                type="text"
                value={slashQuery}
                onChange={(e) => {
                  setSlashQuery(e.target.value);
                  setSlashIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setSlashMenuOpen(false);
                  else if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setSlashIdx((i) => Math.min(i + 1, Math.max(0, slashMagicActions.length - 1)));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setSlashIdx((i) => Math.max(i - 1, 0));
                  } else if (e.key === "Enter") {
                    const hit = slashMagicActions[slashIdx] || slashMagicActions[0];
                    if (hit) {
                      setSlashMenuOpen(false);
                      void handleFloatingAction(hit.action, primarySelectedNode);
                    }
                  }
                }}
                placeholder={`针对「${primarySelectedNode.title}」执行快捷魔法动作...`}
                className="w-full bg-transparent text-[12.5px] text-white placeholder:text-white/40 focus:outline-none"
              />
              <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white/55">/</kbd>
            </div>
            <div className="max-h-[280px] space-y-1 overflow-y-auto p-2">
              {slashMagicActions.map((act, i) => (
                <button
                  key={act.id}
                  type="button"
                  onMouseEnter={() => setSlashIdx(i)}
                  onClick={() => {
                    setSlashMenuOpen(false);
                    void handleFloatingAction(act.action, primarySelectedNode);
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition-colors ${
                    i === slashIdx ? "bg-[#08b6dd26] text-white" : "hover:bg-white/[0.05]"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[12px] font-medium text-white">{act.label}</div>
                    <div className="truncate text-[10.5px] text-white/50">{act.desc}</div>
                  </div>
                  <span className="shrink-0 text-[10px] text-[#09caf5]">回车执行</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* BEFORE/AFTER COMPARE IMAGE LIGHTBOX (MOMO 风格对比滑块灯箱) */}
      <CompareLightbox lightbox={lightbox} onClose={() => setLightbox(null)} />

      {/* KEYBOARD SHORTCUTS MODAL */}
      {shortcutsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={() => setShortcutsOpen(false)}
        >
          <div
            className="animate-float-in w-full max-w-[460px] rounded-2xl border border-white/15 bg-[#16171d] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-semibold text-white">画布快捷键与手势指南</h3>
              <button
                type="button"
                aria-label="关闭画布快捷键指南"
                onClick={() => setShortcutsOpen(false)}
                className="cursor-pointer rounded p-1 text-white/50 hover:text-white"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="mt-4 max-h-[65vh] space-y-1.5 overflow-y-auto pr-1 text-[12px]">
              {[
                ["Cmd/Ctrl + K", "Spotlight 搜索节点与工作流模板"],
                ["/", "选中节点呼出 LibTV 快捷魔法菜单"],
                ["Tab", "沉浸专注模式（隐藏全部侧栏与顶栏）"],
                ["拖近另一节点", "MOMO 风格贴近自动连线（≤90px 松手即连）"],
                ["拖线落到目标节点身上", "强吸附自动接入匹配端口（支持反向拖输入口）"],
                ["悬停连线中点", "浮出剪刀钮 ✂ 一键剪断连线"],
                ["拖入/粘贴本地媒体", "拖放图片/视频/音频或 Cmd+V 粘贴截图直建节点"],
                ["V / H / 空格+拖拽", "选择工具 / 抓手工具 / 临时平移画布"],
                ["Ctrl/Cmd + 滚轮", "以指针为中心平滑缩放画布"],
                ["Alt + 拖拽节点", "原地快速复制并拖拽新节点"],
                ["Ctrl/Cmd + F", "搜索并飞越定位画布节点"],
                ["Cmd/Ctrl + A / C / V / D", "全选 / 跨画布复制粘贴（保留连线）/ 复制"],
                ["Cmd/Ctrl + G / A", "编组画框 / 一键对齐多选节点"],
                ["F / Shift + 2", "适应全局视野 / 聚焦当前选中节点"],
                ["Cmd/Ctrl + Z / Y", "撤销 / 重做（含清空画布恢复）"],
                ["Delete / Backspace", "删除选中的节点或连线"],
              ].map(([k, desc]) => (
                <div
                  key={k}
                  className="flex items-center justify-between gap-3 rounded-lg bg-white/[0.04] px-3 py-1.5"
                >
                  <span className="text-white/75">{desc}</span>
                  <kbd className="shrink-0 rounded bg-white/10 px-2 py-0.5 font-mono text-[10.5px] text-[#09caf5]">
                    {k}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Toast（顶部居中，绝不与底部指令台或控制栏重叠） */}
      {toastMsg && (
        <div className="pointer-events-none fixed left-1/2 top-[68px] z-50 -translate-x-1/2 rounded-full border border-[#04caf6]/40 bg-[#181920]/96 px-4 py-2 text-[12px] text-white shadow-2xl backdrop-blur-md">
          {toastMsg}
        </div>
      )}
    </div>
  );
}

