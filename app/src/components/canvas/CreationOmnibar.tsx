"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Clapperboard,
  Film,
  Frame,
  Languages,
  Loader2,
  Maximize2,
  Minimize2,
  Palette,
  PenLine,
  SlidersHorizontal,
  Sparkles,
  Upload,
  UserCheck,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import { AppConfig, CanvasNode, SavedAsset } from "@/types/canvas";
import { apiClient } from "@/lib/apiClient";
import { buildH3Template, CAMERA_COMBO_FORMULAS } from "@/lib/promptCompiler";

export interface OmnibarRefItem {
  id: string;
  url: string;
  label: string;
  sourceNodeId?: string;
}

export interface OmnibarGeneratePayload {
  mode: "omni-video" | "omni-image" | "text-node";
  targetNodeId: string;
  prompt: string;
  model: string;
  aspectRatio: "16:9" | "9:16" | "1:1" | "2.35:1" | "3:4";
  resolution: "480p" | "720p" | "1080p" | "2K" | "4K";
  duration: 5 | 10 | 15;
  batchCount: 1 | 2 | 4;
  withAudio: boolean;
  references: OmnibarRefItem[];
}

interface CreationOmnibarProps {
  selectedNode: CanvasNode | null;
  dismissed?: boolean;
  onDismiss: () => void;
  anchorStyle?: { left: number; top: number };
  allNodes: CanvasNode[];
  savedAssets: SavedAsset[];
  appConfig: AppConfig | null;
  onGenerate: (payload: OmnibarGeneratePayload) => void;
  onUpdateNodeData: (nodeId: string, patch: Partial<CanvasNode["data"]>) => void;
  onNotify: (msg: string) => void;
}

const CINEMA_CAMERAS = [
  { id: "ARRI Alexa 35", tag: "电影肤色" },
  { id: "Sony Venice 2", tag: "暗光宽容" },
  { id: "RED V-Raptor 8K", tag: "锐利高帧" },
  { id: "IMAX 65mm Film", tag: "胶片史诗" },
  { id: "Panavision DXL2", tag: "大画幅" },
] as const;

const CINEMA_LENSES = [
  { id: "Cooke S4/i", tag: "温润人像" },
  { id: "Zeiss Master Prime", tag: "纯净锐利" },
  { id: "Canon K-35 Vintage", tag: "复古柔焦" },
  { id: "ARRI Signature Prime", tag: "奶油虚化" },
  { id: "Atlas Orion Anamorphic", tag: "变形拉丝光斑" },
] as const;

const CINEMA_FOCALS = ["18mm", "24mm", "35mm", "50mm", "85mm", "135mm"] as const;
const CINEMA_APERTURES = ["f/1.4", "f/2.0", "f/2.8", "f/4.0", "f/5.6", "f/11"] as const;

type OmnibarPopover =
  | null
  | "风格"
  | "配色"
  | "构图"
  | "节奏"
  | "相机"
  | "assets"
  | "promptPresets"
  | "spec";

const DIRECTOR_PRESETS: Record<
  "风格" | "配色" | "构图" | "节奏" | "相机",
  Array<{ label: string; snippet: string }>
