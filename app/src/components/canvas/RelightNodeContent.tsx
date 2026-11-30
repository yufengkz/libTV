"use client";

import React from "react";
import { Sun } from "lucide-react";
import { CanvasNodeData } from "@/types/canvas";

interface RelightNodeContentProps {
  data: CanvasNodeData;
  onUpdateData: (patch: Partial<CanvasNodeData>) => void;
  onLightbox?: (url: string) => void;
}

const TEMPS: NonNullable<CanvasNodeData["relightTemp"]>[] = [
  "青橙电影双色",
  "暖钨丝 3200K",
  "自然日光 5600K",
  "冷月光 7500K",
  "赛博洋红",
];

export function RelightNodeContent({
  data,
  onUpdateData,
  onLightbox,
}: RelightNodeContentProps) {
  const az = data.relightAzimuth ?? 45;
  const el = data.relightElevation ?? 30;
  const intensity = data.relightIntensity ?? 78;
  const temp = data.relightTemp || "青橙电影双色";
  const rim = data.relightRimLight ?? true;
  const outImg = data.generatedImages?.[0];

  // 计算光源指示点位置
  const rad = (az * Math.PI) / 180;
  const dist = Math.max(10, 38 - (el / 90) * 24);
  const dotX = 50 + Math.sin(rad) * dist;
  const dotY = 50 - Math.cos(rad) * dist;

  return (
    <div className="flex flex-col gap-2 text-[11px]" onPointerDown={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-2.5">
        {/* 光源方位圆盘 */}
        <div
          className="relative size-20 shrink-0 cursor-crosshair rounded-full border border-white/15 bg-radial from-amber-400/20 via-[#151822] to-[#0b0d12]"
          title="点击调整主光源方位"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const dx = e.clientX - (rect.left + rect.width / 2);
            const dy = -(e.clientY - (rect.top + rect.height / 2));
            const nextAz = Math.round((Math.atan2(dx, dy) * 180) / Math.PI);
            onUpdateData({ relightAzimuth: nextAz });
          }}
        >
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="size-3 rounded-full bg-white/25" />
          </div>
          <div
            className="absolute -ml-2 -mt-2 flex size-4 items-center justify-center rounded-full bg-amber-400 text-black shadow-[0_0_12px_#fbbf24]"
            style={{ left: `${dotX}%`, top: `${dotY}%` }}
          >
            <Sun className="size-2.5" />
          </div>
        </div>

        <div className="flex-1 space-y-1.5">
          <div className="flex items-center justify-between text-[10px] text-white/70">
            <span>方位 {az}°</span>
            <span>仰角 {el}°</span>
          </div>
          <input
            type="range"
            min={-180}
            max={180}
            value={az}
            onChange={(e) => onUpdateData({ relightAzimuth: Number(e.target.value) })}
            className="h-1 w-full accent-amber-400"
          />
          <input
            type="range"
            min={-20}
            max={85}
            value={el}
            onChange={(e) => onUpdateData({ relightElevation: Number(e.target.value) })}
            className="h-1 w-full accent-amber-400"
          />
          <div className="flex items-center justify-between text-[10px] text-white/60">
            <span>光强 {intensity}%</span>
            <label className="flex cursor-pointer items-center gap-1">
              <input
                type="checkbox"
                checked={rim}
                onChange={(e) => onUpdateData({ relightRimLight: e.target.checked })}
                className="accent-amber-400"
              />
              <span>轮廓光</span>
            </label>
          </div>
        </div>
      </div>

      <select
        value={temp}
        onChange={(e) =>
          onUpdateData({ relightTemp: e.target.value as CanvasNodeData["relightTemp"] })
        }
        className="h-7 w-full rounded-md border border-white/10 bg-[#121212] px-2 text-[11px] text-white"
      >
        {TEMPS.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </select>

      {outImg && (
        <button
          type="button"
          onClick={() => onLightbox?.(outImg)}
          className="overflow-hidden rounded-lg border border-white/10"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={outImg} alt="打光结果" className="aspect-video w-full object-cover" />
        </button>
      )}
    </div>
  );
}
