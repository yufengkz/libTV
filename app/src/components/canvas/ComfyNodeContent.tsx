"use client";

import React, { useState } from "react";
import { Cpu, Upload } from "lucide-react";
import { CanvasNodeData } from "@/types/canvas";
import { apiClient } from "@/lib/apiClient";

interface ComfyNodeContentProps {
  data: CanvasNodeData;
  onUpdateData: (patch: Partial<CanvasNodeData>) => void;
  onLightbox?: (url: string) => void;
}

export function ComfyNodeContent({
  data,
  onUpdateData,
  onLightbox,
}: ComfyNodeContentProps) {
  const [pingMsg, setPingMsg] = useState<string | null>(null);
  const outImg = data.generatedImages?.[0];

  const handleCheck = async () => {
    setPingMsg("探测中...");
    try {
      const res = await apiClient.checkComfy(data.comfyEndpoint);
      setPingMsg(res.ok ? "ComfyUI 在线" : res.error || "未连接");
    } catch {
      setPingMsg("无法连接本机 ComfyUI");
    }
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      onUpdateData({ comfyWorkflowJson: String(reader.result || "") });
    };
    reader.readAsText(file);
  };

  return (
    <div className="flex flex-col gap-2 text-[11px]" onPointerDown={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={data.comfyEndpoint || "http://127.0.0.1:8188"}
          onChange={(e) => onUpdateData({ comfyEndpoint: e.target.value })}
          placeholder="http://127.0.0.1:8188"
          className="h-7 flex-1 rounded border border-white/10 bg-[#121212] px-2 text-[10px] text-white"
        />
        <button
          type="button"
          onClick={handleCheck}
          className="flex h-7 cursor-pointer items-center gap-1 rounded bg-white/10 px-2 text-[10px] text-white hover:bg-white/20"
        >
          <Cpu className="size-3 text-emerald-400" />
          <span>探活</span>
        </button>
      </div>

      {pingMsg && <div className="text-[10px] text-emerald-300">{pingMsg}</div>}

      <div className="flex items-center justify-between gap-1.5">
        <input
          type="text"
          value={data.comfyPromptNodeId || ""}
          onChange={(e) => onUpdateData({ comfyPromptNodeId: e.target.value })}
          placeholder="提示词节点 ID (留空自动匹配 CLIPTextEncode)"
          className="h-7 flex-1 rounded border border-white/10 bg-[#121212] px-2 text-[10px] text-white/85"
        />
        <label className="flex h-7 cursor-pointer items-center gap-1 rounded border border-white/15 bg-white/5 px-2 text-[10px] text-white/80 hover:bg-white/15">
          <Upload className="size-3" />
          <span>导入 JSON</span>
          <input type="file" accept=".json" className="hidden" onChange={handleImportJson} />
        </label>
      </div>

      <textarea
        rows={2}
        value={data.comfyWorkflowJson || ""}
        onChange={(e) => onUpdateData({ comfyWorkflowJson: e.target.value })}
        placeholder="粘贴 ComfyUI API 格式工作流 JSON..."
        className="w-full resize-none rounded border border-white/10 bg-[#0f1014] p-1.5 font-mono text-[10px] text-white/75 focus:border-emerald-400 focus:outline-none"
      />

      {outImg && (
        <button
          type="button"
          onClick={() => onLightbox?.(outImg)}
          className="overflow-hidden rounded-lg border border-white/10"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={outImg} alt="ComfyUI 输出" className="aspect-video w-full object-cover" />
        </button>
      )}
    </div>
  );
}
