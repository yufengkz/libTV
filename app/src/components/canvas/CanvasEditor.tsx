"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Activity,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  Bot,
  Box,
  Copy,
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
  Maximize2,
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
  Trash2,
  Type,
  Undo2,
  Upload,
  Users,
  Video,
  Wand2,
  Workflow,
  X,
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
import { CanvasNodeCard } from "./CanvasNodeCard";
import { AgentSidebar } from "./AgentSidebar";
import { InspectorPanel } from "./InspectorPanel";
import { SettingsModal } from "./SettingsModal";
import { TaskQueueDrawer } from "./TaskQueueDrawer";
import { FloatingActionType, FloatingNodeToolbar } from "./FloatingNodeToolbar";
import { CreationOmnibar, OmnibarGeneratePayload } from "./CreationOmnibar";

type ToolMode = "select" | "pan";
type LeftDrawerTab = null | "add" | "projects" | "templates" | "assets" | "layers";
type EdgeStyle = "bezier" | "step";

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
  const [lightbox, setLightbox] = useState<{ url: string; title: string } | null>(null);

  // 全栈增强状态：模型配置、任务队列、可复用工作流、Agent 加载态与全链路取消信号
  const [appConfig, setAppConfig] = useState<AppConfig | null>(null);
  const [usageSummary, setUsageSummary] = useState<UsageSummary | null>(null);
  const [detectedFfmpeg, setDetectedFfmpeg] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [taskDrawerOpen, setTaskDrawerOpen] = useState(false);
  const [jobs, setJobs] = useState<GenJob[]>([]);
  const [customWorkflows, setCustomWorkflows] = useState<ReusableWorkflowTemplate[]>([]);
  const [agentBusy, setAgentBusy] = useState(false);
  const [dismissedOmnibarNodeId, setDismissedOmnibarNodeId] = useState<string | null>(null);
  const [floatingBusyAction, setFloatingBusyAction] = useState<string | null>(null);
  const [edgesHidden, setEdgesHidden] = useState(false);
  const [projectSearch, setProjectSearch] = useState("");
  const [nodeSearchOpen, setNodeSearchOpen] = useState(false);
  const [nodeSearchQuery, setNodeSearchQuery] = useState("");
  const pipelineAbortRef = useRef<AbortController | null>(null);
  const saveTimerRef = useRef<number | null>(null);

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
        const allProjects = res.projects.length > 0 ? res.projects : stored;
        if (allProjects.length > 0) setSavedProjects(allProjects);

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
    apiClient
      .saveProject(cleanForSave, keepalive)
      .then((res) => {
        if (Array.isArray(res.projects)) setSavedProjects(res.projects);
        setAutoSaveLabel("已自动保存");
      })
      .catch(() => {
        setAutoSaveLabel("已存本地");
      });
  }, []);

  // Auto-save to localStorage + 本地服务端磁盘（初始化恢复完成后才允许写入，防止空模板覆盖用户项目）
  useEffect(() => {
    if (!hydratedRef.current) return;
    setAutoSaveLabel("保存中...");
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

  // Multi-node alignment & horizontal distribution
  const alignSelectedNodes = useCallback(
    (mode: "left" | "top" | "distributeX") => {
      const targets = projectRef.current.nodes.filter((n) => selectedIds.includes(n.id));
      if (targets.length < 2) return;
      pushHistory(projectRef.current);
      if (mode === "left") {
        const minX = Math.min(...targets.map((n) => n.x));
        setProject((cur) => ({
          ...cur,
          nodes: cur.nodes.map((n) => (selectedIds.includes(n.id) ? { ...n, x: minX } : n)),
        }));
      } else if (mode === "top") {
        const minY = Math.min(...targets.map((n) => n.y));
        setProject((cur) => ({
          ...cur,
          nodes: cur.nodes.map((n) => (selectedIds.includes(n.id) ? { ...n, y: minY } : n)),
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
      const firstFrameUrl =
        getNodeImg(firstFrameEdge?.sourceId) || node.data.firstFrameUrl || upstreamImages[0];
      const tailFrameUrl = getNodeImg(tailFrameEdge?.sourceId) || node.data.tailFrameUrl;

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

            const res = await apiClient.generateImage(
              {
                prompt: compiledPrompt,
                negativePrompt: node.data.negativePrompt,
                providerId: node.data.providerId,
                model: node.data.model,
                aspectRatio: node.data.aspectRatio,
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
              cacheFingerprint: fingerprint,
              usedRealApi: true,
              lastError: undefined,
              lastRunMs: Date.now() - startedAt,
            });
          } else if (node.kind === "video") {
            const created = await apiClient.createVideo(
              {
                prompt: `${effectivePrompt}，运镜：${node.data.cameraMove || "推镜 Dolly In"}`,
                providerId: node.data.providerId,
                model: node.data.model,
                duration: node.data.duration || 5,
                aspectRatio: node.data.aspectRatio,
                firstFrameUrl,
                tailFrameUrl,
              },
              opts?.signal
            );
            let finalVideoUrl = created.videoUrl;
            if (!finalVideoUrl && created.taskId) {
              for (let poll = 0; poll < 150; poll++) {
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
              ? "未配置模型 API Key，请点击右上角齿轮「设置」配置渠道"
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
    [appConfig, showToast, updateNode, updateNodeData, upsertJob]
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

  // Auto-Layout DAG into neat left-to-right columns
  const handleAutoLayout = useCallback(() => {
    pushHistory(projectRef.current);
    setProject((cur) => {
      const workNodes = cur.nodes.filter((n) => n.kind !== "frame" && n.kind !== "note");
      const frameNodes = cur.nodes.filter((n) => n.kind === "frame");
      const noteNodes = cur.nodes.filter((n) => n.kind === "note");
      const depth = new Map<string, number>();
      workNodes.forEach((n) => depth.set(n.id, 0));

      for (let pass = 0; pass < workNodes.length; pass++) {
        cur.edges.forEach((e) => {
          const dSrc = depth.get(e.sourceId) ?? 0;
          const dTgt = depth.get(e.targetId) ?? 0;
          if (dTgt <= dSrc) depth.set(e.targetId, dSrc + 1);
        });
      }

      const columns = new Map<number, CanvasNode[]>();
      workNodes.forEach((n) => {
        const col = depth.get(n.id) ?? 0;
        if (!columns.has(col)) columns.set(col, []);
        columns.get(col)!.push(n);
      });

      const laidOut: CanvasNode[] = [];
      const sortedCols = [...columns.keys()].sort((a, b) => a - b);
      let cursorX = 80;
      sortedCols.forEach((colIdx) => {
        const list = columns.get(colIdx)!;
        let cursorY = 90;
        let colMaxW = 320;
        list.forEach((n) => {
          laidOut.push({ ...n, x: cursorX, y: cursorY });
          cursorY += n.height + 56;
          colMaxW = Math.max(colMaxW, n.width);
        });
        cursorX += colMaxW + 96;
      });

      // 将团队批注便签整齐排布在最右侧独立批注列，避免压盖任何工作流节点
      let noteY = 90;
      const laidOutNotes = noteNodes.map((n) => {
        const placed = { ...n, x: cursorX, y: noteY };
        noteY += n.height + 40;
        return placed;
      });

      return { ...cur, nodes: [...frameNodes, ...laidOut, ...laidOutNotes] };
    });
    showToast("已按拓扑链路自动整理画布布局");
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

      shots.slice(0, 3).forEach((shot, i) => {
        const rowY = startY + i * 390;
        const imgNode = createNode("image", startX, rowY, {
          title: `${shot.shotNo} · ${shot.shotSize}`,
          data: {
            prompt: shot.description,
            model: "Seedream 5.5",
          },
        });
        const vidNode = createNode("video", startX + 410, rowY, {
          title: `${shot.shotNo} · MAGI-2`,
          data: {
            prompt: shot.description,
            model: "MAGI-2",
            cameraMove:
              (shot.cameraMove as CanvasNodeData["cameraMove"]) || "推镜 Dolly In",
            duration: 5,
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
      showToast(`已从剧本自动展开 ${Math.min(3, shots.length)} 组镜头并接入智能剪辑！`);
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

  // 仿 LibTV 节点上方悬浮快捷加工工具栏动作处理（FFmpeg 真实分离音视频 / 逐帧拉片 / 去字幕 + 派生节点）
  const handleFloatingAction = useCallback(
    async (action: FloatingActionType, node: CanvasNode) => {
      const videoUrl = node.data.generatedVideoUrl;
      const imgUrl =
        node.data.generatedImages?.[node.data.activeImageIndex || 0] ||
        node.data.uploadedUrl;

      if (action === "fullscreen" && imgUrl) {
        setLightbox({ url: imgUrl, title: node.title });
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

  // Keyboard shortcuts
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

      // 拦截浏览器整页缩放快捷键 Ctrl/Cmd + (+ / - / 0)，改为缩放画布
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
        // 方案 A4：Ctrl+F 打开画布节点搜索跳转
        if (e.key.toLowerCase() === "f") {
          e.preventDefault();
          setNodeSearchOpen(true);
          setNodeSearchQuery("");
          return;
        }
      }

      if (e.key === "Escape") {
        setContextMenu(null);
        setQuickPalette(null);
        setConnecting(null);
        setShortcutsOpen(false);
        setSettingsOpen(false);
        setLightbox(null);
        setNodeSearchOpen(false);
        return;
      }

      if (isInput) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        duplicateNodes(selectedIds);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "c") {
        const ns = projectRef.current.nodes.filter((n) => selectedIds.includes(n.id));
        const idSet = new Set(selectedIds);
        const es = projectRef.current.edges.filter(
          (edge) => idSet.has(edge.sourceId) && idSet.has(edge.targetId)
        );
        if (ns.length > 0) {
          clipboardRef.current = { nodes: ns, edges: es };
          showToast(`已复制 ${ns.length} 个节点`);
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "v") {
        if (clipboardRef.current && clipboardRef.current.nodes.length > 0) {
          e.preventDefault();
          duplicateNodes(clipboardRef.current.nodes.map((n) => n.id));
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
      } else if (e.key.toLowerCase() === "v") {
        setToolMode("select");
      } else if (e.key.toLowerCase() === "h") {
        setToolMode("pan");
      } else if (e.key.toLowerCase() === "f") {
        handleFitView();
      } else if (e.key === "Escape") {
        setContextMenu(null);
        setQuickPalette(null);
        setConnecting(null);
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

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [
    selectedIds,
    selectedEdgeId,
    handleUndo,
    handleRedo,
    duplicateNodes,
    deleteNodes,
    groupSelectionIntoFrame,
    handleFitView,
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
      const target = e.target as HTMLElement | null;
      if (target) {
        const scrollable = target.closest("textarea, [data-scrollable], .overflow-y-auto");
        if (scrollable && scrollable !== vp) {
          const el = scrollable as HTMLElement;
          if (el.scrollHeight > el.clientHeight + 2) {
            return;
          }
        }
      }

      e.preventDefault();
      const dx = e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX;
      const dy = e.shiftKey && e.deltaX === 0 ? 0 : e.deltaY;
      setProject((cur) => ({
        ...cur,
        viewport: {
          ...cur.viewport,
          x: cur.viewport.x - dx,
          y: cur.viewport.y - dy,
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
    setDismissedOmnibarNodeId(null);

    const isPanning = toolMode === "pan" || spacePressed || e.button === 1;
    if (isPanning) {
      e.preventDefault(); // 阻止 Windows 浏览器中键自动滚屏圆圈
      const startX = e.clientX;
      const startY = e.clientY;
      const origVp = { ...projectRef.current.viewport };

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
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Dragging one or multiple nodes (with magnetic snap alignment & Frame child movement)
  const handleNodePointerDown = (e: React.PointerEvent, nodeId: string) => {
    if (e.button !== 0 || toolMode === "pan" || spacePressed) return;
    e.stopPropagation();
    setContextMenu(null);
    setQuickPalette(null);
    setSelectedEdgeId(null);
    setDismissedOmnibarNodeId(null);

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

    // 方案 A4：按住 Alt + 拖动节点时，原地快速复制并直接拖拽新副本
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

    const onMove = (ev: PointerEvent) => {
      const zoom = projectRef.current.viewport.zoom;
      let dx = (ev.clientX - startClientX) / zoom;
      let dy = (ev.clientY - startClientY) / zoom;

      if (!moved && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
        moved = true;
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
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Dragging wire from a port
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

    const onMove = (ev: PointerEvent) => {
      const w = screenToWorld(ev.clientX, ev.clientY);
      setConnecting((c) => (c ? { ...c, cursorX: w.x, cursorY: w.y } : null));
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      // If dropped on empty space from an output port, open quick compatible node palette
      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      const isOnPort = el?.getAttribute("aria-label")?.includes("端口");
      if (!isOnPort && dir === "out") {
        const w = screenToWorld(ev.clientX, ev.clientY);
        setQuickPalette({
          screenX: ev.clientX,
          screenY: ev.clientY,
          worldX: w.x,
          worldY: w.y,
          filterType: port.type,
          fromPort: { nodeId, portId: port.id, type: port.type },
        });
        setQuickSearch("");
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

    const compatible =
      sourceType === destType || (sourceType === "3d" && destType === "image");

    if (!compatible) {
      showToast("端口数据类型不匹配，请连接到相同颜色类型的端口");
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
      case "frame":
        return <Frame className={cls} style={{ color: "#09caf5" }} />;
      case "note":
        return <StickyNote className={cls} style={{ color: "#fbbf24" }} />;
    }
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#101012] text-[#f7f7f7]">
      {/* TOP CANVAS HEADER BAR */}
      <header className="z-40 flex h-[60px] shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#141414] px-4 py-3">
        {/* Left: Brand + Editable Project Name + Save Status */}
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex items-center gap-2">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#09caf5] to-[#147dff] text-[#04202f]">
              <Film className="size-4 stroke-[2.5]" />
            </span>
            <span className="hidden text-[16px] font-bold italic tracking-tight text-[#f7f7f7] md:inline">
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
            className="w-[150px] truncate rounded px-1.5 py-1 text-[15px] font-semibold text-[#f7f7f7] hover:bg-white/[0.06] focus:bg-white/10 focus:outline-none sm:w-[230px]"
          />

          <span className="hidden shrink-0 whitespace-nowrap rounded bg-[#363636] px-2 py-[3px] text-[11px] text-[#a8a8a8] md:inline">
            {autoSaveLabel}
          </span>
        </div>

        {/* Center: Undo / Redo / Auto Layout / Group / Edge Style / Snap / Import-Export */}
        <div className="hidden shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-white/[0.08] bg-[#101014] p-1 lg:flex">
          <button
            type="button"
            disabled={past.length === 0}
            onClick={handleUndo}
            aria-label="撤销"
            title="撤销 (Cmd+Z)"
            className="flex size-7 cursor-pointer items-center justify-center rounded-md text-white/80 hover:bg-white/10 disabled:opacity-30"
          >
            <Undo2 className="size-3.5" />
          </button>
          <button
            type="button"
            disabled={future.length === 0}
            onClick={handleRedo}
            aria-label="重做"
            title="重做 (Cmd+Shift+Z)"
            className="flex size-7 cursor-pointer items-center justify-center rounded-md text-white/80 hover:bg-white/10 disabled:opacity-30"
          >
            <Redo2 className="size-3.5" />
          </button>
          <span className="mx-0.5 h-4 w-px bg-white/10" />
          <button
            type="button"
            onClick={handleAutoLayout}
            className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-2 text-[11px] text-white/85 hover:bg-white/10"
          >
            <LayoutGrid className="size-3.5 text-[#09caf5]" />
            <span>整理画布</span>
          </button>
          <button
            type="button"
            onClick={groupSelectionIntoFrame}
            className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-2 text-[11px] text-white/85 hover:bg-white/10"
          >
            <Frame className="size-3.5 text-[#09caf5]" />
            <span>编组画框</span>
          </button>
          <button
            type="button"
            onClick={() => setEdgeStyle((s) => (s === "bezier" ? "step" : "bezier"))}
            title="切换连线样式：贝塞尔曲线 / 直角折线"
            className={`inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-2 text-[11px] hover:bg-white/10 ${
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
            title="磁吸对齐辅助线开关"
            className={`flex size-7 cursor-pointer items-center justify-center rounded-md hover:bg-white/10 ${
              snapEnabled ? "text-[#09caf5]" : "text-white/40"
            }`}
          >
            <Magnet className="size-3.5" />
          </button>
          <span className="mx-0.5 h-4 w-px bg-white/10" />
          <button
            type="button"
            onClick={handleExportJson}
            aria-label="导出工作流 JSON"
            title="导出工作流 JSON"
            className="flex size-7 cursor-pointer items-center justify-center rounded-md text-white/75 hover:bg-white/10 hover:text-white"
          >
            <Download className="size-3.5" />
          </button>
          <label
            title="导入工作流 JSON"
            className="flex size-7 cursor-pointer items-center justify-center rounded-md text-white/75 hover:bg-white/10 hover:text-white"
          >
            <Upload className="size-3.5" />
            <input aria-label="导入工作流 JSON" type="file" accept=".json" onChange={handleImportJson} className="hidden" />
          </label>
        </div>

        {/* Right: Agent Toggle + Workflow + Queue + Settings + Inspector + Run All */}
        <div className="flex shrink-0 items-center gap-1.5">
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
                : "border-white/15 bg-white/[0.06] text-white hover:bg-white/10"
            }`}
          >
            <Bot className="size-3.5" />
            <span className="hidden sm:inline">AI Agent</span>
          </button>

          <button
            type="button"
            onClick={handleSaveSelectionAsWorkflow}
            title="将当前选中（或全部）节点封装为可复用工作流模板"
            className="hidden h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] px-2 text-[11px] text-white/80 hover:border-[#09caf5]/50 hover:text-white xl:inline-flex"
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
                : "border-white/10 bg-white/[0.05] text-white/70 hover:text-white"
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
            className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] text-white/80 hover:border-[#09caf5]/60 hover:text-[#04caf6]"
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
                : "border-white/10 bg-white/[0.05] text-white/70 hover:text-white"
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
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#09caf5] px-2.5 text-[12px] font-semibold text-[#04202f] transition-colors hover:bg-[#5ddcff] sm:px-3"
            >
              <Play className="size-3.5 fill-current" />
              <span className="sm:hidden">运行</span>
              <span className="hidden sm:inline">一键运行工作流</span>
            </button>
          )}
        </div>
      </header>

      {/* BODY: Left Rail + Collapsible Left Drawer + Infinite Canvas + Right Inspector/Agent */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Left Slim Tool Rail */}
        <nav
          aria-label="画布工具导航"
          className="z-30 flex w-[52px] shrink-0 flex-col items-center justify-between border-r border-white/[0.08] bg-[#121212] py-3"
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
                  className={`flex size-9 cursor-pointer items-center justify-center rounded-xl transition-colors ${
                    active
                      ? "bg-[#09caf5] text-[#04202f]"
                      : "text-white/65 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Icon className="size-4" />
                </button>
              );
            })}
          </div>

          <button
            type="button"
            aria-label="画布快捷键指南"
            title="画布快捷键指南"
            onClick={() => setShortcutsOpen(true)}
            className="flex size-9 cursor-pointer items-center justify-center rounded-xl text-white/55 hover:bg-white/10 hover:text-white"
          >
            <HelpCircle className="size-4" />
          </button>
        </nav>

        {/* Collapsible Left Drawer (overlay on mobile/tablet, docked on desktop >= 1024px) */}
        {leftDrawer && (
          <aside className="absolute inset-y-0 left-[52px] z-30 flex h-full w-[250px] shrink-0 flex-col border-r border-white/[0.08] bg-[#121212]/95 shadow-2xl backdrop-blur-md lg:static lg:z-20 lg:shadow-none">
            <div className="flex items-center justify-between border-b border-white/[0.08] px-3.5 py-3">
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
              {leftDrawer === "add" &&
                (["创意剧本", "视觉生成", "音频与剪辑", "导演与协作"] as const).map((cat) => (
                  <div key={cat} className="space-y-1.5">
                    <div className="px-1 text-[11px] font-medium text-white/45">{cat}</div>
                    {nodeKindList
                      .filter((bp) => bp.category === cat)
                      .map((bp) => (
                        <button
                          key={bp.kind}
                          type="button"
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
                          className="flex w-full cursor-pointer items-start gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.03] p-2.5 text-left transition-colors hover:border-[#09caf5]/45 hover:bg-[#08b6dd14]"
                        >
                          <div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.07]">
                            {renderKindIcon(bp.kind)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-[12px] font-medium text-white">{bp.title}</div>
                            <div className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-white/50">
                              {bp.description}
                            </div>
                          </div>
                        </button>
                      ))}
                  </div>
                ))}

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
            backgroundImage: `radial-gradient(rgba(255,255,255,0.14) ${Math.max(1, 1.15 * project.viewport.zoom)}px, transparent 0)`,
            backgroundSize: `${24 * project.viewport.zoom}px ${24 * project.viewport.zoom}px`,
            backgroundPosition: `${project.viewport.x}px ${project.viewport.y}px`,
            cursor:
              toolMode === "pan" || spacePressed
                ? "grab"
                : connecting
                ? "crosshair"
                : "default",
          }}
          className="relative flex-1 select-none touch-none overflow-hidden bg-[#0e0f12]"
        >
          {/* World Transform Container */}
          <div
            style={{
              transform: `translate(${project.viewport.x}px, ${project.viewport.y}px) scale(${project.viewport.zoom})`,
              transformOrigin: "0 0",
            }}
            className="absolute left-0 top-0 h-0 w-0"
          >
            {/* SVG Edges Layer */}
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
                const isActive = tgt.status === "running" || src.status === "running";
                const midX = (p1.x + p2.x) / 2;
                const midY = (p1.y + p2.y) / 2;

                return (
                  <g key={edge.id}>
                    {/* Hit target */}
                    <path
                      d={d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={14}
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
                      strokeOpacity={isSel ? 1 : 0.78}
                      strokeWidth={isSel ? 3 : 2.2}
                    />
                    {/* Animated pulse overlay when running */}
                    {isActive && (
                      <path
                        d={d}
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth={2.5}
                        className="animate-edge-flow"
                      />
                    )}
                    {/* Midpoint delete pill when selected */}
                    {isSel && (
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
                        }}
                      >
                        <circle r={11} fill="#ef4444" stroke="#ffffff" strokeWidth={1.5} />
                        <text
                          textAnchor="middle"
                          dy="4"
                          fill="#ffffff"
                          fontSize="12"
                          fontWeight="bold"
                        >
                          ×
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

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
                    strokeWidth={2.5}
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
                  upstreamPrompt={upPrompt}
                  upstreamImages={upImages}
                  connectedVideoNodes={connectedVideos}
                  connectedAudioUrl={connectedAudioNode?.data.generatedAudioUrl}
                  hasConnectedAudio={hasAudio}
                  projectName={project.name}
                  appConfig={appConfig}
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
                  onResizeFramePointerDown={handleResizeFramePointerDown}
                  onContextMenuNode={(e, id) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setSelectedIds([id]);
                    const w = screenToWorld(e.clientX, e.clientY);
                    setContextMenu({
                      screenX: e.clientX,
                      screenY: e.clientY,
                      worldX: w.x,
                      worldY: w.y,
                      nodeId: id,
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
                  onLightboxImage={(url, title) => setLightbox({ url, title })}
                  onSplitGridImage={handleSplitGridImage}
                  onExtendVideoLastFrame={handleExtendVideoLastFrame}
                  onQuickDeriveFromText={handleQuickDeriveFromText}
                  onQuickAddAround={handleQuickAddAround}
                  onOpenSettings={() => setSettingsOpen(true)}
                  onSelectNode={(id) => setSelectedIds([id])}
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
                className="pointer-events-none absolute z-40 rounded border border-[#09caf5] bg-[#09caf5]/15"
              />
            )}
          </div>

          {/* SELECTED NODE FLOATING ACTION BAR (红框1：节点正上方悬浮快捷加工条，自动边界避让 + 靠顶自动下翻) */}
          {primarySelectedNode &&
            (primarySelectedNode.kind === "video" ||
              primarySelectedNode.kind === "image" ||
              primarySelectedNode.kind === "asset") &&
            (() => {
              const vpW = viewportRef.current?.clientWidth || 1000;
              const vpH = viewportRef.current?.clientHeight || 760;
              const zoom = project.viewport.zoom;
              const rawCenterX =
                project.viewport.x +
                (primarySelectedNode.x + primarySelectedNode.width / 2) * zoom;
              const estHalfW = Math.min(300, Math.max(160, (vpW - 24) / 2));
              const safeLeft = Math.max(
                estHalfW + 12,
                Math.min(rawCenterX, vpW - estHalfW - 12)
              );
              const nodeScreenTop = project.viewport.y + primarySelectedNode.y * zoom;
              const nodeScreenBottom =
                project.viewport.y +
                (primarySelectedNode.y + primarySelectedNode.height) * zoom;
              const preferTop = nodeScreenTop - 50;
              const safeTop =
                preferTop < 12
                  ? Math.min(vpH - 120, Math.max(12, nodeScreenBottom + 10))
                  : Math.min(vpH - 120, preferTop);
              return (
                <div
                  style={{ left: safeLeft, top: safeTop }}
                  className="pointer-events-none absolute z-30 max-w-[calc(100%-24px)] -translate-x-1/2 overflow-x-auto"
                >
                  <FloatingNodeToolbar
                    node={primarySelectedNode}
                    busyAction={floatingBusyAction}
                    onAction={handleFloatingAction}
                  />
                </div>
              );
            })()}

          {/* LIBTV NODE-CONTEXT CREATION BAR（仅在单选文本/图片/视频节点时，跟随该节点正下方弹出；点空白处自动隐藏） */}
          {selectedIds.length === 1 &&
            primarySelectedNode &&
            (() => {
              const vpW = viewportRef.current?.clientWidth || 1000;
              const vpH = viewportRef.current?.clientHeight || 760;
              const zoom = project.viewport.zoom;
              const rawCenterX =
                project.viewport.x +
                (primarySelectedNode.x + primarySelectedNode.width / 2) * zoom;
              const estHalfW =
                primarySelectedNode.kind === "text"
                  ? Math.min(260, (vpW - 32) / 2)
                  : Math.min(300, (vpW - 32) / 2);
              const safeLeft = Math.max(
                estHalfW + 16,
                Math.min(rawCenterX, vpW - estHalfW - 16)
              );
              const nodeScreenBottom =
                project.viewport.y +
                (primarySelectedNode.y + primarySelectedNode.height) * zoom;
              const estPanelH = primarySelectedNode.kind === "text" ? 195 : 265;
              const safeTop = Math.max(
                16,
                Math.min(nodeScreenBottom + 12, vpH - estPanelH - 72)
              );
              return (
                <CreationOmnibar
                  selectedNode={primarySelectedNode}
                  dismissed={dismissedOmnibarNodeId === primarySelectedNode.id}
                  onDismiss={() => setDismissedOmnibarNodeId(primarySelectedNode.id)}
                  anchorStyle={{ left: safeLeft, top: safeTop }}
                  allNodes={project.nodes}
                  savedAssets={savedAssets}
                  appConfig={appConfig}
                  onGenerate={handleOmnibarGenerate}
                  onUpdateNodeData={updateNodeData}
                  onNotify={showToast}
                />
              );
            })()}

          {/* BOTTOM FLOATING CANVAS CONTROL DOCK */}
          <div className="absolute bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-2xl border border-white/10 bg-[#17171b]/95 p-1.5 shadow-2xl backdrop-blur-md">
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
              title="快速添加节点（也可双击画布空白处）"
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
              title="缩小画布"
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
            <button
              type="button"
              aria-label="重置缩放为 100%"
              title="重置为 100%"
              onClick={() =>
                setProject((cur) => ({
                  ...cur,
                  viewport: { ...cur.viewport, zoom: 1 },
                }))
              }
              className="min-w-[42px] shrink-0 cursor-pointer rounded-lg px-1 py-1 text-center font-mono text-[11px] text-white/85 hover:bg-white/10"
            >
              {Math.round(project.viewport.zoom * 100)}%
            </button>
            <button
              type="button"
              aria-label="放大画布"
              title="放大画布"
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

            {/* 方案 A4：隐藏 / 显示连线 */}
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

            {/* 方案 A4：Ctrl+F 画布节点搜索跳转 */}
            <button
              type="button"
              aria-label="搜索画布节点"
              title="搜索并定位画布节点 (Ctrl+F)"
              onClick={() => {
                setNodeSearchOpen(true);
                setNodeSearchQuery("");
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

          {/* BOTTOM-RIGHT INTERACTIVE CLICK-TO-JUMP MINIMAP */}
          <div className="absolute bottom-4 right-4 z-20 hidden overflow-hidden rounded-xl border border-white/10 bg-[#141418]/90 p-1.5 shadow-xl backdrop-blur-md lg:block">
            <div className="mb-1 flex items-center justify-between px-1 text-[9px] text-white/45">
              <span>小地图（点击跳转）</span>
              <span>{project.nodes.length} 节点 · {project.edges.length} 连线</span>
            </div>
            <svg
              width={156}
              height={92}
              onPointerDown={(e) => {
                e.stopPropagation();
                const svgRect = e.currentTarget.getBoundingClientRect();
                const vpRect = viewportRef.current?.getBoundingClientRect();
                if (!vpRect) return;
                const jumpTo = (clientX: number, clientY: number) => {
                  const mx = clientX - svgRect.left;
                  const my = clientY - svgRect.top;
                  const worldX = minimapBounds.minX + (mx / 156) * minimapBounds.width;
                  const worldY = minimapBounds.minY + (my / 92) * minimapBounds.height;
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
              className="cursor-crosshair rounded-lg bg-[#0b0c10]"
            >
              {project.nodes.map((n) => {
                const rx = ((n.x - minimapBounds.minX) / minimapBounds.width) * 156;
                const ry = ((n.y - minimapBounds.minY) / minimapBounds.height) * 92;
                const rw = Math.max(5, (n.width / minimapBounds.width) * 156);
                const rh = Math.max(4, (n.height / minimapBounds.height) * 92);
                const isSel = selectedIds.includes(n.id);
                return (
                  <rect
                    key={n.id}
                    x={rx}
                    y={ry}
                    width={rw}
                    height={rh}
                    rx={2}
                    fill={
                      n.kind === "frame"
                        ? "rgba(9,202,245,0.14)"
                        : isSel
                        ? "#09caf5"
                        : "rgba(255,255,255,0.38)"
                    }
                    stroke={isSel ? "#ffffff" : "none"}
                    strokeWidth={0.8}
                  />
                );
              })}
              {/* Live viewport indicator box */}
              {viewportRef.current && (() => {
                const r = viewportRef.current.getBoundingClientRect();
                const vx1 = (-project.viewport.x / project.viewport.zoom - minimapBounds.minX) / minimapBounds.width * 156;
                const vy1 = (-project.viewport.y / project.viewport.zoom - minimapBounds.minY) / minimapBounds.height * 92;
                const vw = (r.width / project.viewport.zoom / minimapBounds.width) * 156;
                const vh = (r.height / project.viewport.zoom / minimapBounds.height) * 92;
                return (
                  <rect
                    x={vx1}
                    y={vy1}
                    width={Math.max(12, vw)}
                    height={Math.max(8, vh)}
                    rx={2}
                    fill="rgba(9,202,245,0.08)"
                    stroke="#09caf5"
                    strokeWidth={1}
                  />
                );
              })()}
            </svg>
          </div>

          {/* FLOATING MULTI-SELECTION ALIGNMENT BAR */}
          {selectedIds.length >= 2 && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute left-1/2 top-3 z-30 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-[#09caf5]/40 bg-[#17171d]/95 px-2 py-1.5 text-[11px] shadow-2xl backdrop-blur-md"
            >
              <span className="px-1.5 font-medium text-[#09caf5]">
                已选 {selectedIds.length} 个节点
              </span>
              <span className="h-3.5 w-px bg-white/10" />
              <button
                type="button"
                title="左对齐"
                onClick={() => alignSelectedNodes("left")}
                className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-white/80 hover:bg-white/10 hover:text-white"
              >
                <AlignStartVertical className="size-3.5" />
              </button>
              <button
                type="button"
                title="顶对齐"
                onClick={() => alignSelectedNodes("top")}
                className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-white/80 hover:bg-white/10 hover:text-white"
              >
                <AlignStartHorizontal className="size-3.5" />
              </button>
              <button
                type="button"
                title="水平均匀排列"
                onClick={() => alignSelectedNodes("distributeX")}
                className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-white/80 hover:bg-white/10 hover:text-white"
              >
                <AlignHorizontalDistributeCenter className="size-3.5" />
              </button>
              <span className="h-3.5 w-px bg-white/10" />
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
                title="复制选中"
              >
                <Copy className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => deleteNodes(selectedIds)}
                className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-red-400 hover:bg-red-500/20"
                title="删除选中"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          )}

          {/* Canvas Helper Hint (Top-Left) */}
          <div className="pointer-events-none absolute left-3 top-3 z-20 hidden rounded-lg border border-white/[0.06] bg-black/45 px-2.5 py-1 text-[11px] text-white/50 backdrop-blur-xs md:block">
            双击添加节点 · Alt+拖拽复制 · Ctrl+F 搜索 · 空格+拖拽平移 · Ctrl+滚轮缩放
          </div>

          {/* 方案 A4：Ctrl+F 画布节点搜索跳转弹窗 */}
          {nodeSearchOpen && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute left-1/2 top-14 z-40 w-[340px] -translate-x-1/2 overflow-hidden rounded-2xl border border-[#09caf5]/40 bg-[#17181f]/98 shadow-2xl backdrop-blur-xl"
            >
              <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2">
                <Search className="size-3.5 text-[#09caf5]" />
                <input
                  autoFocus
                  type="text"
                  value={nodeSearchQuery}
                  onChange={(e) => setNodeSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setNodeSearchOpen(false);
                    if (e.key === "Enter") {
                      const q = nodeSearchQuery.trim().toLowerCase();
                      const hit = project.nodes.find(
                        (n) =>
                          !q ||
                          n.title.toLowerCase().includes(q) ||
                          (n.data.prompt || "").toLowerCase().includes(q) ||
                          n.kind.toLowerCase().includes(q)
                      );
                      if (hit) {
                        setSelectedIds([hit.id]);
                        const rect = viewportRef.current?.getBoundingClientRect();
                        if (rect) {
                          const zoom = project.viewport.zoom;
                          setProject((cur) => ({
                            ...cur,
                            viewport: {
                              zoom,
                              x: rect.width / 2 - (hit.x + hit.width / 2) * zoom,
                              y: rect.height / 2 - (hit.y + hit.height / 2) * zoom,
                            },
                          }));
                        }
                        setNodeSearchOpen(false);
                      }
                    }
                  }}
                  placeholder="搜索节点标题、提示词或类型（回车跳转）..."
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
              <div className="max-h-[240px] space-y-1 overflow-y-auto p-1.5">
                {project.nodes
                  .filter((n) => {
                    const q = nodeSearchQuery.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      n.title.toLowerCase().includes(q) ||
                      (n.data.prompt || "").toLowerCase().includes(q) ||
                      n.kind.toLowerCase().includes(q)
                    );
                  })
                  .map((n) => (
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
                        setNodeSearchOpen(false);
                      }}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-[#08b6dd1f]"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {renderKindIcon(n.kind)}
                        <span className="truncate text-[12px] text-white">{n.title}</span>
                      </span>
                      <span className="shrink-0 text-[10px] text-white/45">{n.kind}</span>
                    </button>
                  ))}
              </div>
            </div>
          )}
        </main>

        {/* RIGHT INSPECTOR PANEL (未选中节点时展示画布概览，选中节点时展示节点属性) */}
        {inspectorOpen && !agentOpen && !taskDrawerOpen && (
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
          />
        )}

        {/* RIGHT AI AGENT SIDEBAR */}
        <AgentSidebar
          open={agentOpen}
          onClose={() => setAgentOpen(false)}
          messages={agentMessages}
          busy={agentBusy}
          onRunAgentCommand={handleRunAgentCommand}
          onExecutePlan={handleExecuteAgentPlan}
        />

        {/* RIGHT ASYNC TASK QUEUE DRAWER */}
        <TaskQueueDrawer
          open={taskDrawerOpen}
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

      {/* RIGHT-CLICK CONTEXT MENU */}
      {contextMenu && (
        <div
          style={{
            left: Math.min(contextMenu.screenX, window.innerWidth - 210),
            top: Math.min(contextMenu.screenY, window.innerHeight - 280),
          }}
          className="fixed z-50 w-[196px] rounded-xl border border-white/15 bg-[#19191f] p-1.5 text-[12px] shadow-2xl"
          onClick={() => setContextMenu(null)}
        >
          {contextMenu.nodeId ? (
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
              {/* 方案 A2：节点右键 1~5 星作品评级 */}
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
              {(["text", "script", "image", "video", "threeD", "audio", "smartEdit", "note"] as NodeKind[]).map(
                (k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => addNodeAt(k, contextMenu.worldX, contextMenu.worldY)}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-white/90 hover:bg-white/10"
                  >
                    {renderKindIcon(k)}
                    <span>{NODE_BLUEPRINTS[k].title}</span>
                  </button>
                )
              )}
              <div className="my-1 h-px bg-white/10" />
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

      {/* DOUBLE-CLICK / WIRE-DROP / PLUS-BUTTON QUICK NODE SEARCH PALETTE */}
      {quickPalette && (
        <div
          style={{
            left: Math.max(16, Math.min(quickPalette.screenX, window.innerWidth - 310)),
            top: Math.max(68, Math.min(quickPalette.screenY, window.innerHeight - 360)),
          }}
          className="fixed z-50 w-[268px] overflow-hidden rounded-2xl border border-white/15 bg-[#18181e] shadow-2xl"
        >
          <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2">
            <Sparkles className="size-3.5 text-[#09caf5]" />
            <input
              autoFocus
              type="text"
              value={quickSearch}
              onChange={(e) => setQuickSearch(e.target.value)}
              placeholder={
                quickPalette.direction === "upstream"
                  ? "添加上游上下文节点并连接..."
                  : quickPalette.filterType
                  ? "选择兼容的下游节点自动连接..."
                  : "搜索并添加画布节点..."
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
          <div className="max-h-[250px] space-y-1 overflow-y-auto p-1.5">
            {filteredQuickNodes.map((bp) => (
              <button
                key={bp.kind}
                type="button"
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
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-[#08b6dd1f]"
              >
                {renderKindIcon(bp.kind)}
                <div className="min-w-0 flex-1">
                  <div className="text-[12px] font-medium text-white">{bp.title}</div>
                  <div className="truncate text-[10px] text-white/50">{bp.description}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* IMAGE LIGHTBOX */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-6 backdrop-blur-xs"
          onClick={() => setLightbox(null)}
        >
          <div
            className="relative max-w-4xl overflow-hidden rounded-2xl border border-white/15 bg-[#141417] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <img src={lightbox.url} alt={lightbox.title} className="max-h-[78vh] w-auto" />
            <div className="flex items-center justify-between px-4 py-3 text-[13px]">
              <span className="font-medium text-white">{lightbox.title}</span>
              <div className="flex items-center gap-2">
                <a
                  href={lightbox.url}
                  download={`${lightbox.title}.png`}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#09caf5] px-3 py-1.5 text-[12px] font-semibold text-[#04202f]"
                >
                  <Download className="size-3.5" />
                  <span>下载原图</span>
                </a>
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  className="cursor-pointer rounded-lg bg-white/10 px-3 py-1.5 text-[12px] text-white hover:bg-white/20"
                >
                  关闭
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* KEYBOARD SHORTCUTS MODAL */}
      {shortcutsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={() => setShortcutsOpen(false)}
        >
          <div
            className="w-full max-w-[420px] rounded-2xl border border-white/15 bg-[#17171c] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-semibold text-white">画布快捷键</h3>
              <button
                type="button"
                aria-label="关闭画布快捷键指南"
                onClick={() => setShortcutsOpen(false)}
                className="cursor-pointer rounded p-1 text-white/50 hover:text-white"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="mt-4 space-y-2 text-[12px]">
              {[
                ["V / H", "切换选择工具 / 抓手平移工具"],
                ["空格 + 拖拽", "临时平移画布"],
                ["Ctrl/Cmd + 滚轮", "以指针为中心缩放画布"],
                ["Alt + 拖拽节点", "快速复制并拖拽新节点"],
                ["Ctrl/Cmd + F", "搜索并定位画布节点"],
                ["双击空白处", "唤出快速节点搜索面板"],
                ["拖出输出端口到空白处", "智能筛选兼容下游节点并连线"],
                ["Cmd/Ctrl + Z / Shift+Z", "撤销 / 重做"],
                ["Cmd/Ctrl + D / C / V", "复制节点"],
                ["Cmd/Ctrl + G", "将选中节点编组为分组画框"],
                ["F", "自适应聚焦全部节点"],
                ["Delete / Backspace", "删除选中的节点或连线"],
              ].map(([k, desc]) => (
                <div
                  key={k}
                  className="flex items-center justify-between rounded-lg bg-white/[0.04] px-3 py-1.5"
                >
                  <span className="text-white/75">{desc}</span>
                  <kbd className="rounded bg-white/10 px-2 py-0.5 font-mono text-[11px] text-[#09caf5]">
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
        <div className="pointer-events-none fixed left-1/2 top-[72px] z-50 -translate-x-1/2 rounded-full border border-[#04caf6]/40 bg-[#1b1c22]/95 px-4 py-2 text-[12px] text-white shadow-2xl backdrop-blur-md">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
