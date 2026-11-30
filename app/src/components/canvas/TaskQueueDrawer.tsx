"use client";

import React from "react";
import {
  CheckCircle2,
  Clock,
  Layers,
  Loader2,
  RotateCcw,
  Trash2,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import { GenJob } from "@/types/canvas";

interface TaskQueueDrawerProps {
  open: boolean;
  jobs: GenJob[];
  onClose: () => void;
  onRetryJob: (nodeId: string) => void;
  onClearFinished: () => void;
}

export function TaskQueueDrawer({
  open,
  jobs,
  onClose,
  onRetryJob,
  onClearFinished,
}: TaskQueueDrawerProps) {
  if (!open) return null;

  return (
    <aside
      aria-label="异步任务队列"
      className="z-30 flex h-full w-[310px] shrink-0 flex-col border-l border-white/10 bg-[#141417]/95 backdrop-blur-md"
    >
      <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
        <div className="flex items-center gap-2">
          <Layers className="size-4 text-[#04caf6]" />
          <span className="text-[13px] font-semibold text-white">
            任务队列 ({jobs.length})
          </span>
        </div>
        <div className="flex items-center gap-1">
          {jobs.some((j) => j.status !== "running" && j.status !== "queued") && (
            <button
              type="button"
              onClick={onClearFinished}
              title="清理已结束任务"
              className="cursor-pointer rounded p-1 text-white/50 hover:bg-white/10 hover:text-white"
            >
              <Trash2 className="size-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded p-1 text-white/50 hover:bg-white/10 hover:text-white"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-3 text-[11px]">
        {jobs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/10 p-6 text-center text-white/40">
            暂无运行任务，点击节点运行或启动工作流后将在此实时追踪进度、缓存命中与重试状态。
          </div>
        ) : (
          jobs.map((job) => (
            <div
              key={job.id}
              className="rounded-xl border border-white/10 bg-[#1b1c22] p-2.5 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 truncate font-medium text-white">
                  {job.status === "running" && (
                    <Loader2 className="size-3.5 shrink-0 animate-spin text-[#04caf6]" />
                  )}
                  {job.status === "queued" && (
                    <Clock className="size-3.5 shrink-0 text-white/50" />
                  )}
                  {job.status === "succeeded" && (
                    <CheckCircle2 className="size-3.5 shrink-0 text-emerald-400" />
                  )}
                  {(job.status === "failed" || job.status === "canceled") && (
                    <XCircle className="size-3.5 shrink-0 text-red-400" />
                  )}
                  <span className="truncate">{job.nodeTitle}</span>
                </div>
                <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[9px] text-white/70">
                  {job.capability}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-white/55">
                {job.usedRealApi ? (
                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">
                    真实 API · {job.model || job.providerName}
                  </span>
                ) : (
                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-white/60">
                    本地预览模式
                  </span>
                )}
                {job.fromCache && (
                  <span className="flex items-center gap-0.5 rounded bg-cyan-500/20 px-1.5 py-0.5 text-cyan-300">
                    <Zap className="size-2.5" />
                    指纹缓存命中
                  </span>
                )}
                {job.retries > 0 && (
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-300">
                    已重试 {job.retries} 次
                  </span>
                )}
              </div>

              {job.status === "running" && (
                <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full bg-[#09caf5] transition-all"
                    style={{ width: `${Math.max(8, job.progress)}%` }}
                  />
                </div>
              )}

              {job.message && <div className="text-[10px] text-white/65">{job.message}</div>}
              {job.error && (
                <div className="flex items-center justify-between gap-2 rounded bg-red-500/15 px-2 py-1 text-[10px] text-red-300">
                  <span className="truncate">{job.error}</span>
                  <button
                    type="button"
                    onClick={() => onRetryJob(job.nodeId)}
                    className="flex shrink-0 cursor-pointer items-center gap-0.5 rounded bg-red-500/30 px-1.5 py-0.5 text-white hover:bg-red-500/50"
                  >
                    <RotateCcw className="size-2.5" />
                    重试
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </aside>
  );
}