> = {
  风格: [
    { label: "真人实拍电影", snippet: "质感定位：真人实拍质感，实景搭景+物理光影真实，胶片颗粒，杜绝塑料CG感。" },
    { label: "赛博霓虹", snippet: "视觉风格：赛博朋克雨夜霓虹，潮湿街道反射霓虹光斑，高对比电影质感。" },
    { label: "东方水墨", snippet: "视觉风格：东方写意水墨国风，留白意境，宣纸肌理与流动墨韵。" },
    { label: "胶片复古", snippet: "视觉风格：35mm 柯达胶片复古质感，轻微暗角与暖调怀旧颗粒。" },
  ],
  配色: [
    { label: "电影青橙", snippet: "配色方案：经典好莱坞电影青橙冷暖双色对比。" },
    { label: "冷月青灰", snippet: "配色方案：低饱和冷月青灰与银白高光，肃杀深沉氛围。" },
    { label: "暖金黄昏", snippet: "配色方案：黄金时刻暖橘逆光与琥珀阴影。" },
    { label: "黑白胶片", snippet: "配色方案：高反差黑白银盐胶片影调。" },
  ],
  构图: [
    { label: "宽银幕三分法", snippet: "构图：2.35:1 变形宽银幕三分法构图，前景虚化纵深强。" },
    { label: "低角度仰拍", snippet: "构图：低机位仰拍凸显人物压迫感与史诗张力。" },
    { label: "过肩正反打", snippet: "构图：电影过肩镜头，浅景深聚焦角色眼神交锋。" },
    { label: "中心对称", snippet: "构图：韦斯安德森式严格中心对称几何构图。" },
  ],
  节奏: [
    { label: "慢推聚焦", snippet: "镜头节奏：缓慢稳定推镜（Dolly In），逐步贴近人物微表情。" },
    { label: "环绕高光", snippet: "镜头节奏：180度平滑环绕运镜，营造主角登场高光感。" },
    { label: "高速跟拍", snippet: "镜头节奏：紧凑手持低机位侧向跟拍，动态模糊强化速度感。" },
    { label: "一镜到底", snippet: "镜头节奏：长镜头无缝穿越空间，动作连贯流畅。" },
  ],
  相机: [
    { label: "35mm 电影定焦", snippet: "摄影机：ARRI Alexa 35mm 变形电影定焦镜头，T2.0 浅景深。" },
    { label: "85mm 人像特写", snippet: "摄影机：85mm 长焦镜头，奶油般背景虚化，清晰捕捉瞳孔反光。" },
    { label: "24mm 宏大广角", snippet: "摄影机：24mm 广角电影镜头，强烈空间透视张力。" },
    { label: "手持纪实", snippet: "摄影机：自然轻微手持呼吸感，真实纪录片临场氛围。" },
  ],
};

