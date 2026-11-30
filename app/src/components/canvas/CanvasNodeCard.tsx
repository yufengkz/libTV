"use client";

import React from "react";
import {
  BookmarkPlus,
  Box,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  Cpu,
  Download,
  Eye,
  Film,
  Frame,
  Grid2x2,
  Image as ImageIcon,
  Layers,
  Lock,
  Music,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  ScrollText,
  Sparkles,
  Star,
  StickyNote,
  Sun,
  Trash2,
  Type,
  Unlock,
  Upload,
  Video,
  Wand2,
  Workflow,
} from "lucide-react";
import {
  AppConfig,
  CanvasNode,
  CanvasNodeData,
  LIGHTING_PRESETS,
  NodePort,
  PORT_COLORS,
  STYLE_TAGS,
} from "@/types/canvas";
import {
  buildH3Template,
  CAMERA_COMBO_FORMULAS,
  H3PromptMode,
  lintH3Prompt,
  parseImportedStoryboard,
} from "@/lib/promptCompiler";
import { apiClient } from "@/lib/apiClient";
import { ThreeDBoxViewport } from "./ThreeDBoxViewport";
import { VideoNodePreview } from "./VideoNodePreview";
import { AudioNodeContent } from "./AudioNodeContent";
import { SmartEditNodeContent } from "./SmartEditNodeContent";
import { RelightNodeContent } from "./RelightNodeContent";
import { MultiAngleNodeContent } from "./MultiAngleNodeContent";
import { ComfyNodeContent } from "./ComfyNodeContent";

