"use client";

import React from "react";
import {
  AudioLines,
  BookmarkPlus,
  Camera,
  Clapperboard,
  Columns2,
  Compass,
  Download,
  Film,
  Grid2x2,
  Maximize2,
  MessageSquareText,
  Music,
  ScanFace,
  Sparkles,
  Subtitles,
  Sun,
  Video,
  Wand2,
} from "lucide-react";
import { CanvasNode } from "@/types/canvas";

export type FloatingActionType =
  | "mocap"
  | "upscale"
  | "removeSubtitle"
  | "reshoot"
  | "splitAV"
  | "extractFrames"
  | "lastFrame"
  | "img2vid"
  | "imgEdit"
  | "imgUpscale"
  | "relight"
  | "multiAngle"
  | "splitGrid"
  | "panorama"
  | "saveAsset"
  | "fullscreen"
  | "compare"
  | "textPolish"
  | "textToVideo"
  | "textToAudio";

interface FloatingNodeToolbarProps {
  node: CanvasNode;
  busyAction: string | null;
  hasCompareSource?: boolean;
  omnibarDismissed?: boolean;
  onToggleOmnibar?: () => void;
  onAction: (action: FloatingActionType, node: CanvasNode) => void;
}

export function FloatingNodeToolbar({
  node,
  busyAction,
  hasCompareSource = false,
  omnibarDismissed = false,
  onToggleOmnibar,
  onAction,
}: FloatingNodeToolbarProps) {
  const isMediaKind =
    node.kind === "video" ||
    node.kind === "image" ||
    node.kind === "asset" ||
    node.kind === "relight" ||
    node.kind === "multiAngle";

  if (!isMediaKind && node.kind !== "text") {
    return null;
  }

  const mediaUrl =
    node.kind === "video"
      ? node.data.generatedVideoUrl
      : node.data.generatedImages?.[node.data.activeImageIndex || 0] ||
        node.data.uploadedUrl;

  const btnCls =
    "pointer-events-auto inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg px-2 text-[11px] font-medium text-white/85 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="animate-float-in pointer-events-none flex items-center gap-0.5 rounded-2xl border border-white/15 bg-[#16171d]/95 px-2 py-1.5 shadow-[0_12px_36px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-xl"
    >
      {node.kind === "text" ? (
        <>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => onAction("textPolish", node)}
            className={btnCls}
            title="AI 智能润色提示词"
          >
            <Wand2 className="size-3.5 text-violet-300" />
            <span>AI 润色</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => onAction("textToVideo", node)}
            className={btnCls}
            title="从该提示词快速派生视频节点并连线"
          >
            <Video className="size-3.5 text-emerald-400" />
            <span>派生视频</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => onAction("textToAudio", node)}
            className={btnCls}
            title="从该提示词快速派生配乐/配音节点"
          >
            <Music className="size-3.5 text-amber-300" />
            <span>派生音频</span>
          </button>
        </>
      ) : node.kind === "video" ? (
        <>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => onAction("mocap", node)}
            className={btnCls}
            title="基于当前视频创建动作捕捉/姿态驱动节点"
          >
            <ScanFace className="size-3.5 text-[#09caf5]" />
            <span>动作捕捉</span>
          </button>
          <span className="h-3.5 w-px bg-white/10" />
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => onAction("upscale", node)}
            className={btnCls}
            title="创建高清重制/超分节点"
          >
            <Sparkles className="size-3.5 text-amber-300" />
            <span>高清</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busyAction) || !mediaUrl}
            onClick={() => onAction("removeSubtitle", node)}
            className={btnCls}
            title="使用本机 FFmpeg 去除视频底部字幕"
          >
            <Subtitles className="size-3.5 text-white/75" />
            <span>{busyAction === "removeSubtitle" ? "去字幕中..." : "去字幕"}</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => onAction("reshoot", node)}
            className={btnCls}
            title="沿用首帧与提示词派生重拍镜头"
          >
            <Clapperboard className="size-3.5 text-emerald-400" />
            <span>重拍</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busyAction) || !mediaUrl}
            onClick={() => onAction("splitAV", node)}
            className={btnCls}
            title="使用本机 FFmpeg 将视频拆分为纯画面视频节点 + 独立音频节点"
          >
            <AudioLines className="size-3.5 text-amber-400" />
            <span>{busyAction === "splitAV" ? "分离中..." : "分离音视频"}</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busyAction) || !mediaUrl}
            onClick={() => onAction("extractFrames", node)}
            className={btnCls}
            title="使用本机 FFmpeg 均匀抽取关键帧并铺开为图片分镜节点"
          >
            <Film className="size-3.5 text-[#04caf6]" />
            <span>{busyAction === "extractFrames" ? "拉片中..." : "逐帧拉片"}</span>
          </button>
          <span className="h-3.5 w-px bg-white/10" />
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => onAction("lastFrame", node)}
            className={btnCls}
            title="提取末帧并续接下一镜头"
          >
            <Camera className="size-3.5 text-white/80" />
            <span>末帧续接</span>
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={() => onAction("imgEdit", node)}
            className={btnCls}
            title="以当前图片创建元素编辑/图生图节点"
          >
            <Sparkles className="size-3.5 text-violet-300" />
            <span>元素编辑</span>
          </button>
          <button
            type="button"
            onClick={() => onAction("imgUpscale", node)}
            className={btnCls}
            title="高清细节增强重绘"
          >
            <Sparkles className="size-3.5 text-amber-300" />
            <span>4K高清</span>
          </button>
          <button
            type="button"
            onClick={() => onAction("multiAngle", node)}
            className={btnCls}
            title="连接多角度机位节点"
          >
            <Compass className="size-3.5 text-[#09caf5]" />
            <span>多角度</span>
          </button>
          <button
            type="button"
            disabled={!mediaUrl}
            onClick={() => onAction("splitGrid", node)}
            className={btnCls}
            title="4/9 宫格切分为独立图像节点"
          >
            <Grid2x2 className="size-3.5 text-violet-300" />
            <span>宫格切分</span>
          </button>
          <button
            type="button"
            onClick={() => onAction("relight", node)}
            className={btnCls}
            title="连接电影打光精修节点"
          >
            <Sun className="size-3.5 text-amber-400" />
            <span>打光</span>
          </button>
          <button
            type="button"
            onClick={() => onAction("panorama", node)}
            className={btnCls}
            title="扩展生成 720 度全景场景图"
          >
            <Camera className="size-3.5 text-cyan-300" />
            <span>720°全景</span>
          </button>
          <span className="h-3.5 w-px bg-white/10" />
          <button
            type="button"
            onClick={() => onAction("img2vid", node)}
            className={btnCls}
            title="以当前图片作为首帧创建图生视频节点"
          >
            <Video className="size-3.5 text-emerald-400" />
            <span>图生视频</span>
          </button>
          {node.kind !== "asset" && (
            <button
              type="button"
              onClick={() => onAction("saveAsset", node)}
              className={btnCls}
              title="沉淀为角色/素材资产"
            >
              <BookmarkPlus className="size-3.5 text-teal-300" />
              <span>存角色</span>
            </button>
          )}
        </>
      )}

      {mediaUrl && (
        <>
          <span className="h-3.5 w-px bg-white/10" />
          {node.kind !== "video" && hasCompareSource && (
            <button
              type="button"
              onClick={() => onAction("compare", node)}
              title="拖动分割线对比原图 / 上一版本"
              className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-[#09caf5]/15 px-2 text-[11px] font-medium text-[#09caf5] hover:bg-[#09caf5]/25"
            >
              <Columns2 className="size-3.5" />
              <span>对比</span>
            </button>
          )}
          <a
            href={mediaUrl}
            download={`${node.title}.${node.kind === "video" ? "mp4" : "png"}`}
            title="下载媒体文件"
            aria-label="下载媒体文件"
            className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-white/75 hover:bg-white/10 hover:text-white"
          >
            <Download className="size-3.5" />
          </a>
          {node.kind !== "video" && (
            <button
              type="button"
              onClick={() => onAction("fullscreen", node)}
              title="放大全屏预览"
              aria-label="放大全屏预览"
              className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-white/75 hover:bg-white/10 hover:text-white"
            >
              <Maximize2 className="size-3.5" />
            </button>
          )}
        </>
      )}

      {onToggleOmnibar && node.kind !== "asset" && (
        <>
          <span className="h-3.5 w-px bg-white/10" />
          <button
            type="button"
            onClick={onToggleOmnibar}
            title={omnibarDismissed ? "展开节点指令框" : "收起节点指令框"}
            className={`inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition-colors ${
              omnibarDismissed
                ? "bg-[#09caf5]/20 text-[#09caf5] hover:bg-[#09caf5]/30"
                : "text-white/60 hover:bg-white/10 hover:text-white"
            }`}
          >
            <MessageSquareText className="size-3.5" />
            <span>{omnibarDismissed ? "指令框" : "收起"}</span>
          </button>
        </>
      )}
    </div>
  );
}