export function CreationOmnibar({
  selectedNode,
  dismissed = false,
  onDismiss,
  anchorStyle,
  allNodes,
  savedAssets,
  appConfig,
  onGenerate,
  onUpdateNodeData,
  onNotify,
}: CreationOmnibarProps) {
  const supported =
    selectedNode &&
    (selectedNode.kind === "text" ||
      selectedNode.kind === "image" ||
      selectedNode.kind === "video" ||
      selectedNode.kind === "relight" ||
      selectedNode.kind === "multiAngle");

  const isTextMode = selectedNode?.kind === "text";
  const isVideoMode = selectedNode?.kind === "video";
  const isImageMode = Boolean(supported && !isTextMode && !isVideoMode);

  const [references, setReferences] = useState<OmnibarRefItem[]>([]);
  const [activePopover, setActivePopover] = useState<OmnibarPopover>(null);
  const [expanded, setExpanded] = useState(false);

  // 专业电影摄影机 / 镜头 / 焦距 / 光圈选择器状态（方案 A3）
  const [camBody, setCamBody] = useState<string>(CINEMA_CAMERAS[0].id);
  const [camLens, setCamLens] = useState<string>(CINEMA_LENSES[0].id);
  const [camFocal, setCamFocal] = useState<string>("35mm");
  const [camAperture, setCamAperture] = useState<string>("f/2.0");

  const [withAudio, setWithAudio] = useState(true);
  const [busyTool, setBusyTool] = useState<"polish" | "translate" | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // 切换选中节点或关闭时自动重置弹出气泡和参考轨
  useEffect(() => {
    setActivePopover(null);
    setReferences([]);
    setExpanded(false);
  }, [selectedNode?.id]);

  const hasCanvasImages = useMemo(
    () =>
      allNodes.some(
        (n) =>
          n.id !== selectedNode?.id &&
          (Boolean(n.data.generatedImages?.[n.data.activeImageIndex || 0]) ||
            Boolean(n.data.uploadedUrl) ||
            Boolean(n.data.snapshotUrl) ||
            Boolean(n.data.lastFrameUrl))
      ),
    [allNodes, selectedNode?.id]
  );

  const togglePopover = (next: Exclude<OmnibarPopover, null>) => {
    setActivePopover((cur) => (cur === next ? null : next));
  };

  // 与当前选中节点的 prompt / 规格参数双向实时同步
  const effectivePrompt = selectedNode?.data.prompt || "";
  const setEffectivePrompt = (val: string) => {
    if (selectedNode) {
      onUpdateNodeData(selectedNode.id, { prompt: val });
    }
  };

  const selectedModel = selectedNode?.data.model || "";
  const aspectRatio = selectedNode?.data.aspectRatio || "16:9";
  const resolution = selectedNode?.data.resolution || (isVideoMode ? "1080p" : "2K");
  const duration = selectedNode?.data.duration || 5;
  const batchCount = selectedNode?.data.batchCount || 1;
  const videoMode = selectedNode?.data.videoMode || "文生视频";

  const modelOptions = useMemo(() => {
    const enabled = (appConfig?.providers || []).filter((p) => p.enabled);
    if (isTextMode) {
      return enabled.flatMap((p) => p.chatModels.map((m) => ({ value: m, label: `${m} (${p.name})` })));
    }
    if (isVideoMode) {
      return enabled.flatMap((p) => p.videoModels.map((m) => ({ value: m, label: `${m} (${p.name})` })));
    }
    return enabled.flatMap((p) => p.imageModels.map((m) => ({ value: m, label: `${m} (${p.name})` })));
  }, [appConfig, isTextMode, isVideoMode]);

  const defaultModelName = isTextMode
    ? appConfig?.defaults.chatModel || modelOptions[0]?.value || "默认对话模型"
    : isVideoMode
    ? appConfig?.defaults.videoModel || modelOptions[0]?.value || "默认视频模型"
    : appConfig?.defaults.imageModel || modelOptions[0]?.value || "默认生图模型";

  const effectiveModelValue = modelOptions.some((m) => m.value === selectedModel)
    ? selectedModel
    : "";

  const appendSnippet = (snippet: string) => {
    const base = effectivePrompt.trim();
    setEffectivePrompt(base ? `${base}\n${snippet}` : snippet);
  };

  const handleUploadRef = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    for (const file of files.slice(0, 6)) {
      try {
        const saved = await apiClient.uploadMediaFile(file);
        setReferences((prev) => [
          ...prev.slice(0, 7),
          { id: `ref-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, url: saved.url, label: file.name },
        ]);
      } catch (err) {
        onNotify(`上传参考图失败：${err instanceof Error ? err.message : "未知错误"}`);
      }
    }
  };

  const handlePullCanvasRefs = () => {
    const candidates: OmnibarRefItem[] = [];
    for (const n of allNodes) {
      if (n.id === selectedNode?.id) continue;
      const url =
        n.data.generatedImages?.[n.data.activeImageIndex || 0] ||
        n.data.uploadedUrl ||
        n.data.snapshotUrl ||
        n.data.lastFrameUrl;
      if (url && !references.some((r) => r.url === url)) {
        candidates.push({ id: `cref-${n.id}`, url, label: n.title, sourceNodeId: n.id });
      }
    }
    if (candidates.length === 0) {
      onNotify("当前画布中暂无新的图片节点可供引用");
      return;
    }
    setReferences((prev) => [...prev, ...candidates].slice(0, 8));
    onNotify(`已从画布拉入 ${Math.min(candidates.length, 8 - references.length)} 张参考图`);
  };

  const handlePolish = async () => {
    if (!effectivePrompt.trim()) return;
    setBusyTool("polish");
    try {
      const res = await apiClient.polishPrompt(effectivePrompt);
      setEffectivePrompt(res.text);
      onNotify(`已通过 ${res.model} 润色提示词`);
    } catch (err) {
      onNotify(`润色失败：${err instanceof Error ? err.message : "请先配置对话模型"}`);
    } finally {
      setBusyTool(null);
    }
  };

  const handleTranslate = async () => {
    if (!effectivePrompt.trim()) return;
    setBusyTool("translate");
    try {
      const res = await apiClient.translatePrompt(effectivePrompt);
      setEffectivePrompt(res.text);
      onNotify("已完成中英互译");
    } catch (err) {
      onNotify(`翻译失败：${err instanceof Error ? err.message : "请先配置对话模型"}`);
    } finally {
      setBusyTool(null);
    }
  };

  const handleSubmit = () => {
    if (!selectedNode) return;
    if (!effectivePrompt.trim() && references.length === 0) {
      onNotify("请输入提示词或添加至少一张参考图");
      return;
    }
    onGenerate({
      mode: isTextMode ? "text-node" : isVideoMode ? "omni-video" : "omni-image",
      targetNodeId: selectedNode.id,
      prompt: effectivePrompt.trim(),
      model: effectiveModelValue,
      aspectRatio,
      resolution,
      duration,
      batchCount,
      withAudio,
      references,
    });
  };

  // 原版 LibTV 逻辑：未选中支持的节点时不常驻在画布底部，点击具体节点才在节点下方弹出
  if (!supported || !selectedNode || dismissed) {
    return null;
  }

  const presetTabs = isVideoMode
    ? ([
        { key: "风格", icon: Sparkles, color: "text-amber-300" },
        { key: "配色", icon: Palette, color: "text-pink-400" },
        { key: "构图", icon: Frame, color: "text-violet-400" },
        { key: "节奏", icon: Film, color: "text-emerald-400" },
        { key: "相机", icon: Camera, color: "text-[#09caf5]" },
      ] as const)
    : ([
        { key: "风格", icon: Sparkles, color: "text-amber-300" },
        { key: "配色", icon: Palette, color: "text-pink-400" },
        { key: "构图", icon: Frame, color: "text-violet-400" },
      ] as const);

  return (
    <div
      data-creation-omnibar="true"
      onPointerDown={(e) => e.stopPropagation()}
      style={anchorStyle ? { left: anchorStyle.left, top: anchorStyle.top } : undefined}
      className={`animate-float-in pointer-events-auto absolute z-30 -translate-x-1/2 transition-all ${
        !anchorStyle ? "bottom-16 left-1/2" : ""
      } ${
        expanded
          ? "w-[min(740px,calc(100%-32px))]"
          : isTextMode
          ? "w-[min(500px,calc(100%-32px))]"
          : isVideoMode
          ? "w-[min(640px,calc(100%-32px))]"
          : "w-[min(580px,calc(100%-32px))]"
      }`}
    >
      <div className="overflow-visible rounded-2xl border border-white/15 bg-[#16171d]/96 shadow-[0_20px_54px_rgba(0,0,0,0.78),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-xl">
        {/* 顶部视觉导演预设胶囊（图片节点：风格/配色/构图；视频节点：风格/配色/构图/节奏/相机；文本节点不显示） */}
        {!isTextMode && (
          <div className="relative border-b border-white/[0.08] px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {presetTabs.map((item) => {
                  const Icon = item.icon;
                  const active = activePopover === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => togglePopover(item.key)}
                      className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                        active
                          ? "border-[#09caf5] bg-[#09caf5]/15 text-white"
                          : "border-white/10 bg-[#22242c] text-white/80 hover:border-white/25 hover:text-white"
                      }`}
                    >
                      <Icon className={`size-3.5 ${item.color}`} />
                      <span>{item.key}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex min-w-0 items-center gap-1.5">
                <span className="hidden max-w-[140px] truncate rounded-md bg-white/[0.05] px-2 py-0.5 text-[10px] text-white/55 sm:inline">
                  {selectedNode.title}
                </span>
                <button
                  type="button"
                  aria-label="关闭节点指令框"
                  onClick={onDismiss}
                  title="暂时隐藏此节点指令框（可在悬浮条重新展开）"
                  className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-lg text-white/45 hover:bg-white/10 hover:text-white"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            </div>

            {/* 展开的导演预设选择芯片（风格/配色/构图/节奏） */}
            {activePopover &&
              activePopover !== "相机" &&
              activePopover in DIRECTOR_PRESETS && (
                <div className="mt-2 flex flex-wrap gap-1.5 rounded-xl border border-white/10 bg-[#121318] p-2">
                  {DIRECTOR_PRESETS[activePopover as keyof typeof DIRECTOR_PRESETS].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        appendSnippet(p.snippet);
                        setActivePopover(null);
                      }}
                      className="cursor-pointer rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-white/85 hover:border-[#09caf5]/60 hover:bg-[#09caf5]/15 hover:text-white"
                    >
                      + {p.label}
                    </button>
                  ))}
                </div>
              )}

            {/* 专业电影机 / 电影镜头 / 焦距 / 光圈选择器（方案 A3） */}
            {activePopover === "相机" && (
              <div className="mt-2 space-y-2.5 rounded-xl border border-[#09caf5]/30 bg-[#121318] p-3 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#09caf5]">电影机与光学镜头配置</span>
                  <button
                    type="button"
                    aria-label="关闭相机选择器"
                    onClick={() => setActivePopover(null)}
                    className="cursor-pointer text-white/50 hover:text-white"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>

                <div>
                  <div className="mb-1 text-[10px] text-white/45">电影机机身</div>
                  <div className="flex flex-wrap gap-1.5">
                    {CINEMA_CAMERAS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setCamBody(c.id)}
                        className={`cursor-pointer rounded-lg border px-2 py-1 text-[11px] transition-colors ${
                          camBody === c.id
                            ? "border-[#09caf5] bg-[#09caf5]/20 font-medium text-white"
                            : "border-white/10 bg-white/[0.03] text-white/75 hover:border-white/25"
                        }`}
                      >
                        {c.id} <span className="text-[9px] opacity-65">· {c.tag}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1 text-[10px] text-white/45">电影镜头</div>
                  <div className="flex flex-wrap gap-1.5">
                    {CINEMA_LENSES.map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => setCamLens(l.id)}
                        className={`cursor-pointer rounded-lg border px-2 py-1 text-[11px] transition-colors ${
                          camLens === l.id
                            ? "border-[#09caf5] bg-[#09caf5]/20 font-medium text-white"
                            : "border-white/10 bg-white/[0.03] text-white/75 hover:border-white/25"
                        }`}
                      >
                        {l.id} <span className="text-[9px] opacity-65">· {l.tag}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="mb-1 text-[10px] text-white/45">焦距</div>
                    <div className="flex flex-wrap gap-1">
                      {CINEMA_FOCALS.map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setCamFocal(f)}
                          className={`cursor-pointer rounded px-2 py-0.5 font-mono text-[10px] ${
                            camFocal === f
                              ? "bg-[#09caf5] font-semibold text-black"
                              : "bg-white/[0.06] text-white/75 hover:bg-white/15"
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="mb-1 text-[10px] text-white/45">光圈景深</div>
                    <div className="flex flex-wrap gap-1">
                      {CINEMA_APERTURES.map((a) => (
                        <button
                          key={a}
                          type="button"
                          onClick={() => setCamAperture(a)}
                          className={`cursor-pointer rounded px-2 py-0.5 font-mono text-[10px] ${
                            camAperture === a
                              ? "bg-[#09caf5] font-semibold text-black"
                              : "bg-white/[0.06] text-white/75 hover:bg-white/15"
                          }`}
                        >
                          {a}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-lg bg-black/40 px-2.5 py-1.5">
                  <span className="truncate text-[10px] text-white/70">
                    Shot on {camBody}, {camLens} {camFocal} lens, {camAperture}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      appendSnippet(
                        `摄影机与光学：Shot on ${camBody}, ${camLens} ${camFocal} 电影镜头，光圈 ${camAperture}，真实物理光学景深与胶片动态范围。`
                      );
                      setActivePopover(null);
                      onNotify(`已注入 ${camBody} · ${camLens} ${camFocal} ${camAperture}`);
                    }}
                    className="shrink-0 cursor-pointer rounded-md bg-[#09caf5] px-2.5 py-1 text-[11px] font-semibold text-[#04202f] hover:bg-[#5ddcff]"
                  >
                    插入参数
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 素材与参考工具条 */}
        <div className="relative flex items-center justify-between gap-2 px-3 pt-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            {!isTextMode && (
              <>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg bg-white/[0.06] px-2.5 text-white/85 hover:bg-white/15"
                >
                  <Upload className="size-3" />
                  <span>上传</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleUploadRef}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={handlePullCanvasRefs}
                  className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2.5 transition-colors ${
                    hasCanvasImages
                      ? "bg-white/[0.06] text-white/85 hover:bg-white/15"
                      : "bg-white/[0.03] text-white/40 hover:bg-white/[0.07]"
                  }`}
                >
                  <Clapperboard className={`size-3 ${hasCanvasImages ? "text-[#09caf5]" : "text-white/35"}`} />
                  <span>画布参考</span>
                </button>
                {isVideoMode && (
                  <button
                    type="button"
                    onClick={() => togglePopover("assets")}
                    className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2.5 transition-colors ${
                      activePopover === "assets"
                        ? "bg-[#09caf5]/20 text-white ring-1 ring-[#09caf5]/60"
                        : "bg-white/[0.06] text-white/85 hover:bg-white/15"
                    }`}
                  >
                    <UserCheck className="size-3 text-teal-300" />
                    <span>角色库</span>
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={() => togglePopover("promptPresets")}
              className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2.5 transition-colors ${
                activePopover === "promptPresets"
                  ? "bg-violet-500/25 text-white ring-1 ring-violet-400/60"
                  : "bg-white/[0.06] text-white/85 hover:bg-white/15"
              }`}
            >
              <Sparkles className="size-3 text-violet-300" />
              <span>预设提示词</span>
            </button>

            {references.length > 0 && !isTextMode && (
              <button
                type="button"
                onClick={() => setReferences([])}
                className="cursor-pointer rounded-lg px-2 py-1 text-[10px] text-white/45 hover:bg-white/10 hover:text-red-300"
              >
                清空参考({references.length})
              </button>
            )}
          </div>

          <div className="flex items-center gap-1">
            {isTextMode && (
              <span className="rounded bg-violet-500/20 px-2 py-0.5 text-[10px] text-violet-200">
                文本节点联动中
              </span>
            )}
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              title={expanded ? "还原大小" : "放大编辑"}
              className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-white/55 hover:bg-white/10 hover:text-white"
            >
              {expanded ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
            </button>
            {isTextMode && (
              <button
                type="button"
                aria-label="关闭节点指令框"
                onClick={onDismiss}
                className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-white/55 hover:bg-white/10 hover:text-white"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          {/* 角色库弹窗 */}
          {activePopover === "assets" && (
            <div className="absolute bottom-full left-3 z-40 mb-2 w-[320px] rounded-xl border border-white/15 bg-[#15161c] p-2.5 shadow-2xl">
              <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-white">
                <span>从角色/资产库选择参考图</span>
                <button type="button" aria-label="关闭角色库弹窗" onClick={() => setActivePopover(null)} className="cursor-pointer text-white/50 hover:text-white">
                  <X className="size-3.5" />
                </button>
              </div>
              {savedAssets.length === 0 ? (
                <div className="py-4 text-center text-[11px] text-white/45">暂无已保存角色资产</div>
              ) : (
                <div className="grid max-h-[180px] grid-cols-3 gap-1.5 overflow-y-auto">
                  {savedAssets.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => {
                        setReferences((prev) => [
                          ...prev.slice(0, 7),
                          { id: `asset-${a.id}-${Date.now()}`, url: a.thumbnailUrl, label: a.name },
                        ]);
                        setActivePopover(null);
                      }}
                      className="group relative overflow-hidden rounded-lg border border-white/10 hover:border-[#09caf5]"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={a.thumbnailUrl} alt={a.name} className="aspect-square w-full object-cover" />
                      <div className="truncate bg-black/70 px-1 py-0.5 text-[9px] text-white/85">{a.name}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 预设提示词弹窗 */}
          {activePopover === "promptPresets" && (
            <div className="absolute bottom-full left-3 z-40 mb-2 w-[360px] space-y-1.5 rounded-xl border border-white/15 bg-[#15161c] p-2.5 shadow-2xl">
              <div className="flex items-center justify-between text-[11px] font-medium text-white">
                <span>预设提示词与 H3 分镜模板</span>
                <button type="button" aria-label="关闭预设提示词弹窗" onClick={() => setActivePopover(null)} className="cursor-pointer text-white/50 hover:text-white">
                  <X className="size-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(["T2VA", "FL2VA", "Ref2VA", "Music3"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setEffectivePrompt(buildH3Template(m, effectivePrompt, references.map((r) => r.label)));
                      setActivePopover(null);
                    }}
                    className="cursor-pointer rounded-lg border border-violet-400/25 bg-violet-500/10 px-2.5 py-1.5 text-left text-[11px] text-violet-200 hover:bg-violet-500/25"
                  >
                    H3 · {m} 模板
                  </button>
                ))}
              </div>
              <div className="space-y-1 pt-1">
                {CAMERA_COMBO_FORMULAS.slice(0, 3).map((f) => (
                  <button
                    key={f.name}
                    type="button"
                    onClick={() => {
                      appendSnippet(f.text);
                      setActivePopover(null);
                    }}
                    className="block w-full cursor-pointer truncate rounded-lg bg-white/[0.04] px-2.5 py-1.5 text-left text-[11px] text-white/80 hover:bg-white/10"
                  >
                    {f.name}：{f.text}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 带序号多参考缩略图轨 ① ② ③ ④... */}
        {!isTextMode && references.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto px-3 pt-2">
            {references.map((ref, idx) => (
              <div
                key={ref.id}
                className="group relative size-14 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-black/50"
              >
                <button
                  type="button"
                  title={`点击插入 [图${idx + 1}] 到提示词`}
                  onClick={() => appendSnippet(`[图${idx + 1}]`)}
                  className="h-full w-full cursor-pointer"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={ref.url} alt={ref.label} className="h-full w-full object-cover" />
                </button>
                <span className="pointer-events-none absolute left-1 top-1 flex size-4 items-center justify-center rounded-full bg-black/80 text-[9px] font-bold text-white">
                  {idx + 1}
                </span>
                <button
                  type="button"
                  onClick={() => setReferences((prev) => prev.filter((r) => r.id !== ref.id))}
                  className="absolute right-0.5 top-0.5 flex size-4 cursor-pointer items-center justify-center rounded-full bg-black/80 text-white/80 opacity-0 hover:bg-red-500 group-hover:opacity-100"
                >
                  <X className="size-2.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* 提示词大号编辑区 + 实时字数 */}
        <div className="relative px-3 pt-2 pb-1">
          <textarea
            rows={expanded ? 5 : 2}
            value={effectivePrompt}
            onChange={(e) => setEffectivePrompt(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder={
              isTextMode
                ? "写下你想讲的故事、场景或角色设定（Cmd/Ctrl+Enter 快捷扩写）..."
                : "输入画面描述、质感定位、运镜与光影；点击上方参考图可插入 [图1]（Cmd/Ctrl+Enter 生成）..."
            }
            className="w-full resize-none bg-transparent text-[13px] leading-relaxed text-white placeholder:text-white/35 focus:outline-none"
          />
          <div className="flex items-center justify-between text-[10px] text-white/35">
            <span>⌘/Ctrl + Enter 快捷触发</span>
            <span>总字数 {effectivePrompt.length}</span>
          </div>
        </div>

        {/* 底栏：模型 + 模式 + 合并参数胶囊 + 声音 + 润色/翻译 + 一键生成（严格单行不折行） */}
        <div className="relative flex flex-nowrap items-center justify-between gap-2 border-t border-white/[0.08] px-3 py-2 text-[11px]">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            {/* 真实模型选择（直接同步当前节点 model） */}
            <select
              aria-label="选择生成模型"
              value={effectiveModelValue}
              onChange={(e) => onUpdateNodeData(selectedNode.id, { model: e.target.value || undefined })}
              className="h-7 min-w-0 max-w-[148px] truncate rounded-lg border border-white/10 bg-[#22242c] px-2 text-[11px] font-medium text-white focus:border-[#09caf5] focus:outline-none"
            >
              <option value="">{defaultModelName}</option>
              {modelOptions.map((m) => (
                <option key={m.label} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>

            {!isTextMode && (
              <>
                {isVideoMode && (
                  <select
                    aria-label="选择视频生成模式"
                    value={videoMode}
                    onChange={(e) =>
                      onUpdateNodeData(selectedNode.id, {
                        videoMode: e.target.value as CanvasNode["data"]["videoMode"],
                      })
                    }
                    className="h-7 shrink-0 rounded-lg border border-white/10 bg-[#22242c] px-1.5 text-[11px] text-[#09caf5] focus:outline-none"
                  >
                    <option value="文生视频">文生视频</option>
                    <option value="图生视频">图生视频</option>
                    <option value="首尾帧控制">首尾帧控制</option>
                    <option value="主体一致性">主体一致性</option>
                    <option value="运镜控制">运镜控制</option>
                  </select>
                )}

                {/* 合并参数胶囊 */}
                <button
                  type="button"
                  onClick={() => togglePopover("spec")}
                  className={`inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-lg border px-2 font-mono text-[11px] transition-colors ${
                    activePopover === "spec"
                      ? "border-[#09caf5] bg-[#09caf5]/15 text-white"
                      : "border-white/10 bg-[#22242c] text-white/85 hover:border-white/25"
                  }`}
                >
                  <span>
                    {aspectRatio} · {resolution} · {isVideoMode ? `${duration}s` : `${batchCount}张`}
                  </span>
                </button>

                {isVideoMode && (
                  <button
                    type="button"
                    aria-label={withAudio ? "已开启视频原生音频" : "静音生成"}
                    onClick={() => setWithAudio((v) => !v)}
                    title={withAudio ? "已开启视频原生音频" : "静音生成"}
                    className={`flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border ${
                      withAudio
                        ? "border-[#09caf5]/40 bg-[#09caf5]/15 text-[#09caf5]"
                        : "border-white/10 bg-[#22242c] text-white/45"
                    }`}
                  >
                    {withAudio ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
                  </button>
                )}
              </>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              disabled={busyTool !== null}
              onClick={handlePolish}
              aria-label="AI 提示词润色"
              title="AI 提示词润色"
              className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white disabled:opacity-40"
            >
              {busyTool === "polish" ? (
                <Loader2 className="size-3.5 animate-spin text-[#09caf5]" />
              ) : (
                <PenLine className="size-3.5" />
              )}
            </button>
            <button
              type="button"
              disabled={busyTool !== null}
              onClick={handleTranslate}
              aria-label="中英提示词互译"
              title="中英提示词互译"
              className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white disabled:opacity-40"
            >
              {busyTool === "translate" ? (
                <Loader2 className="size-3.5 animate-spin text-[#09caf5]" />
              ) : (
                <Languages className="size-3.5" />
              )}
            </button>
            {!isTextMode && (
              <button
                type="button"
                onClick={() => togglePopover("spec")}
                aria-label="参数设置"
                title="参数设置"
                className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white"
              >
                <SlidersHorizontal className="size-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={handleSubmit}
              className="ml-0.5 inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-xl bg-gradient-to-r from-[#f8fafc] to-[#d9f7ff] px-3.5 text-[12px] font-bold text-[#04202f] shadow-[0_2px_12px_rgba(9,202,245,0.28)] transition-all hover:brightness-105"
            >
              <Zap className="size-3.5 fill-current" />
              <span>{isTextMode ? "AI 扩写" : "生成"}</span>
            </button>
          </div>

          {/* 规格参数弹出框 */}
          {activePopover === "spec" && !isTextMode && (
            <div className="absolute bottom-full right-3 z-40 mb-2 w-[260px] space-y-2.5 rounded-xl border border-white/15 bg-[#15161c] p-3 text-[11px] shadow-2xl">
              <div className="flex items-center justify-between font-medium text-white">
                <span>输出规格参数</span>
                <button type="button" aria-label="关闭规格参数弹窗" onClick={() => setActivePopover(null)} className="cursor-pointer text-white/50 hover:text-white">
                  <X className="size-3.5" />
                </button>
              </div>
              <div className="space-y-1">
                <div className="text-[10px] text-white/50">画幅比例</div>
                <div className="grid grid-cols-5 gap-1">
                  {(["16:9", "9:16", "2.35:1", "1:1", "3:4"] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => onUpdateNodeData(selectedNode.id, { aspectRatio: r })}
                      className={`cursor-pointer rounded py-1 text-[10px] ${
                        aspectRatio === r ? "bg-[#09caf5] font-semibold text-black" : "bg-white/5 text-white/70"
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="mb-1 text-[10px] text-white/50">分辨率</div>
                  <select
                    value={resolution}
                    onChange={(e) =>
                      onUpdateNodeData(selectedNode.id, {
                        resolution: e.target.value as OmnibarGeneratePayload["resolution"],
                      })
                    }
                    className="h-7 w-full rounded border border-white/10 bg-[#101116] px-1.5 text-white"
                  >
                    <option value="480p">480P</option>
                    <option value="720p">720P</option>
                    <option value="1080p">1080P</option>
                    <option value="2K">2K</option>
                    <option value="4K">4K</option>
                  </select>
                </div>
                {isVideoMode ? (
                  <div>
                    <div className="mb-1 text-[10px] text-white/50">视频时长</div>
                    <select
                      value={duration}
                      onChange={(e) =>
                        onUpdateNodeData(selectedNode.id, {
                          duration: Number(e.target.value) as 5 | 10 | 15,
                        })
                      }
                      className="h-7 w-full rounded border border-white/10 bg-[#101116] px-1.5 text-white"
                    >
                      <option value={5}>5秒</option>
                      <option value={10}>10秒</option>
                      <option value={15}>15秒</option>
                    </select>
                  </div>
                ) : (
                  <div>
                    <div className="mb-1 text-[10px] text-white/50">生成张数</div>
                    <select
                      value={batchCount}
                      onChange={(e) =>
                        onUpdateNodeData(selectedNode.id, {
                          batchCount: Number(e.target.value) as 1 | 2 | 4,
                        })
                      }
                      className="h-7 w-full rounded border border-white/10 bg-[#101116] px-1.5 text-white"
                    >
                      <option value={1}>1 张</option>
                      <option value={2}>2 张</option>
                      <option value={4}>4 张</option>
                    </select>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
