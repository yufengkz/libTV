"use client";

import React from "react";
import { Download, Film, Sparkles, Upload, Video } from "lucide-react";
import { CanvasNodeData } from "@/types/canvas";
import { apiClient } from "@/lib/apiClient";

interface VideoNodePreviewProps {
  data: CanvasNodeData;
  isReady: boolean;
  resolvedPrompt: string;
  onUpdateData?: (patch: Partial<CanvasNodeData>) => void;
  onExtendFromLastFrame?: () => void;
  onNotify?: (msg: string) => void;
}

export function VideoNodePreview({
  data,
  onUpdateData,
  onExtendFromLastFrame,
  onNotify,
}: VideoNodePreviewProps) {
  const hasRealVideo = Boolean(data.generatedVideoUrl);

  const handleUploadVideo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onUpdateData) return;
    try {
      const saved = await apiClient.uploadMediaFile(file);
      onUpdateData({ generatedVideoUrl: saved.url, usedRealApi: true, lastError: undefined });
      onNotify?.("本地视频已哈希落盘并绑定至节点");
    } catch (err) {
      onNotify?.(`视频上传失败：${err instanceof Error ? err.message : "未知错误"}`);
    }
  };

  return (
    <div className="flex flex-col gap-1.5" onPointerDown={(e) => e.stopPropagation()}>
      <div className="relative overflow-hidden rounded-lg border border-white/10 bg-[#0d1016]">
        {hasRealVideo ? (
          <>
            <video
              src={data.generatedVideoUrl}
              poster={data.generatedPoster}
              controls
              playsInline
              loop
              className="block aspect-video w-full bg-black object-cover"
            />
            <div className="absolute right-2 top-2 flex items-center gap-1">
              <span className="flex items-center gap-0.5 rounded bg-emerald-500/85 px-1.5 py-0.5 text-[9px] font-semibold text-black">
                <Film className="size-2.5" />
                实拍视频
              </span>
              <a
                href={data.generatedVideoUrl}
                download={`libtv-${(data.model || "video").toLowerCase().replace(/\s+/g, "-")}.mp4`}
                title="下载真实视频 MP4"
                className="flex size-6 items-center justify-center rounded bg-black/75 text-white/90 hover:bg-[#34d399] hover:text-black"
              >
                <Download className="size-3" />
              </a>
            </div>
          </>
        ) : (
          <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 px-4 text-center">
            {data.generatedPoster ? (
              <div className="relative h-full w-full">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={data.generatedPoster}
                  alt="首帧参考"
                  className="h-full w-full object-cover opacity-45"
                />
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-black/45 p-3">
                  <Video className="size-5 text-emerald-400" />
                  <span className="text-[11px] font-medium text-white/90">
                    已就绪首帧参考 · 点击 ▶ 调用真实视频模型
                  </span>
                </div>
              </div>
            ) : (
              <>
                <Video className="size-6 text-white/25" />
                <div className="text-[11px] text-white/55">
                  点击右上角 ▶ 调用视频模型生成，或上传本地视频
                </div>
                {onUpdateData && (
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-[10px] text-white/80 hover:bg-white/15">
                    <Upload className="size-3" />
                    <span>导入本地 MP4 / WebM</span>
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime"
                      onChange={handleUploadVideo}
                      className="hidden"
                    />
                  </label>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {hasRealVideo && onExtendFromLastFrame && (
        <button
          type="button"
          onClick={onExtendFromLastFrame}
          className="flex cursor-pointer items-center justify-center gap-1 rounded-md border border-emerald-400/30 bg-emerald-500/10 py-1 text-[10px] font-medium text-emerald-300 hover:bg-emerald-500/20"
        >
          <Sparkles className="size-3" />
          <span>提取末帧 · 续接下一镜头</span>
        </button>
      )}
    </div>
  );
}
