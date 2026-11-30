"use client";

import React, { useRef, useState } from "react";
import { Download, Music, Pause, Play, Upload } from "lucide-react";
import { CanvasNodeData } from "@/types/canvas";
import { apiClient } from "@/lib/apiClient";

interface AudioNodeContentProps {
  data: CanvasNodeData;
  upstreamText?: string;
  onUpdateData: (patch: Partial<CanvasNodeData>) => void;
  onNotify?: (msg: string) => void;
}

const AUDIO_PRESETS: Record<NonNullable<CanvasNodeData["audioMode"]>, string[]> = {
  "AI 配音": ["磁性电影旁白", "温柔少女音", "紧张悬疑男声", "古风戏腔"],
  背景音乐: ["赛博氛围电子", "史诗交响", "国风古筝箫声", "复古胶片爵士"],
  环境音效: ["雨夜城市街道", "狂风荒漠呼啸", "实验室电流嗡鸣", "海浪拍岸"],
};

export function AudioNodeContent({
  data,
  onUpdateData,
  onNotify,
}: AudioNodeContentProps) {
  const [playing, setPlaying] = useState(false);
  const audioElRef = useRef<HTMLAudioElement>(null);

  const mode = data.audioMode || "AI 配音";
  const presets = AUDIO_PRESETS[mode];
  const preset = data.voicePreset || presets[0];
  const hasRealAudio = Boolean(data.generatedAudioUrl);

  const togglePlay = () => {
    if (!hasRealAudio || !audioElRef.current) return;
    if (playing) {
      audioElRef.current.pause();
      setPlaying(false);
    } else {
      audioElRef.current.play().catch(() => {});
      setPlaying(true);
    }
  };

  const handleUploadAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const saved = await apiClient.uploadMediaFile(file);
      onUpdateData({ generatedAudioUrl: saved.url, usedRealApi: true, lastError: undefined });
      onNotify?.("本地音频已导入并绑定至节点");
    } catch (err) {
      onNotify?.(`音频上传失败：${err instanceof Error ? err.message : "未知错误"}`);
    }
  };

  return (
    <div className="flex flex-col gap-2" onPointerDown={(e) => e.stopPropagation()}>
      {hasRealAudio && (
        <audio
          ref={audioElRef}
          src={data.generatedAudioUrl}
          onEnded={() => setPlaying(false)}
          className="hidden"
        />
      )}

      {/* Mode Switch */}
      <div className="grid grid-cols-3 gap-1 rounded-lg bg-white/[0.04] p-0.5 text-[11px]">
        {(["AI 配音", "背景音乐", "环境音效"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => onUpdateData({ audioMode: m, voicePreset: AUDIO_PRESETS[m][0] })}
            className={`cursor-pointer rounded-md py-1 transition-colors ${
              mode === m
                ? "bg-[#fbbf24]/20 font-medium text-[#fbbf24]"
                : "text-white/65 hover:text-white"
            }`}
          >
            {m}
          </button>
        ))}
      </div>

      {/* Preset selector */}
      <select
        aria-label="选择音频风格或音色"
        value={preset}
        onChange={(e) => onUpdateData({ voicePreset: e.target.value })}
        className="h-7 w-full rounded-md border border-white/10 bg-[#121212] px-2 text-[11px] text-[#f7f7f7] focus:border-[#fbbf24] focus:outline-none"
      >
        {presets.map((p) => (
          <option key={p} value={p}>
            {p}
          </option>
        ))}
      </select>

      <textarea
        rows={2}
        value={data.audioText || ""}
        onChange={(e) => onUpdateData({ audioText: e.target.value })}
        placeholder="输入需要合成的台词、旁白或音频描述..."
        className="w-full resize-none rounded-md border border-white/10 bg-[#121212] p-2 text-[11px] text-[#f7f7f7] placeholder:text-white/35 focus:border-[#fbbf24] focus:outline-none"
      />

      {/* Real Audio Player or Upload */}
      {hasRealAudio ? (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-400/25 bg-[#111518] px-2.5 py-2">
          <button
            type="button"
            aria-label={playing ? "停止播放音频" : "播放音频"}
            onClick={togglePlay}
            className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-emerald-400 text-[#042014] transition-transform hover:scale-105"
          >
            {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5 fill-current" />}
          </button>
          <div className="flex-1 truncate text-[11px] text-emerald-300">
            真实音轨已就绪 · {preset}
          </div>
          <a
            href={data.generatedAudioUrl}
            download="libtv-audio.mp3"
            title="下载音频文件"
            className="flex size-6 items-center justify-center rounded bg-white/10 text-emerald-300 hover:bg-emerald-400 hover:text-black"
          >
            <Download className="size-3" />
          </a>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-white/12 bg-[#111215] px-2.5 py-2 text-[10px] text-white/50">
          <span className="flex items-center gap-1.5 truncate">
            <Music className="size-3.5 text-amber-400/70" />
            <span>点击 ▶ 合成真实音频</span>
          </span>
          <label className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded bg-white/10 px-2 py-1 text-white/80 hover:bg-white/20">
            <Upload className="size-3" />
            <span>导入</span>
            <input
              type="file"
              accept="audio/*"
              onChange={handleUploadAudio}
              className="hidden"
            />
          </label>
        </div>
      )}
    </div>
  );
}
