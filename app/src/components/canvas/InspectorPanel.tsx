"use client";

import React from "react";
import {
  AlertCircle,
  BookmarkPlus,
  LayoutGrid,
  Play,
  RefreshCw,
  Settings,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import {
  AppConfig,
  CanvasNode,
  CanvasNodeData,
  LIGHTING_PRESETS,
  STYLE_TAGS,
} from "@/types/canvas";

interface InspectorPanelProps {
  node: CanvasNode | null;
  upstreamNodes: CanvasNode[];
  appConfig?: AppConfig | null;
  projectStats?: {
    name: string;
    nodeCount: number;
    edgeCount: number;
  };
  onClose: () => void;
  onUpdateNode: (nodeId: string, patch: Partial<CanvasNode>) => void;
  onUpdateData: (nodeId: string, patch: Partial<CanvasNodeData>) => void;
  onRunNode: (nodeId: string) => void;
  onRunDownstream: (nodeId: string) => void;
  onSaveToAsset: (node: CanvasNode) => void;
  onOpenSettings?: () => void;
  onAutoLayout?: () => void;
  onDisconnectUpstream?: (nodeId: string, upstreamId: string) => void;
}

export function InspectorPanel({
  node,
  upstreamNodes,
  appConfig,
  projectStats,
  onClose,
  onUpdateNode,
  onUpdateData,
  onRunNode,
  onRunDownstream,
  onSaveToAsset,
  onOpenSettings,
  onAutoLayout,
  onDisconnectUpstream,
}: InspectorPanelProps) {
  const configuredProviders = (appConfig?.providers || []).filter(
    (p) => p.enabled && (p.hasApiKey || /^https?:\/\/(127\.0\.0\.1|localhost)/i.test(p.baseUrl))
  );

  return (
    <aside
      aria-label="节点参数检查器"
      className="z-20 hidden h-full w-[296px] shrink-0 flex-col border-l border-white/10 bg-[#141417]/95 backdrop-blur-md lg:flex"
    >
      <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-white">
          <SlidersHorizontal className="size-4 text-[#04caf6]" />
          <span className="truncate">{node ? "节点属性检查器" : "画布属性概览"}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer rounded-lg p-1 text-white/50 hover:bg-white/10 hover:text-white"
        >
          <X className="size-4" />
        </button>
      </div>

      {!node ? (
        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-[12px]">
          <div className="rounded-xl border border-dashed border-white/15 bg-white/[0.02] p-4 text-center">
            <SlidersHorizontal className="mx-auto mb-2 size-5 text-[#04caf6]/70" />
            <div className="font-medium text-white/90">当前未选中节点</div>
            <p className="mt-1 text-[11px] leading-relaxed text-white/50">
              点击画布中任意节点，即可在此精细编辑模型渠道、提示词、比例、种子及运行下游链路。
            </p>
          </div>

          {projectStats && (
            <div className="space-y-2 rounded-xl border border-white/10 bg-[#191a20] p-3">
              <div className="text-[11px] font-medium text-white/60">当前画布统计</div>
              <div className="truncate text-[13px] font-semibold text-white">
                {projectStats.name}
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                <div className="rounded-lg bg-white/[0.04] px-2.5 py-1.5">
                  <div className="text-[10px] text-white/45">节点总数</div>
                  <div className="font-semibold text-white">{projectStats.nodeCount}</div>
                </div>
                <div className="rounded-lg bg-white/[0.04] px-2.5 py-1.5">
                  <div className="text-[10px] text-white/45">连线总数</div>
                  <div className="font-semibold text-white">{projectStats.edgeCount}</div>
                </div>
              </div>
            </div>
          )}

          <div className="space-y-2 rounded-xl border border-white/10 bg-[#191a20] p-3">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-white/60">已就绪模型渠道</span>
              <span
                className={
                  configuredProviders.length > 0 ? "text-emerald-400" : "text-amber-400"
                }
              >
                {configuredProviders.length} 个
              </span>
            </div>
            {configuredProviders.length === 0 ? (
              <p className="text-[11px] text-white/45">
                尚未配置外部 API Key，请点击下方按钮前往设置中心配置渠道。
              </p>
            ) : (
              <div className="space-y-1">
                {configuredProviders.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded bg-white/[0.04] px-2 py-1 text-[11px]"
                  >
                    <span className="truncate text-white/85">{p.name}</span>
                    <span className="text-[10px] text-[#04caf6]">{p.protocol}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2 pt-1">
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#09caf5] text-[12px] font-semibold text-[#04202f] hover:bg-[#5ddcff]"
              >
                <Settings className="size-3.5" />
                <span>打开模型与引擎设置</span>
              </button>
            )}
            {onAutoLayout && (
              <button
                type="button"
                onClick={onAutoLayout}
                className="flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.05] text-[12px] text-white hover:bg-white/10"
              >
                <LayoutGrid className="size-3.5 text-[#04caf6]" />
                <span>一键整理画布拓扑</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-[12px]">
          {node.status === "error" && node.data.lastError && (
            <div className="rounded-lg border border-red-500/35 bg-red-500/15 p-2.5 text-[11px] text-red-200">
              <div className="flex items-center gap-1.5 font-medium text-red-300">
                <AlertCircle className="size-3.5 shrink-0" />
                <span>上次运行失败</span>
              </div>
              <p className="mt-1 leading-relaxed">{node.data.lastError}</p>
            </div>
          )}

          {/* Basic Name & Position */}
          <div className="space-y-2">
            <label className="block text-[11px] text-white/55">节点名称</label>
            <input
              type="text"
              value={node.title}
              onChange={(e) => onUpdateNode(node.id, { title: e.target.value })}
              className="h-8 w-full rounded-lg border border-white/10 bg-[#101014] px-2.5 text-[12px] text-white focus:border-[#04caf6] focus:outline-none"
            />
            <div className="grid grid-cols-2 gap-2 text-[11px] text-white/60">
              <div className="rounded-md bg-white/[0.04] px-2 py-1">X: {Math.round(node.x)}</div>
              <div className="rounded-md bg-white/[0.04] px-2 py-1">Y: {Math.round(node.y)}</div>
            </div>
          </div>

          {/* Upstream Lineage */}
          <div className="space-y-1.5">
            <div className="text-[11px] text-white/55">上游依赖节点 ({upstreamNodes.length})</div>
            {upstreamNodes.length === 0 ? (
              <div className="rounded-lg border border-dashed border-white/10 px-2.5 py-2 text-[11px] text-white/35">
                无上游输入（可从其他节点输出口连线接入）
              </div>
            ) : (
              <div className="space-y-1">
                {upstreamNodes.map((up) => (
                  <div
                    key={up.id}
                    className="flex items-center justify-between gap-2 rounded-md bg-white/[0.05] px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="truncate text-white/90">{up.title}</span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      <span className="text-[10px] text-[#04caf6]">{up.kind}</span>
                      {onDisconnectUpstream && (
                        <button
                          type="button"
                          title="断开这条上游连线"
                          aria-label={`断开 ${up.title} 的上游连线`}
                          onClick={() => onDisconnectUpstream(node.id, up.id)}
                          className="cursor-pointer rounded px-1 text-[10px] text-white/40 hover:bg-red-500/20 hover:text-red-300"
                        >
                          断开
                        </button>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Provider Override */}
          {["text", "script", "image", "video", "audio", "relight", "multiAngle"].includes(
            node.kind
          ) &&
            appConfig && (
              <div className="space-y-2 border-t border-white/[0.08] pt-3">
                <label className="block text-[11px] text-white/55">节点模型渠道覆盖</label>
                <select
                  value={node.data.providerId || ""}
                  onChange={(e) =>
                    onUpdateData(node.id, { providerId: e.target.value || undefined })
                  }
                  className="h-8 w-full rounded-lg border border-white/10 bg-[#101014] px-2 text-[12px] text-white focus:outline-none"
                >
                  <option value="">跟随全局默认渠道</option>
                  {appConfig.providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.protocol})
                    </option>
                  ))}
                </select>
              </div>
            )}

          {/* Image / Video / Relight / MultiAngle Parameters */}
          {(node.kind === "image" ||
            node.kind === "video" ||
            node.kind === "relight" ||
            node.kind === "multiAngle") && (
            <div className="space-y-3 border-t border-white/[0.08] pt-3">
              <div>
                <label className="mb-1 block text-[11px] text-white/55">生成模型</label>
                {(() => {
                  const slotModels = (appConfig?.providers || [])
                    .filter((p) => p.enabled)
                    .flatMap((p) =>
                      (node.kind === "video" ? p.videoModels : p.imageModels).map((m) => ({
                        value: m,
                        label: `${m} (${p.name})`,
                      }))
                    );
                  const curVal = slotModels.some((m) => m.value === node.data.model)
                    ? node.data.model || ""
                    : "";
                  const defModel =
                    node.kind === "video"
                      ? appConfig?.defaults.videoModel
                      : appConfig?.defaults.imageModel;
                  return (
                    <select
                      value={curVal}
                      onChange={(e) =>
                        onUpdateData(node.id, { model: e.target.value || undefined })
                      }
                      className="h-8 w-full rounded-lg border border-white/10 bg-[#101014] px-2 text-[12px] text-white focus:outline-none"
                    >
                      <option value="">
                        {defModel ? `跟随全局默认 (${defModel})` : "跟随全局默认模型"}
                      </option>
                      {slotModels.map((m) => (
                        <option key={m.label} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  );
                })()}
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-white/55">节点提示词</label>
                <textarea
                  rows={3}
                  value={node.data.prompt || ""}
                  onChange={(e) => onUpdateData(node.id, { prompt: e.target.value })}
                  className="w-full resize-none rounded-lg border border-white/10 bg-[#101014] p-2 text-[12px] text-white focus:border-[#04caf6] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] text-white/55">画面比例</label>
                  <select
                    value={node.data.aspectRatio || "16:9"}
                    onChange={(e) =>
                      onUpdateData(node.id, {
                        aspectRatio: e.target.value as CanvasNodeData["aspectRatio"],
                      })
                    }
                    className="h-8 w-full rounded-lg border border-white/10 bg-[#101014] px-2 text-[12px] text-white"
                  >
                    <option value="16:9">16:9 横屏</option>
                    <option value="9:16">9:16 竖屏</option>
                    <option value="2.35:1">2.35:1 宽银幕</option>
                    <option value="1:1">1:1 方形</option>
                    <option value="3:4">3:4 海报</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-white/55">分辨率</label>
                  <select
                    value={node.data.resolution || (node.kind === "video" ? "1080p" : "2K")}
                    onChange={(e) =>
                      onUpdateData(node.id, {
                        resolution: e.target.value as CanvasNodeData["resolution"],
                      })
                    }
                    className="h-8 w-full rounded-lg border border-white/10 bg-[#101014] px-2 text-[12px] text-white"
                  >
                    <option value="480p">480p（先出低清草稿）</option>
                    <option value="720p">720p</option>
                    <option value="1080p">1080p</option>
                    <option value="2K">2K</option>
                    <option value="4K">4K</option>
                  </select>
                </div>
              </div>

              {node.kind === "image" && (
                <div>
                  <label className="mb-1 block text-[11px] text-white/55">单次出图数量</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([1, 2, 4] as const).map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => onUpdateData(node.id, { batchCount: cnt })}
                        className={`h-7 cursor-pointer rounded-md text-[11px] ${
                          (node.data.batchCount || 1) === cnt
                            ? "bg-[#09caf5]/25 text-[#09caf5] ring-1 ring-[#09caf5]/50"
                            : "bg-white/[0.06] text-white/70 hover:text-white"
                        }`}
                      >
                        {cnt} 张
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-[11px] text-white/55">专业主光预设</label>
                <select
                  value={node.data.lightingPreset || LIGHTING_PRESETS[0]}
                  onChange={(e) => onUpdateData(node.id, { lightingPreset: e.target.value })}
                  className="h-8 w-full rounded-lg border border-white/10 bg-[#101014] px-2 text-[12px] text-white"
                >
                  {LIGHTING_PRESETS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-white/55">视觉风格</label>
                <select
                  value={node.data.styleTag || STYLE_TAGS[0]}
                  onChange={(e) => onUpdateData(node.id, { styleTag: e.target.value })}
                  className="h-8 w-full rounded-lg border border-white/10 bg-[#101014] px-2 text-[12px] text-white"
                >
                  {STYLE_TAGS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="text-white/55">随机种子 Seed</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateData(node.id, {
                        seed: Math.floor(Math.random() * 900000) + 100000,
                      })
                    }
                    className="cursor-pointer text-[#04caf6] hover:underline"
                  >
                    随机重置
                  </button>
                </div>
                <input
                  type="number"
                  value={node.data.seed || 102400}
                  onChange={(e) =>
                    onUpdateData(node.id, { seed: parseInt(e.target.value, 10) || 102400 })
                  }
                  className="h-8 w-full rounded-lg border border-white/10 bg-[#101014] px-2.5 font-mono text-[12px] text-white"
                />
              </div>
            </div>
          )}

          {/* Execution & Asset Actions */}
          <div className="space-y-2 border-t border-white/[0.08] pt-3">
            <button
              type="button"
              onClick={() => onRunNode(node.id)}
              className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#09caf5] text-[12px] font-semibold text-[#04202f] hover:bg-[#5ddcff]"
            >
              {node.status === "running" ? (
                <RefreshCw className="size-3.5 animate-spin" />
              ) : (
                <Play className="size-3.5 fill-current" />
              )}
              <span>运行当前节点</span>
            </button>

            <button
              type="button"
              onClick={() => onRunDownstream(node.id)}
              className="flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] text-[12px] text-white hover:bg-white/10"
            >
              <Sparkles className="size-3.5 text-[#04caf6]" />
              <span>局部返工：运行下游整条链路</span>
            </button>

            <button
              type="button"
              onClick={() => onSaveToAsset(node)}
              className="flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-transparent text-[12px] text-white/80 hover:bg-white/[0.06] hover:text-white"
            >
              <BookmarkPlus className="size-3.5 text-[#04caf6]" />
              <span>沉淀至左侧资产库</span>
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
