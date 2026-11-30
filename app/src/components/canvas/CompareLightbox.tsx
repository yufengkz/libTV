"use client";

import React, { useState } from "react";
import { Columns2, Download, X } from "lucide-react";

export interface LightboxPayload {
  url: string;
  title: string;
  compareUrl?: string;
  compareLabel?: string;
  initialCompare?: boolean;
}

interface CompareLightboxProps {
  lightbox: LightboxPayload | null;
  onClose: () => void;
}

export function CompareLightbox({ lightbox, onClose }: CompareLightboxProps) {
  const [comparing, setComparing] = useState(Boolean(lightbox?.initialCompare && lightbox?.compareUrl));
  const [splitPct, setSplitPct] = useState(50);

  React.useEffect(() => {
    setComparing(Boolean(lightbox?.initialCompare && lightbox?.compareUrl));
    setSplitPct(50);
  }, [lightbox]);

  if (!lightbox) return null;

  const canCompare = Boolean(lightbox.compareUrl && lightbox.compareUrl !== lightbox.url);

  const handlePointerSlide = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const update = (clientX: number) => {
      const pct = Math.max(2, Math.min(98, ((clientX - rect.left) / rect.width) * 100));
      setSplitPct(pct);
    };
    update(e.clientX);
    const onMove = (ev: PointerEvent) => update(ev.clientX);
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/88 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        className="animate-float-in relative flex max-h-[92vh] max-w-[92vw] flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#14151a] shadow-[0_28px_80px_rgba(0,0,0,0.85)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-[#0b0c10]">
          {comparing && canCompare ? (
            <div
              onPointerDown={handlePointerSlide}
              className="relative max-h-full max-w-full cursor-ew-resize select-none overflow-hidden"
            >
              {/* After (Current) */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={lightbox.url}
                alt={lightbox.title}
                draggable={false}
                className="block max-h-[calc(92vh-76px)] max-w-[88vw] object-contain"
              />
              {/* Before (Clipped overlay) */}
              <div
                style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                className="pointer-events-none absolute inset-0"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={lightbox.compareUrl!}
                  alt={lightbox.compareLabel || "原图"}
                  draggable={false}
                  className="block h-full w-full object-contain"
                />
              </div>
              {/* Vertical Divider Handle */}
              <div
                style={{ left: `${splitPct}%` }}
                className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-[#09caf5] shadow-[0_0_12px_rgba(9,202,245,0.85)]"
              >
                <div className="absolute left-1/2 top-1/2 flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[#09caf5] bg-[#14151a]/95 text-[#09caf5] shadow-xl">
                  <Columns2 className="size-4" />
                </div>
              </div>
              {/* Labels */}
              <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-medium text-white/90">
                {lightbox.compareLabel || "原图 / 上一版"}
              </span>
              <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-[#09caf5]/25 px-2.5 py-1 text-[11px] font-semibold text-[#7ae8ff]">
                当前结果
              </span>
            </div>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={lightbox.url}
              alt={lightbox.title}
              className="block max-h-[calc(92vh-76px)] max-w-[88vw] object-contain"
            />
          )}
        </div>

        <div className="flex items-center justify-between gap-4 border-t border-white/10 px-4 py-3 text-[13px]">
          <div className="min-w-0">
            <div className="truncate font-semibold text-white">{lightbox.title}</div>
            {comparing && canCompare && (
              <div className="text-[11px] text-white/50">
                左右拖动分割线对比画面细节（{Math.round(splitPct)}%）
              </div>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {canCompare && (
              <button
                type="button"
                onClick={() => setComparing((v) => !v)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12px] font-medium transition-colors ${
                  comparing
                    ? "border-[#09caf5] bg-[#09caf5]/20 text-[#09caf5]"
                    : "border-white/15 bg-white/[0.06] text-white/85 hover:bg-white/10"
                }`}
              >
                <Columns2 className="size-3.5" />
                <span>{comparing ? "退出对比" : "对比原图"}</span>
              </button>
            )}
            <a
              href={lightbox.url}
              download={`${lightbox.title}.png`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#09caf5] px-3 py-1.5 text-[12px] font-semibold text-[#04202f] hover:bg-[#5ddcff]"
            >
              <Download className="size-3.5" />
              <span>下载原图</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭大图预览"
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-white/10 px-3 py-1.5 text-[12px] text-white hover:bg-white/20"
            >
              <X className="size-3.5" />
              <span>关闭</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