interface CanvasNodeCardProps {
  node: CanvasNode;
  selected: boolean;
  upstreamPrompt?: string;
  upstreamImages: string[];
  connectedVideoNodes: CanvasNode[];
  connectedAudioUrl?: string;
  hasConnectedAudio: boolean;
  projectName?: string;
  appConfig?: AppConfig | null;
  isConnectingFromPort: { nodeId: string; portId: string; type: NodePort["type"]; dir: "out" | "in" } | null;
  onPointerDownNode: (e: React.PointerEvent, nodeId: string) => void;
  onResizeFramePointerDown: (e: React.PointerEvent, nodeId: string) => void;
  onContextMenuNode: (e: React.MouseEvent, nodeId: string) => void;
  onPortPointerDown: (e: React.PointerEvent, nodeId: string, port: NodePort, dir: "out" | "in") => void;
  onPortPointerUp: (e: React.PointerEvent, nodeId: string, port: NodePort, dir: "out" | "in") => void;
  onUpdateNode: (nodeId: string, patch: Partial<CanvasNode>) => void;
  onUpdateData: (nodeId: string, patch: Partial<CanvasNodeData>) => void;
  onRunNode: (nodeId: string) => void;
  onDuplicateNode: (nodeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
  onSaveToAsset: (node: CanvasNode) => void;
  onExpandStoryboard: (node: CanvasNode) => void;
  onLightboxImage: (url: string, title: string) => void;
  onSplitGridImage?: (node: CanvasNode, grid: 2 | 3) => void;
  onExtendVideoLastFrame?: (node: CanvasNode) => void;
  onQuickDeriveFromText?: (node: CanvasNode, target: "video" | "audio" | "reverse") => void;
  onQuickAddAround?: (e: React.MouseEvent, node: CanvasNode, side: "left" | "right") => void;
  onOpenSettings?: () => void;
  onSelectNode?: (nodeId: string) => void;
  onNotify?: (msg: string) => void;
}

const NODE_META_COLORS: Record<CanvasNode["kind"], string> = {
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
  frame: "#09caf5",
  note: "#fbbf24",
};

export function CanvasNodeCard({
  node,
  selected,
  upstreamPrompt,
  upstreamImages,
  connectedVideoNodes,
  connectedAudioUrl,
  hasConnectedAudio,
  projectName,
  appConfig,
  isConnectingFromPort,
  onPointerDownNode,
  onResizeFramePointerDown,
  onContextMenuNode,
  onPortPointerDown,
  onPortPointerUp,
  onUpdateNode,
  onUpdateData,
  onRunNode,
  onDuplicateNode,
  onDeleteNode,
  onSaveToAsset,
  onExpandStoryboard,
  onLightboxImage,
  onSplitGridImage,
  onExtendVideoLastFrame,
  onQuickDeriveFromText,
  onQuickAddAround,
  onOpenSettings,
  onSelectNode,
  onNotify,
}: CanvasNodeCardProps) {
  const accent = NODE_META_COLORS[node.kind];

  // Frame / Group Container Node（仅标题栏与缩放角响应指针，内部空白穿透方便框选子节点）
  if (node.kind === "frame") {
    const frameColor = node.data.frameColor || "#09caf5";
    return (
      <div
        data-node-id={node.id}
        style={{
          left: node.x,
          top: node.y,
          width: node.width,
          height: node.height,
          borderColor: selected ? frameColor : `${frameColor}55`,
          backgroundColor: `${frameColor}0d`,
        }}
        className="pointer-events-none absolute rounded-2xl border-2 border-dashed transition-colors select-none"
      >
        <div
          onPointerDown={(e) => onPointerDownNode(e, node.id)}
          onContextMenu={(e) => onContextMenuNode(e, node.id)}
          className="pointer-events-auto flex cursor-grab items-center justify-between rounded-t-2xl px-3 py-2 active:cursor-grabbing"
        >
          <div className="flex items-center gap-2">
            <Frame className="size-3.5" style={{ color: frameColor }} />
            <input
              type="text"
              aria-label="分组画框名称"
              value={node.title}
              onPointerDown={(e) => e.stopPropagation()}
              onChange={(e) => onUpdateNode(node.id, { title: e.target.value })}
              className="w-[260px] bg-transparent text-[13px] font-semibold text-[#f7f7f7] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1" onPointerDown={(e) => e.stopPropagation()}>
            {["#09caf5", "#a78bfa", "#34d399", "#fbbf24", "#f472b6"].map((c) => (
              <button
                key={c}
                type="button"
                aria-label="切换分组颜色"
                onClick={() => onUpdateData(node.id, { frameColor: c })}
                style={{ backgroundColor: c }}
                className={`size-3 cursor-pointer rounded-full ${
                  frameColor === c ? "ring-2 ring-white" : "opacity-60 hover:opacity-100"
                }`}
              />
            ))}
            <button
              type="button"
              aria-label="删除分组画框"
              onClick={() => onDeleteNode(node.id)}
              className="ml-1 cursor-pointer rounded p-1 text-white/50 hover:bg-red-500/20 hover:text-red-400"
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
        </div>
        {/* Bottom-right resize handle */}
        <div
          title="拖拽调整分组画框大小"
          onPointerDown={(e) => onResizeFramePointerDown(e, node.id)}
          className="pointer-events-auto absolute bottom-1 right-1 z-20 flex size-5 cursor-nwse-resize items-end justify-end p-1"
        >
          <span
            className="block size-2.5 rounded-br border-b-2 border-r-2"
            style={{ borderColor: frameColor }}
          />
        </div>
      </div>
    );
  }

  // Sticky Note / Comment Node
  if (node.kind === "note") {
    const noteColor = node.data.noteColor || "#fbbf24";
    return (
      <div
        data-node-id={node.id}
        onPointerDown={(e) => onPointerDownNode(e, node.id)}
        onContextMenu={(e) => onContextMenuNode(e, node.id)}
        style={{
          left: node.x,
          top: node.y,
          width: node.width,
          borderColor: selected ? noteColor : `${noteColor}55`,
        }}
        className="absolute z-20 flex flex-col rounded-xl border bg-[#1c1a12]/95 shadow-2xl backdrop-blur-md"
      >
        <div
          className="flex items-center justify-between rounded-t-xl px-3 py-2"
          style={{ backgroundColor: `${noteColor}22` }}
        >
          <div className="flex items-center gap-1.5 text-[12px] font-semibold" style={{ color: noteColor }}>
            <StickyNote className="size-3.5" />
            <span>{node.data.noteAuthor || "团队批注"}</span>
          </div>
          <div className="flex items-center gap-1" onPointerDown={(e) => e.stopPropagation()}>
            <button
              type="button"
              aria-label="标记批注已解决"
              onClick={() => onUpdateData(node.id, { noteResolved: !node.data.noteResolved })}
              title="标记已解决"
              className={`cursor-pointer rounded px-1.5 py-0.5 text-[10px] ${
                node.data.noteResolved
                  ? "bg-emerald-500/25 text-emerald-300"
                  : "bg-white/10 text-white/70 hover:text-white"
              }`}
            >
              <Check className="size-3" />
            </button>
            <button
              type="button"
              aria-label="删除批注便签"
              onClick={() => onDeleteNode(node.id)}
              className="cursor-pointer rounded p-0.5 text-white/50 hover:text-red-400"
            >
              <Trash2 className="size-3" />
            </button>
          </div>
        </div>
        <div className="p-2.5" onPointerDown={(e) => e.stopPropagation()}>
          <textarea
            rows={4}
            aria-label="批注内容"
            value={node.data.noteText || ""}
            onChange={(e) => onUpdateData(node.id, { noteText: e.target.value })}
            placeholder="输入审片批注或导演修改意见..."
            className={`w-full resize-none bg-transparent text-[12px] leading-relaxed text-[#f7f7f7] placeholder:text-white/35 focus:outline-none ${
              node.data.noteResolved ? "line-through opacity-50" : ""
            }`}
          />
        </div>
      </div>
    );
  }

  const renderIcon = () => {
    const cls = "size-3.5 shrink-0";
    switch (node.kind) {
      case "text":
        return <Type className={cls} style={{ color: accent }} />;
      case "script":
        return <ScrollText className={cls} style={{ color: accent }} />;
      case "image":
        return <ImageIcon className={cls} style={{ color: accent }} />;
      case "video":
        return <Video className={cls} style={{ color: accent }} />;
      case "audio":
        return <Music className={cls} style={{ color: accent }} />;
      case "threeD":
        return <Box className={cls} style={{ color: accent }} />;
      case "smartEdit":
        return <Scissors className={cls} style={{ color: accent }} />;
      case "asset":
        return <Layers className={cls} style={{ color: accent }} />;
      case "relight":
        return <Sun className={cls} style={{ color: accent }} />;
      case "multiAngle":
        return <Compass className={cls} style={{ color: accent }} />;
      case "comfy":
        return <Cpu className={cls} style={{ color: accent }} />;
      default:
        return <Workflow className={cls} style={{ color: accent }} />;
    }
  };

  const resolvedPrompt =
    [upstreamPrompt, node.data.prompt].filter(Boolean).join("，") ||
    node.title;

  const isRunning = node.status === "running";
  const currentImg =
    node.data.generatedImages?.[node.data.activeImageIndex || 0] ||
    node.data.uploadedUrl ||
    upstreamImages[0];

  // 从用户真实启用的模型渠道动态汇总可用生图/生视频模型
  const configuredImageModels = (appConfig?.providers || [])
    .filter((p) => p.enabled)
    .flatMap((p) =>
      p.imageModels.map((m) => ({
        value: m,
        label: `${m} (${p.name})`,
      }))
    );
  const configuredVideoModels = (appConfig?.providers || [])
    .filter((p) => p.enabled)
    .flatMap((p) =>
      p.videoModels.map((m) => ({
        value: m,
        label: `${m} (${p.name})`,
      }))
    );
  const effectiveImageModel = configuredImageModels.some((m) => m.value === node.data.model)
    ? node.data.model || ""
    : "";
  const effectiveVideoModel = configuredVideoModels.some((m) => m.value === node.data.model)
    ? node.data.model || ""
    : "";

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // 允许连续重选同一文件
    e.target.value = "";
    try {
      const saved = await apiClient.uploadMediaFile(file);
      onUpdateData(node.id, {
        uploadedUrl: saved.url,
        generatedImages: [saved.url],
        activeImageIndex: 0,
        cacheFingerprint: undefined,
        lastError: undefined,
      });
      onUpdateNode(node.id, { status: "done" });
      onNotify?.("参考图已上传并替换当前预览，下游节点将直接使用此图");
    } catch {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          onUpdateData(node.id, {
            uploadedUrl: reader.result,
            generatedImages: [reader.result],
            activeImageIndex: 0,
            cacheFingerprint: undefined,
          });
          onUpdateNode(node.id, { status: "done" });
        }
      };
      reader.readAsDataURL(file);
    }
  };

  return (
    <div
      data-node-id={node.id}
      onPointerDown={(e) => onPointerDownNode(e, node.id)}
      onContextMenu={(e) => onContextMenuNode(e, node.id)}
      style={{
        left: node.x,
        top: node.y,
        width: node.width,
      }}
      className={`group/card absolute z-10 flex flex-col rounded-[14px] border bg-[#171717]/95 shadow-[0_14px_34px_rgba(0,0,0,0.55)] backdrop-blur-md transition-shadow select-none ${
        isRunning
          ? "node-running-glow border-[#04caf6]"
          : selected
          ? "border-[#04caf6] ring-2 ring-[#04caf6]/30"
          : "border-white/[0.11] hover:border-white/25"
      } ${node.muted ? "opacity-55" : ""}`}
    >
      {/* 方案 A1：节点左右 + 快捷添加上下游按钮 */}
      {onQuickAddAround && node.inputs.length > 0 && (
        <button
          type="button"
          aria-label="左侧添加上游上下文节点"
          title="添加上游上下文节点并自动连线"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onQuickAddAround(e, node, "left");
          }}
          className={`absolute -left-10 top-1/2 z-30 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-[#1c1d24]/95 text-white/80 shadow-lg transition-all hover:scale-110 hover:border-[#09caf5] hover:bg-[#09caf5] hover:text-[#04202f] ${
            selected ? "opacity-95" : "opacity-0 group-hover/card:opacity-95"
          }`}
        >
          <Plus className="size-3.5" />
        </button>
      )}
      {onQuickAddAround && node.outputs.length > 0 && (
        <button
          type="button"
          aria-label="右侧引用生成下游节点"
          title="引用该节点生成下游节点并自动连线"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onQuickAddAround(e, node, "right");
          }}
          className={`absolute -right-10 top-1/2 z-30 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-[#1c1d24]/95 text-white/80 shadow-lg transition-all hover:scale-110 hover:border-[#09caf5] hover:bg-[#09caf5] hover:text-[#04202f] ${
            selected ? "opacity-95" : "opacity-0 group-hover/card:opacity-95"
          }`}
        >
          <Plus className="size-3.5" />
        </button>
      )}

      {/* Header Bar */}
      <div className="flex items-center justify-between gap-2 rounded-t-[13px] border-b border-white/[0.08] bg-[#1e1e21] px-3 py-2 cursor-grab active:cursor-grabbing">
        <div className="flex min-w-0 items-center gap-2">
          {renderIcon()}
          <input
            type="text"
            aria-label="节点标题"
            title={node.title}
            value={node.title}
            onPointerDown={(e) => {
              e.stopPropagation();
              onSelectNode?.(node.id);
            }}
            onChange={(e) => onUpdateNode(node.id, { title: e.target.value })}
            className="min-w-0 flex-1 truncate bg-transparent text-[12px] font-semibold text-[#f7f7f7] focus:outline-none"
          />
        </div>

        <div className="flex shrink-0 items-center gap-1" onPointerDown={(e) => e.stopPropagation()}>
          {/* Status pill */}
          {node.status === "running" && (
            <span className="rounded bg-[#08b6dd26] px-1.5 py-0.5 text-[10px] font-medium text-[#04caf6]">
              {node.progress ?? 40}%
            </span>
          )}
          {node.status === "stale" && (
            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
              待更新
            </span>
          )}
          {node.status === "done" && (
            <span className="size-2 rounded-full bg-emerald-400" title="已生成" />
          )}
          {Boolean(node.data.rating && node.data.rating > 0) && (
            <span
              title={`作品评级：${node.data.rating} 星（右键修改）`}
              className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300"
            >
              <Star className="size-2.5 fill-amber-300 text-amber-300" />
              {node.data.rating}
            </span>
          )}

          {/* Run Button */}
          <button
            type="button"
            title="运行此节点"
            disabled={isRunning}
            onClick={() => onRunNode(node.id)}
            className="flex size-6 cursor-pointer items-center justify-center rounded-md bg-white/10 text-white transition-colors hover:bg-[#09caf5] hover:text-[#04202f] disabled:opacity-50"
          >
            {isRunning ? (
              <RefreshCw className="size-3 animate-spin" />
            ) : (
              <Play className="size-3 fill-current" />
            )}
          </button>

          {/* Save Asset */}
          {(node.kind === "image" ||
            node.kind === "video" ||
            node.kind === "threeD" ||
            node.kind === "asset" ||
            node.kind === "relight" ||
            node.kind === "multiAngle" ||
            node.kind === "comfy") && (
            <button
              type="button"
              title="存至资产库"
              onClick={() => onSaveToAsset(node)}
              className="flex size-6 cursor-pointer items-center justify-center rounded-md text-white/55 hover:bg-white/10 hover:text-[#09caf5]"
            >
              <BookmarkPlus className="size-3.5" />
            </button>
          )}

          {/* Lock */}
          <button
            type="button"
            title={node.locked ? "解锁节点" : "锁定节点"}
            onClick={() => onUpdateNode(node.id, { locked: !node.locked })}
            className={`flex size-6 cursor-pointer items-center justify-center rounded-md hover:bg-white/10 ${
              node.locked ? "text-amber-400" : "text-white/45 hover:text-white"
            }`}
          >
            {node.locked ? <Lock className="size-3" /> : <Unlock className="size-3" />}
          </button>

          {/* Duplicate */}
          <button
            type="button"
            title="复制节点"
            onClick={() => onDuplicateNode(node.id)}
            className="flex size-6 cursor-pointer items-center justify-center rounded-md text-white/45 hover:bg-white/10 hover:text-white"
          >
            <Copy className="size-3" />
          </button>

          {/* Delete */}
          <button
            type="button"
            title="删除节点"
            onClick={() => onDeleteNode(node.id)}
            className="flex size-6 cursor-pointer items-center justify-center rounded-md text-white/45 hover:bg-red-500/20 hover:text-red-400"
          >
            <Trash2 className="size-3" />
          </button>
        </div>
      </div>

      {/* Input Ports (Left Edge — 提示标签向卡片外侧左侧弹出，绝不遮挡内部控件) */}
      {node.inputs.map((port, idx) => {
        const topOffset = 54 + idx * 28;
        const compatible =
          isConnectingFromPort &&
          isConnectingFromPort.dir === "out" &&
          isConnectingFromPort.nodeId !== node.id &&
          (isConnectingFromPort.type === port.type ||
            (isConnectingFromPort.type === "3d" && port.type === "image"));
        return (
          <div
            key={port.id}
            style={{ top: topOffset }}
            className="group/port pointer-events-none absolute -left-[9px] z-30 flex items-center"
          >
            <span className="pointer-events-none absolute right-full mr-2 whitespace-nowrap rounded bg-black/85 px-1.5 py-0.5 text-[10px] text-white/90 opacity-0 shadow transition-opacity group-hover/port:opacity-100">
              {port.label}
            </span>
            <button
              type="button"
              aria-label={`输入端口 ${port.label}`}
              onPointerDown={(e) => onPortPointerDown(e, node.id, port, "in")}
              onPointerUp={(e) => onPortPointerUp(e, node.id, port, "in")}
              style={{
                borderColor: PORT_COLORS[port.type],
                backgroundColor: compatible ? PORT_COLORS[port.type] : "#171717",
              }}
              className={`pointer-events-auto size-[16px] cursor-crosshair rounded-full border-2 transition-transform hover:scale-125 ${
                compatible ? "scale-125 ring-4 ring-[#09caf5]/30" : ""
              }`}
            />
          </div>
        );
      })}

      {/* Output Ports (Right Edge — 提示标签向卡片外侧右侧弹出，绝不遮挡内部时长/模式下拉框) */}
      {node.outputs.map((port, idx) => {
        const topOffset = 54 + idx * 28;
        return (
          <div
            key={port.id}
            style={{ top: topOffset }}
            className="group/port pointer-events-none absolute -right-[9px] z-30 flex items-center"
          >
            <button
              type="button"
              aria-label={`输出端口 ${port.label}`}
              onPointerDown={(e) => onPortPointerDown(e, node.id, port, "out")}
              onPointerUp={(e) => onPortPointerUp(e, node.id, port, "out")}
              style={{
                borderColor: PORT_COLORS[port.type],
                backgroundColor: PORT_COLORS[port.type],
              }}
              className="pointer-events-auto size-[16px] cursor-crosshair rounded-full border-2 transition-transform hover:scale-125"
            />
            <span className="pointer-events-none absolute left-full ml-2 whitespace-nowrap rounded bg-black/85 px-1.5 py-0.5 text-[10px] text-white/90 opacity-0 shadow transition-opacity group-hover/port:opacity-100">
              {port.label}
            </span>
          </div>
        );
      })}

      {/* Node Body Content */}
      <div
        className="flex flex-col gap-2.5 p-3"
        onPointerDown={(e) => {
          if (e.button === 1) return; // 放行鼠标中键平移画布
          e.stopPropagation();
          onSelectNode?.(node.id);
        }}
      >
        {node.status === "error" && node.data.lastError && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-red-500/35 bg-red-500/15 px-2.5 py-1.5 text-[10px] text-red-200">
            <span className="line-clamp-2">{node.data.lastError}</span>
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="shrink-0 cursor-pointer rounded bg-red-500/35 px-1.5 py-0.5 font-medium text-white hover:bg-red-500/55"
              >
                配置模型
              </button>
            )}
          </div>
        )}

        {/* 方案 A2：节点生成历史版本切换条 (1/N)，重跑不覆盖旧结果 */}
        {Array.isArray(node.data.history) && node.data.history.length > 1 && (() => {
          const history = node.data.history!;
          const idx = Math.max(
            0,
            Math.min(node.data.activeHistoryIndex ?? history.length - 1, history.length - 1)
          );
          const switchHistory = (nextIdx: number) => {
            const clamped = (nextIdx + history.length) % history.length;
            const item = history[clamped];
            if (!item) return;
            if (item.kind === "video") {
              onUpdateData(node.id, {
                activeHistoryIndex: clamped,
                generatedVideoUrl: item.url,
              });
            } else {
              onUpdateData(node.id, {
                activeHistoryIndex: clamped,
                generatedImages: [item.url],
                activeImageIndex: 0,
              });
            }
          };
          return (
            <div className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1 text-[10px] text-white/75">
              <span className="truncate text-white/55">
                历史版本 · {history[idx]?.model || "已保留"}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="上一历史版本"
                  onClick={() => switchHistory(idx - 1)}
                  className="flex size-5 cursor-pointer items-center justify-center rounded hover:bg-white/10 hover:text-white"
                >
                  <ChevronLeft className="size-3" />
                </button>
                <span className="min-w-[30px] text-center font-mono text-[10px] text-[#09caf5]">
                  {idx + 1}/{history.length}
                </span>
                <button
                  type="button"
                  aria-label="下一历史版本"
                  onClick={() => switchHistory(idx + 1)}
                  className="flex size-5 cursor-pointer items-center justify-center rounded hover:bg-white/10 hover:text-white"
                >
                  <ChevronRight className="size-3" />
                </button>
              </div>
            </div>
          );
        })()}

        {/* TEXT / PROMPT NODE */}
        {node.kind === "text" && (
          <>
            <textarea
              rows={4}
              aria-label="创意提示词输入"
              value={node.data.prompt || ""}
              onChange={(e) => onUpdateData(node.id, { prompt: e.target.value })}
              placeholder="输入画面创意描述、场景、主体与镜头语言..."
              className="w-full resize-none rounded-lg border border-white/10 bg-[#111114] p-2.5 text-[12px] leading-relaxed text-[#f7f7f7] placeholder:text-white/35 focus:border-[#a78bfa] focus:outline-none"
            />
            {/* H3 四模式提示词模板 & 运镜公式快捷键 */}
            <div className="flex flex-wrap items-center gap-1 text-[10px]">
              {(["T2VA", "FL2VA", "Ref2VA", "Music3"] as H3PromptMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() =>
                    onUpdateData(node.id, {
                      prompt: buildH3Template(m, node.data.prompt || ""),
                    })
                  }
                  className="cursor-pointer rounded border border-violet-400/25 bg-violet-500/10 px-1.5 py-0.5 text-violet-200 hover:bg-violet-500/25"
                >
                  {m}
                </button>
              ))}
              <select
                aria-label="插入电影运镜组合公式"
                defaultValue=""
                onChange={(e) => {
                  const found = CAMERA_COMBO_FORMULAS.find((f) => f.name === e.target.value);
                  if (found) {
                    onUpdateData(node.id, { prompt: found.text });
                  }
                  e.target.value = "";
                }}
                className="h-5 rounded border border-white/10 bg-[#111114] px-1 text-[10px] text-white/70"
              >
                <option value="">+ 运镜公式</option>
                {CAMERA_COMBO_FORMULAS.map((f) => (
                  <option key={f.name} value={f.name}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
            {(() => {
              const warns = lintH3Prompt(node.data.prompt || "");
              return warns.length > 0 ? (
                <div className="rounded bg-amber-500/10 px-2 py-1 text-[10px] text-amber-300/90">
                  {warns[0]}
                </div>
              ) : null;
            })()}
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <select
                aria-label="选择视觉风格"
                value={node.data.styleTag || "电影写实"}
                onChange={(e) => onUpdateData(node.id, { styleTag: e.target.value })}
                className="h-7 rounded-md border border-white/10 bg-[#111114] px-2 text-[11px] text-white/85 focus:outline-none"
              >
                {STYLE_TAGS.map((s) => (
                  <option key={s} value={s}>
                    风格：{s}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await apiClient.polishPrompt(
                      node.data.prompt || "",
                      node.data.styleTag
                    );
                    onUpdateData(node.id, { prompt: res.text, lastError: undefined });
                    onUpdateNode(node.id, { status: "done" });
                    onNotify?.(`已通过 ${res.model} 润色提示词`);
                  } catch (err) {
                    const msg =
                      err instanceof Error && err.message === "NO_PROVIDER_CONFIGURED"
                        ? "请先在右上角「设置」中配置对话模型 API Key"
                        : err instanceof Error
                        ? err.message
                        : "润色失败";
                    onUpdateData(node.id, { lastError: msg });
                    onUpdateNode(node.id, { status: "error" });
                    onNotify?.(msg);
                  }
                }}
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md bg-[#a78bfa]/20 px-2.5 text-[11px] font-medium text-[#c4b5fd] hover:bg-[#a78bfa]/30"
              >
                <Wand2 className="size-3" />
                <span>AI 提示词润色</span>
              </button>
            </div>
            {/* 仿 LibTV 文本节点快捷尝试入口：文生视频 / 图片反推 / 文字生音乐 */}
            {onQuickDeriveFromText && (
              <div className="grid grid-cols-3 gap-1 border-t border-white/[0.06] pt-2 text-[10px]">
                <button
                  type="button"
                  onClick={() => onQuickDeriveFromText(node, "video")}
                  className="cursor-pointer rounded-md bg-white/[0.05] py-1 text-white/80 hover:bg-emerald-500/20 hover:text-emerald-300"
                >
                  ▶ 文生视频
                </button>
                <button
                  type="button"
                  onClick={() => onQuickDeriveFromText(node, "reverse")}
                  className="cursor-pointer rounded-md bg-white/[0.05] py-1 text-white/80 hover:bg-[#09caf5]/20 hover:text-[#09caf5]"
                >
                  🖼 反推提示词
                </button>
                <button
                  type="button"
                  onClick={() => onQuickDeriveFromText(node, "audio")}
                  className="cursor-pointer rounded-md bg-white/[0.05] py-1 text-white/80 hover:bg-amber-500/20 hover:text-amber-300"
                >
                  ♫ 文字生音乐
                </button>
              </div>
            )}
          </>
        )}

        {/* SCRIPT & STORYBOARD NODE */}
        {node.kind === "script" && (
          <>
            <textarea
              rows={2}
              value={node.data.synopsis || ""}
              onChange={(e) => onUpdateData(node.id, { synopsis: e.target.value })}
              placeholder="输入剧情大纲、多行分镜或【镜头1，时长5秒】提示词包..."
              className="w-full resize-none rounded-lg border border-white/10 bg-[#111114] p-2 text-[11px] text-[#f7f7f7] placeholder:text-white/35 focus:border-[#c084fc] focus:outline-none"
            />
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  const text = upstreamPrompt || node.data.synopsis || "";
                  const parsed = parseImportedStoryboard(text);
                  if (parsed.length > 0) {
                    onUpdateData(node.id, { shots: parsed, lastError: undefined });
                    onUpdateNode(node.id, { status: "done" });
                    onNotify?.(`三态解析成功：识别出 ${parsed.length} 个分镜`);
                    return;
                  }
                  try {
                    onUpdateNode(node.id, { status: "running", progress: 45 });
                    const res = await apiClient.generateStoryboard(text, node.data.genre);
                    onUpdateData(node.id, { shots: res.shots, lastError: undefined });
                    onUpdateNode(node.id, { status: "done", progress: 100 });
                    onNotify?.(`已通过 ${res.model} 拆解 ${res.shots.length} 个分镜`);
                  } catch (err) {
                    const msg =
                      err instanceof Error && err.message === "NO_PROVIDER_CONFIGURED"
                        ? "请先在右上角「设置」中配置对话模型 API Key，或直接粘贴多行分镜文本"
                        : err instanceof Error
                        ? err.message
                        : "分镜拆解失败";
                    onUpdateData(node.id, { lastError: msg });
                    onUpdateNode(node.id, { status: "error", progress: 0 });
                    onNotify?.(msg);
                  }
                }}
                className="inline-flex h-7 flex-1 cursor-pointer items-center justify-center gap-1 rounded-md bg-[#c084fc]/20 text-[11px] font-medium text-[#d8b4fe] hover:bg-[#c084fc]/30"
              >
                <Sparkles className="size-3" />
                <span>拆解/导入分镜</span>
              </button>
              <button
                type="button"
                onClick={() => onExpandStoryboard(node)}
                className="inline-flex h-7 flex-1 cursor-pointer items-center justify-center gap-1 rounded-md bg-[#09caf5]/20 text-[11px] font-medium text-[#09caf5] hover:bg-[#09caf5]/30"
              >
                <Workflow className="size-3" />
                <span>展开为画布节点</span>
              </button>
            </div>
            <div className="max-h-[145px] space-y-1.5 overflow-y-auto pr-0.5">
              {(node.data.shots || []).map((shot) => (
                <div
                  key={shot.id}
                  className="rounded-lg border border-white/[0.07] bg-[#111114] p-2 text-[11px]"
                >
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-semibold text-[#c084fc]">
                      {shot.shotNo} · {shot.shotSize}
                    </span>
                    <span className="text-white/50">
                      {shot.cameraMove} · {shot.duration}s
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-white/85">{shot.description}</p>
                  <p className="mt-0.5 truncate text-[10px] text-white/45">{shot.dialogue}</p>
                </div>
              ))}
            </div>
          </>
        )}

        {/* IMAGE GENERATION NODE */}
        {node.kind === "image" && (
          <>
            <div className="flex items-center gap-1.5">
              <select
                aria-label="选择生图模型"
                value={effectiveImageModel}
                onChange={(e) => onUpdateData(node.id, { model: e.target.value || undefined })}
                className="h-7 min-w-0 flex-1 rounded-md border border-white/10 bg-[#111114] px-2 text-[11px] font-medium text-white focus:border-[#09caf5] focus:outline-none"
              >
                <option value="">
                  {appConfig?.defaults.imageModel
                    ? `默认 · ${appConfig.defaults.imageModel}`
                    : "跟随全局默认生图模型"}
                </option>
                {configuredImageModels.map((m) => (
                  <option key={m.label} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="选择生图模式"
                value={node.data.imageMode || "文生图"}
                onChange={(e) =>
                  onUpdateData(node.id, {
                    imageMode: e.target.value as CanvasNodeData["imageMode"],
                  })
                }
                className="h-7 rounded-md border border-white/10 bg-[#111114] px-1.5 text-[11px] text-[#09caf5] focus:outline-none"
              >
                <option value="文生图">文生图</option>
                <option value="图生图">图生图</option>
                <option value="角色三视图">角色三视图</option>
                <option value="9宫格分镜">9宫格分镜</option>
                <option value="4宫格推演">4宫格推演</option>
              </select>
            </div>

            {/* Preview Frame */}
            <div className="group/img relative aspect-video w-full overflow-hidden rounded-lg border border-white/10 bg-[#0d1016]">
              {currentImg ? (
                <>
                  <img
                    src={currentImg}
                    alt={node.title}
                    className="h-full w-full object-cover"
                  />
                  {!node.data.generatedImages?.length && !node.data.uploadedUrl && (
                    <span className="pointer-events-none absolute left-2 top-2 rounded bg-black/75 px-1.5 py-0.5 text-[9px] font-medium text-[#09caf5]">
                      上游参考预览 · 点 ▶ 生成
                    </span>
                  )}
                  <div className="absolute right-2 top-2 flex items-center gap-1 opacity-0 transition-opacity group-hover/img:opacity-100">
                    <label
                      title="上传本地图片替换"
                      className="flex size-7 cursor-pointer items-center justify-center rounded-md bg-black/70 text-white hover:bg-[#09caf5] hover:text-black"
                    >
                      <Upload className="size-3.5" />
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                    </label>
                    {onSplitGridImage && (
                      <button
                        type="button"
                        onClick={() =>
                          onSplitGridImage(
                            node,
                            node.data.imageMode === "9宫格分镜" ? 3 : 2
                          )
                        }
                        title="宫格切分为独立图像节点"
                        className="flex size-7 cursor-pointer items-center justify-center rounded-md bg-black/70 text-white hover:bg-[#09caf5] hover:text-black"
                      >
                        <Grid2x2 className="size-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onLightboxImage(currentImg, node.title)}
                      title="放大预览"
                      className="flex size-7 cursor-pointer items-center justify-center rounded-md bg-black/70 text-white hover:bg-[#09caf5] hover:text-black"
                    >
                      <Eye className="size-3.5" />
                    </button>
                    <a
                      href={currentImg}
                      download={`${node.title}.png`}
                      title="下载图片"
                      className="flex size-7 items-center justify-center rounded-md bg-black/70 text-white hover:bg-[#09caf5] hover:text-black"
                    >
                      <Download className="size-3.5" />
                    </a>
                  </div>
                </>
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 px-3 text-center text-[11px] text-white/45">
                  <ImageIcon className="size-6 text-white/25" />
                  <span>点击 ▶ 调用生图模型，或上传本地图片</span>
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-[10px] text-white/80 hover:bg-white/15">
                    <Upload className="size-3" />
                    <span>导入本地图片</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              )}
              {isRunning && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/65 backdrop-blur-xs">
                  <RefreshCw className="size-5 animate-spin text-[#09caf5]" />
                  <span className="text-[11px] text-[#09caf5]">
                    {node.data.model} 渲染中 {node.progress ?? 50}%...
                  </span>
                </div>
              )}
            </div>

            {/* Batch selector if multiple images */}
            {(node.data.generatedImages?.length || 0) > 1 && (
              <div className="flex gap-1">
                {node.data.generatedImages!.map((img, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => onUpdateData(node.id, { activeImageIndex: i })}
                    className={`h-9 flex-1 cursor-pointer overflow-hidden rounded border ${
                      (node.data.activeImageIndex || 0) === i
                        ? "border-[#09caf5]"
                        : "border-white/10 opacity-60 hover:opacity-100"
                    }`}
                  >
                    <img src={img} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between gap-1 text-[10px] text-white/60">
              <span>{node.data.aspectRatio || "16:9"} · {node.data.resolution || "2K"}</span>
              <span className="truncate">{node.data.lightingPreset || "电影伦勃朗光"}</span>
            </div>
          </>
        )}

        {/* VIDEO GENERATION NODE */}
        {node.kind === "video" && (
          <>
            <div className="flex items-center gap-1.5">
              <select
                aria-label="选择视频模型"
                value={effectiveVideoModel}
                onChange={(e) => onUpdateData(node.id, { model: e.target.value || undefined })}
                className="h-7 min-w-0 flex-1 rounded-md border border-white/10 bg-[#111114] px-2 text-[11px] font-medium text-white focus:border-[#34d399] focus:outline-none"
              >
                <option value="">
                  {appConfig?.defaults.videoModel
                    ? `默认 · ${appConfig.defaults.videoModel}`
                    : "跟随全局默认视频模型"}
                </option>
                {configuredVideoModels.map((m) => (
                  <option key={m.label} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="选择视频时长"
                value={node.data.duration || 5}
                onChange={(e) =>
                  onUpdateData(node.id, {
                    duration: Number(e.target.value) as 5 | 10 | 15,
                  })
                }
                className="h-7 rounded-md border border-white/10 bg-[#111114] px-1.5 text-[11px] text-emerald-400 focus:outline-none"
              >
                <option value={5}>5秒</option>
                <option value={10}>10秒</option>
                <option value={15}>15秒</option>
              </select>
            </div>

            <VideoNodePreview
              data={node.data}
              isReady={node.status === "done"}
              resolvedPrompt={resolvedPrompt}
              onUpdateData={(patch) => onUpdateData(node.id, patch)}
              onExtendFromLastFrame={
                onExtendVideoLastFrame ? () => onExtendVideoLastFrame(node) : undefined
              }
              onNotify={onNotify}
            />

            <div className="grid grid-cols-2 gap-1.5">
              <select
                aria-label="选择运镜方式"
                value={node.data.cameraMove || "推镜 Dolly In"}
                onChange={(e) =>
                  onUpdateData(node.id, {
                    cameraMove: e.target.value as CanvasNodeData["cameraMove"],
                  })
                }
                className="h-6 rounded border border-white/10 bg-[#111114] px-1.5 text-[10px] text-white/85 focus:outline-none"
              >
                <option value="推镜 Dolly In">运镜：推镜</option>
                <option value="拉镜 Dolly Out">运镜：拉镜</option>
                <option value="横摇 Pan">运镜：横摇</option>
                <option value="环绕 Orbit">运镜：环绕</option>
                <option value="航拍 Crane">运镜：航拍</option>
                <option value="手持 Handheld">运镜：手持</option>
              </select>
              <select
                aria-label="选择主光预设"
                value={node.data.lightingPreset || LIGHTING_PRESETS[0]}
                onChange={(e) => onUpdateData(node.id, { lightingPreset: e.target.value })}
                className="h-6 rounded border border-white/10 bg-[#111114] px-1.5 text-[10px] text-white/85 focus:outline-none"
              >
                {LIGHTING_PRESETS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}

        {/* 3D-BOX DIRECTOR STAGE NODE */}
        {node.kind === "threeD" && (
          <ThreeDBoxViewport
            data={node.data}
            onUpdateData={(patch) => onUpdateData(node.id, patch)}
            onSnapshot={async (dataUrl) => {
              try {
                const saved = await apiClient.uploadDataUrl(dataUrl, "png");
                onUpdateData(node.id, { snapshotUrl: saved.url, lastError: undefined });
              } catch {
                onUpdateData(node.id, { snapshotUrl: dataUrl });
              }
              onUpdateNode(node.id, { status: "done" });
              onNotify?.("3D-BOX 机位构图快照已输出，下游节点可直接引用");
            }}
          />
        )}

        {/* ASSET / CHARACTER CONSISTENCY NODE */}
        {node.kind === "asset" && (
          <>
            <div className="flex items-center justify-between gap-2">
              <select
                value={node.data.assetRole || "角色主体"}
                onChange={(e) =>
                  onUpdateData(node.id, {
                    assetRole: e.target.value as CanvasNodeData["assetRole"],
                  })
                }
                className="h-7 flex-1 rounded-md border border-white/10 bg-[#111114] px-2 text-[11px] text-teal-300 focus:outline-none"
              >
                <option value="角色主体">角色主体锁定</option>
                <option value="场景锚点">场景风格锚点</option>
                <option value="画风参考">画风参考</option>
                <option value="服装道具">服装道具锁定</option>
              </select>
              <label className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md bg-white/10 px-2 text-[11px] text-white hover:bg-white/20">
                <Upload className="size-3" />
                <span>上传</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>

            <div className="relative aspect-video overflow-hidden rounded-lg border border-white/10 bg-[#0f1318]">
              {currentImg ? (
                <img src={currentImg} alt={node.title} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-1 text-[11px] text-white/40">
                  <Film className="size-5 text-teal-400/50" />
                  <span>上传本地参考图或点击 ▶ 生成三视图</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between text-[11px] text-white/75">
              <span>一致性权重</span>
              <span className="font-mono text-teal-300">
                {Math.round((node.data.referenceWeight ?? 0.85) * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={node.data.referenceWeight ?? 0.85}
              onChange={(e) =>
                onUpdateData(node.id, { referenceWeight: parseFloat(e.target.value) })
              }
              className="h-1 w-full accent-teal-400"
            />
          </>
        )}

        {/* AUDIO GENERATION NODE */}
        {node.kind === "audio" && (
          <AudioNodeContent
            data={node.data}
            upstreamText={upstreamPrompt}
            onUpdateData={(patch) => onUpdateData(node.id, patch)}
            onNotify={onNotify}
          />
        )}

        {/* SMART EDIT / TIMELINE NODE */}
        {node.kind === "smartEdit" && (
          <SmartEditNodeContent
            data={node.data}
            connectedVideoNodes={connectedVideoNodes}
            connectedAudioUrl={connectedAudioUrl}
            hasConnectedAudio={hasConnectedAudio}
            projectName={projectName}
            onUpdateData={(patch) => onUpdateData(node.id, patch)}
            onNotify={onNotify}
          />
        )}

        {/* RELIGHT NODE */}
        {node.kind === "relight" && (
          <RelightNodeContent
            data={node.data}
            onUpdateData={(patch) => onUpdateData(node.id, patch)}
            onLightbox={(url) => onLightboxImage(url, node.title)}
          />
        )}

        {/* MULTI-ANGLE NODE */}
        {node.kind === "multiAngle" && (
          <MultiAngleNodeContent
            data={node.data}
            onUpdateData={(patch) => onUpdateData(node.id, patch)}
            onLightbox={(url) => onLightboxImage(url, node.title)}
          />
        )}

        {/* COMFYUI WORKFLOW NODE */}
        {node.kind === "comfy" && (
          <ComfyNodeContent
            data={node.data}
            onUpdateData={(patch) => onUpdateData(node.id, patch)}
            onLightbox={(url) => onLightboxImage(url, node.title)}
          />
        )}
      </div>
    </div>
  );
}
