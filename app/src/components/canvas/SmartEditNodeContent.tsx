"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Download,
  FileArchive,
  Film,
  Sparkles,
} from "lucide-react";
import { CanvasNode, CanvasNodeData, TimelineClip } from "@/types/canvas";
import { apiClient } from "@/lib/apiClient";

interface SmartEditNodeContentProps {
  data: CanvasNodeData;
  connectedVideoNodes: CanvasNode[];
  connectedAudioUrl?: string;
  hasConnectedAudio: boolean;
  projectName?: string;
  onUpdateData: (patch: Partial<CanvasNodeData>) => void;
  onNotify?: (msg: string) => void;
}

const TRANSITIONS: TimelineClip["transition"][] = [
  "硬切",
  "叠化",
  "黑场过渡",
  "闪电转场",
  "推拉变焦",
];

const LUTS: NonNullable<CanvasNodeData["lutPreset"]>[] = [
  "原片直出",
  "电影青橙",
  "黑白胶片",
  "赛博霓虹",
  "日系清新",
];

export function SmartEditNodeContent({
  data,
  connectedVideoNodes,
  connectedAudioUrl,
  hasConnectedAudio,
  projectName,
  onUpdateData,
  onNotify,
}: SmartEditNodeContentProps) {
  const [selectedClipIdx, setSelectedClipIdx] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportingDraft, setExportingDraft] = useState(false);

  const clips: Array<TimelineClip & { videoUrl?: string }> = useMemo(() => {
    const existingMap = new Map((data.clips || []).map((c) => [c.sourceNodeId, c]));
    return connectedVideoNodes.map((vn, i) => {
      const existing = existingMap.get(vn.id);
      return {
        id: existing?.id || `clip-${vn.id}`,
        sourceNodeId: vn.id,
        title: vn.title,
        duration: existing?.duration || vn.data.duration || 5,
        transition: existing?.transition || (i === 0 ? "硬切" : "叠化"),
        subtitle:
          existing?.subtitle ||
          (vn.data.prompt ? vn.data.prompt.slice(0, 24) : `镜头 0${i + 1}`),
        accentColor: i % 2 === 0 ? "#09caf5" : "#34d399",
        seed: vn.data.seed || 1000 + i * 777,
        prompt: vn.data.prompt || vn.title,
        videoUrl: vn.data.generatedVideoUrl,
      };
    });
  }, [connectedVideoNodes, data.clips]);

  const realVideoUrls = useMemo(
    () => clips.map((c) => c.videoUrl).filter((u): u is string => Boolean(u)),
    [clips]
  );

  const previewUrl =
    data.exportedVideoUrl ||
    clips[Math.min(selectedClipIdx, Math.max(0, clips.length - 1))]?.videoUrl ||
    realVideoUrls[0];

  const totalDuration = clips.reduce((sum, c) => sum + c.duration, 0);

  const moveClip = (index: number, dir: -1 | 1) => {
    const nextIdx = index + dir;
    if (nextIdx < 0 || nextIdx >= clips.length) return;
    const copy = [...clips];
    const [item] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, item);
    onUpdateData({ clips: copy });
  };

  const updateClipTransition = (index: number, transition: TimelineClip["transition"]) => {
    const copy = clips.map((c, i) => (i === index ? { ...c, transition } : c));
    onUpdateData({ clips: copy });
  };

  // 仅执行真实的 FFmpeg 多段视频归一化拼接导出 MP4
  const handleExportFinal = async () => {
    if (realVideoUrls.length === 0) {
      onNotify?.("上游暂无已生成的真实视频片段，请先运行视频节点或导入本地视频");
      return;
    }
    setExporting(true);
    try {
      const res = await apiClient.concatVideos({
        videoUrls: realVideoUrls,
        audioUrl: connectedAudioUrl,
        format: data.exportFormat || "16:9 横屏成片",
      });
      onUpdateData({ exportedVideoUrl: res.videoUrl });
      const a = document.createElement("a");
      a.href = res.videoUrl;
      a.download = `${projectName || "libtv-final"}.mp4`;
      a.click();
      onNotify?.("FFmpeg 真成片 MP4 拼接导出成功！");
    } catch (err) {
      onNotify?.(
        `成片拼接失败：${err instanceof Error ? err.message : "请检查 FFmpeg 路径配置"}`
      );
    } finally {
      setExporting(false);
    }
  };

  // 一键导出剪映草稿工程（draft_content.json）
  const handleExportJianYing = async () => {
    if (clips.length === 0) {
      onNotify?.("请先将上游视频节点连接到智能剪辑节点");
      return;
    }
    setExportingDraft(true);
    try {
      const res = await apiClient.exportJianYing({
        projectName: projectName || "libTV_Project",
        clips,
        audioUrl: connectedAudioUrl,
        format: data.exportFormat,
      });
      onNotify?.(`剪映草稿已生成至本地：${res.draftDir}`);
    } catch (err) {
      onNotify?.(`剪映草稿导出失败：${err instanceof Error ? err.message : "未知错误"}`);
    } finally {
      setExportingDraft(false);
    }
  };

  return (
    <div className="flex flex-col gap-2 text-[11px]" onPointerDown={(e) => e.stopPropagation()}>
      {/* Real Preview Monitor */}
      <div className="relative overflow-hidden rounded-lg border border-white/10 bg-[#0b0e14]">
        {previewUrl ? (
          <video
            key={previewUrl}
            src={previewUrl}
            controls
            playsInline
            className="block aspect-video w-full bg-black object-cover"
          />
        ) : (
          <div className="flex aspect-video w-full flex-col items-center justify-center gap-1.5 px-4 text-center">
            <Film className="size-6 text-white/25" />
            <div className="text-[11px] text-white/60">
              {clips.length > 0
                ? `已接入 ${clips.length} 个镜头，等待上游视频生成完成后可预览与拼接`
                : "连接上游视频与音频节点即可进行多轨拼接与导出"}
            </div>
          </div>
        )}
      </div>

      {/* LUT + Format */}
      <div className="flex items-center gap-1.5">
        <select
          aria-label="电影 LUT 调色"
          value={data.lutPreset || "电影青橙"}
          onChange={(e) =>
            onUpdateData({ lutPreset: e.target.value as CanvasNodeData["lutPreset"] })
          }
          className="h-7 flex-1 rounded border border-white/10 bg-[#121212] px-2 text-[11px] text-white"
        >
          {LUTS.map((l) => (
            <option key={l} value={l}>
              LUT · {l}
            </option>
          ))}
        </select>

        <select
          aria-label="成片画幅比例"
          value={data.exportFormat || "16:9 横屏成片"}
          onChange={(e) =>
            onUpdateData({ exportFormat: e.target.value as CanvasNodeData["exportFormat"] })
          }
          className="h-7 flex-1 rounded border border-white/10 bg-[#121212] px-2 text-[11px] text-white"
        >
          <option value="16:9 横屏成片">16:9 横屏成片</option>
          <option value="9:16 竖屏短剧">9:16 竖屏短剧</option>
          <option value="2.35:1 宽银幕">2.35:1 宽银幕</option>
        </select>
      </div>

      {/* Multi-track clips */}
      <div className="space-y-1.5 rounded-lg border border-white/10 bg-[#0f1116] p-2">
        <div className="flex items-center justify-between text-[10px] text-white/55">
          <span className="flex items-center gap-1">
            <Film className="size-3 text-[#38bdf8]" />
            视频轨 ({realVideoUrls.length}/{clips.length} 已就绪 · {totalDuration}s)
          </span>
          <span className={hasConnectedAudio ? "text-amber-300" : "text-white/35"}>
            {hasConnectedAudio ? "● 已接音频轨" : "○ 未接音频"}
          </span>
        </div>

        {clips.length === 0 ? (
          <div className="rounded border border-dashed border-white/10 py-2 text-center text-[10px] text-white/35">
            暂无连接的视频片段
          </div>
        ) : (
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {clips.map((c, idx) => (
              <div
                key={c.id}
                onClick={() => setSelectedClipIdx(idx)}
                className={`flex min-w-[126px] cursor-pointer flex-col gap-1 rounded border p-1.5 transition-colors ${
                  selectedClipIdx === idx
                    ? "border-[#09caf5]/70 bg-[#09caf5]/10"
                    : "border-white/10 bg-white/[0.04] hover:border-white/25"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate font-medium text-white/90">{c.title}</span>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        moveClip(idx, -1);
                      }}
                      className="cursor-pointer rounded p-0.5 text-white/40 hover:bg-white/10 hover:text-white"
                    >
                      <ArrowLeft className="size-2.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        moveClip(idx, 1);
                      }}
                      className="cursor-pointer rounded p-0.5 text-white/40 hover:bg-white/10 hover:text-white"
                    >
                      <ArrowRight className="size-2.5" />
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-1 text-[9px] text-white/55">
                  <span className={c.videoUrl ? "text-emerald-400" : "text-white/40"}>
                    {c.videoUrl ? "● 实拍" : "○ 待生成"} · {c.duration}s
                  </span>
                  <select
                    value={c.transition}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      updateClipTransition(idx, e.target.value as TimelineClip["transition"])
                    }
                    className="rounded bg-black/60 px-1 py-0.5 text-[9px] text-[#38bdf8]"
                  >
                    {TRANSITIONS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Export Buttons */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          disabled={exporting || realVideoUrls.length === 0}
          onClick={handleExportFinal}
          className="flex h-8 cursor-pointer items-center justify-center gap-1 rounded-lg bg-[#09caf5] text-[11px] font-semibold text-[#04202f] hover:bg-[#5ddcff] disabled:cursor-not-allowed disabled:opacity-45"
        >
          {exporting ? <Sparkles className="size-3 animate-spin" /> : <Download className="size-3" />}
          <span>{exporting ? "FFmpeg 拼接中..." : "FFmpeg 拼接 MP4"}</span>
        </button>

        <button
          type="button"
          disabled={exportingDraft || clips.length === 0}
          onClick={handleExportJianYing}
          className="flex h-8 cursor-pointer items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/5 text-[11px] font-medium text-white hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <FileArchive className="size-3 text-amber-300" />
          <span>{exportingDraft ? "生成中..." : "导出剪映草稿"}</span>
        </button>
      </div>
    </div>
  );
}
