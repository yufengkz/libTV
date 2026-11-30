"use client";

import React from "react";
import { Compass } from "lucide-react";
import { CanvasNodeData } from "@/types/canvas";

interface MultiAngleNodeContentProps {
  data: CanvasNodeData;
  onUpdateData: (patch: Partial<CanvasNodeData>) => void;
  onLightbox?: (url: string) => void;
}

const SHOT_SIZES: NonNullable<CanvasNodeData["angleShotSize"]>[] = [
  "特写",
  "近景",
  "中景",
  "全景",
  "鸟瞰",
];

export function MultiAngleNodeContent({
  data,
  onUpdateData,
  onLightbox,
}: MultiAngleNodeContentProps) {
  const az = data.angleAzimuth ?? 40;
  const el = data.angleElevation ?? 12;
  const shotSize = data.angleShotSize || "中景";
  const keepId = data.angleKeepIdentity ?? true;
  const outImg = data.generatedImages?.[0];

  return (
    <div className="flex flex-col gap-2 text-[11px]" onPointerDown={(e) => e.stopPropagation()}>
      <div className="rounded-lg border border-white/10 bg-[#101218] p-2.5 space-y-1.5">
        <div className="flex items-center justify-between text-[10px] text-white/75">
          <span className="flex items-center gap-1 text-[#09caf5]">
            <Compass className="size-3" />
            水平旋转 {az}°
          </span>
          <span>俯仰 {el}°</span>
        </div>
        <input
          type="range"
          min={-180}
          max={180}
          value={az}
          onChange={(e) => onUpdateData({ angleAzimuth: Number(e.target.value) })}
          className="h-1 w-full accent-[#09caf5]"
        />
        <input
          type="range"
          min={-45}
          max={75}
          value={el}
          onChange={(e) => onUpdateData({ angleElevation: Number(e.target.value) })}
          className="h-1 w-full accent-[#09caf5]"
        />
        <div className="flex items-center justify-between pt-1">
          <div className="flex gap-1">
            {SHOT_SIZES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onUpdateData({ angleShotSize: s })}
                className={`cursor-pointer rounded px-1.5 py-0.5 text-[10px] ${
                  shotSize === s
                    ? "bg-[#09caf5]/25 font-medium text-[#09caf5]"
                    : "bg-white/5 text-white/60 hover:text-white"
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
        <label className="flex cursor-pointer items-center gap-1.5 pt-0.5 text-[10px] text-white/70">
          <input
            type="checkbox"
            checked={keepId}
            onChange={(e) => onUpdateData({ angleKeepIdentity: e.target.checked })}
            className="accent-[#09caf5]"
          />
          <span>严格锁定原图人物五官与服装一致性</span>
        </label>
      </div>

      {outImg && (
        <button
          type="button"
          onClick={() => onLightbox?.(outImg)}
          className="overflow-hidden rounded-lg border border-white/10"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={outImg} alt="多角度生成图" className="aspect-video w-full object-cover" />
        </button>
      )}
    </div>
  );
}
