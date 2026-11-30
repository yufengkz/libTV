"use client";

import React, { useEffect, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Cpu,
  KeyRound,
  Plus,
  RefreshCw,
  Save,
  Server,
  Settings,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { AppConfig, ProviderCard, ProviderProtocol, UsageSummary } from "@/types/canvas";
import { apiClient } from "@/lib/apiClient";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  config: AppConfig | null;
  usage: UsageSummary | null;
  detectedFfmpeg: string | null;
  onConfigSaved: (next: AppConfig) => void;
}

export function SettingsModal({
  open,
  onClose,
  config,
  usage,
  detectedFfmpeg,
  onConfigSaved,
}: SettingsModalProps) {
  const [tab, setTab] = useState<"providers" | "engine" | "usage">("providers");
  const [draft, setDraft] = useState<AppConfig | null>(config);
  const [saving, setSaving] = useState(false);
  const [testStatus, setTestStatus] = useState<Record<string, { ok?: boolean; msg: string; loading?: boolean }>>({});
  const [comfyStatus, setComfyStatus] = useState<{ ok?: boolean; msg: string } | null>(null);

  useEffect(() => {
    if (open && config) {
      setDraft(JSON.parse(JSON.stringify(config)));
    }
  }, [open, config]);

  if (!open || !draft) return null;

  const updateProvider = (id: string, patch: Partial<ProviderCard>) => {
    setDraft((cur) =>
      cur
        ? {
            ...cur,
            providers: cur.providers.map((p) => (p.id === id ? { ...p, ...patch } : p)),
          }
        : cur
    );
  };

  const addCustomProvider = () => {
    const id = `custom-${Date.now().toString(36)}`;
    const card: ProviderCard = {
      id,
      name: "自定义 OpenAI 兼容渠道",
      protocol: "openai",
      baseUrl: "https://api.example.com/v1",
      apiKey: "",
      enabled: true,
      chatModels: ["gpt-4o-mini"],
      imageModels: ["gpt-image-1"],
      videoModels: ["sora-2"],
      audioModels: ["tts-1"],
      videoEndpointPath: "/videos",
    };
    setDraft((cur) => (cur ? { ...cur, providers: [...cur.providers, card] } : cur));
  };

  const removeProvider = (id: string) => {
    setDraft((cur) =>
      cur ? { ...cur, providers: cur.providers.filter((p) => p.id !== id) } : cur
    );
  };

  const handleTest = async (p: ProviderCard) => {
    setTestStatus((s) => ({ ...s, [p.id]: { msg: "连接测试中...", loading: true } }));
    try {
      const res = await apiClient.testProvider(p);
      setTestStatus((s) => ({ ...s, [p.id]: { ok: res.ok, msg: res.message } }));
      if (res.ok && res.models.length > 0) {
        updateProvider(p.id, {
          chatModels: Array.from(new Set([...res.models.slice(0, 12), ...p.chatModels])),
        });
      }
    } catch (err) {
      setTestStatus((s) => ({
        ...s,
        [p.id]: { ok: false, msg: err instanceof Error ? err.message : "测试失败" },
      }));
    }
  };

  const handleTestComfy = async () => {
    setComfyStatus({ msg: "正在探测本地 ComfyUI..." });
    try {
      const res = await apiClient.checkComfy(draft.comfyuiUrl);
      setComfyStatus({
        ok: res.ok,
        msg: res.ok ? `已连接 ComfyUI (${res.endpoint})` : res.error || "连接失败",
      });
    } catch (err) {
      setComfyStatus({ ok: false, msg: err instanceof Error ? err.message : "连接失败" });
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await apiClient.saveConfig(draft);
      onConfigSaved(res.config);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-[860px] flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#131418] text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-lg bg-[#09caf5]/15 text-[#09caf5]">
              <Settings className="size-4" />
            </span>
            <div>
              <h2 className="text-[14px] font-semibold">模型渠道、本地引擎与用量设置</h2>
              <p className="text-[11px] text-white/50">
                所有 API Key 仅加密/隔离保存在本地服务端 `.libtv-data/config.json`，前端脱敏不回传
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-white/50 hover:bg-white/10 hover:text-white"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-2 border-b border-white/10 px-5 py-2 text-[12px]">
          {[
            { id: "providers", label: "模型服务商卡片", icon: KeyRound },
            { id: "engine", label: "DAG 执行 / ComfyUI / FFmpeg", icon: Cpu },
            { id: "usage", label: "用量与缓存统计", icon: Activity },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as typeof tab)}
                className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${
                  tab === t.id
                    ? "bg-[#09caf5]/20 font-medium text-[#09caf5]"
                    : "text-white/60 hover:bg-white/5 hover:text-white"
                }`}
              >
                <Icon className="size-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-[12px]">
          {tab === "providers" && (
            <>
              <div className="flex items-center justify-between">
                <div className="text-white/70">
                  支持 OpenAI 兼容中转站、本地 Muse2API、Google Gemini、Anthropic Claude 多渠道并存
                </div>
                <button
                  type="button"
                  onClick={addCustomProvider}
                  className="flex cursor-pointer items-center gap-1 rounded-lg border border-[#09caf5]/40 bg-[#09caf5]/15 px-3 py-1.5 text-[11px] font-medium text-[#09caf5] hover:bg-[#09caf5]/25"
                >
                  <Plus className="size-3.5" />
                  <span>新增渠道卡片</span>
                </button>
              </div>

              <div className="space-y-3">
                {draft.providers.map((p) => {
                  const st = testStatus[p.id];
                  return (
                    <div
                      key={p.id}
                      className="rounded-xl border border-white/10 bg-[#191b22] p-3.5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={p.enabled}
                            onChange={(e) => updateProvider(p.id, { enabled: e.target.checked })}
                            className="accent-[#09caf5]"
                          />
                          <input
                            type="text"
                            value={p.name}
                            onChange={(e) => updateProvider(p.id, { name: e.target.value })}
                            className="w-[200px] rounded border border-white/10 bg-[#101116] px-2 py-1 font-medium text-white focus:border-[#09caf5] focus:outline-none"
                          />
                          <select
                            value={p.protocol}
                            onChange={(e) =>
                              updateProvider(p.id, { protocol: e.target.value as ProviderProtocol })
                            }
                            className="rounded border border-white/10 bg-[#101116] px-2 py-1 text-[11px] text-white/85"
                          >
                            <option value="openai">OpenAI 兼容</option>
                            <option value="gemini">Google Gemini</option>
                            <option value="anthropic">Anthropic Claude</option>
                          </select>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleTest(p)}
                            className="flex cursor-pointer items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] hover:bg-white/20"
                          >
                            <RefreshCw className={`size-3 ${st?.loading ? "animate-spin" : ""}`} />
                            <span>测试连接</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => removeProvider(p.id)}
                            className="cursor-pointer rounded-lg p-1.5 text-white/40 hover:bg-red-500/20 hover:text-red-400"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-[10px] text-white/45">Base URL</label>
                          <input
                            type="text"
                            value={p.baseUrl}
                            onChange={(e) => updateProvider(p.id, { baseUrl: e.target.value })}
                            placeholder="https://api.openai.com/v1"
                            className="h-8 w-full rounded-lg border border-white/10 bg-[#101116] px-2.5 text-[11px] text-white focus:border-[#09caf5] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 flex items-center justify-between text-[10px] text-white/45">
                            <span>API Key {p.hasApiKey ? `(已配置 ${p.apiKeyMask})` : "(未配置)"}</span>
                            {p.hasApiKey && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateProvider(p.id, { apiKey: "__CLEAR__", hasApiKey: false, apiKeyMask: "" })
                                }
                                className="cursor-pointer text-red-400 hover:underline"
                              >
                                清空密钥
                              </button>
                            )}
                          </label>
                          <input
                            type="password"
                            value={p.apiKey === "__CLEAR__" ? "" : p.apiKey || ""}
                            onChange={(e) => updateProvider(p.id, { apiKey: e.target.value })}
                            placeholder={p.hasApiKey ? "留空则保留当前已存密钥" : "sk-..."}
                            className="h-8 w-full rounded-lg border border-white/10 bg-[#101116] px-2.5 text-[11px] text-white focus:border-[#09caf5] focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {[
                          { label: "对话模型 (逗号分隔)", field: "chatModels" as const },
                          { label: "生图模型", field: "imageModels" as const },
                          { label: "视频模型", field: "videoModels" as const },
                          { label: "音频模型", field: "audioModels" as const },
                        ].map((slot) => (
                          <div key={slot.field}>
                            <label className="mb-1 block text-[10px] text-white/45">{slot.label}</label>
                            <input
                              type="text"
                              value={p[slot.field].join(", ")}
                              onChange={(e) =>
                                updateProvider(p.id, {
                                  [slot.field]: e.target.value
                                    .split(/[,，]/)
                                    .map((s) => s.trim())
                                    .filter(Boolean),
                                })
                              }
                              className="h-7 w-full rounded border border-white/10 bg-[#101116] px-2 text-[10px] text-white/85"
                            />
                          </div>
                        ))}
                      </div>

                      {/* 渠道级音色映射：中文标签 → 该渠道真实音色名（如 zh-CN-YunjianNeural） */}
                      <div>
                        <label className="mb-1 block text-[10px] text-white/45">
                          音色映射（标签:音色，逗号分隔）
                        </label>
                        <input
                          type="text"
                          aria-label="音色映射"
                          value={Object.entries(p.voiceMap || {})
                            .map(([k, v]) => `${k}:${v}`)
                            .join(", ")}
                          onChange={(e) => {
                            const map: Record<string, string> = {};
                            e.target.value
                              .split(/[,，]/)
                              .map((s) => s.trim())
                              .filter(Boolean)
                              .forEach((pair) => {
                                const i = pair.indexOf(":");
                                if (i > 0) map[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
                              });
                            updateProvider(p.id, { voiceMap: map });
                          }}
                          placeholder="磁性电影旁白:zh-CN-YunjianNeural, 温柔少女音:zh-CN-XiaoxiaoNeural"
                          className="h-7 w-full rounded border border-white/10 bg-[#101116] px-2 text-[10px] text-white/85"
                        />
                      </div>

                      {st && (
                        <div
                          className={`flex items-center gap-1.5 text-[11px] ${
                            st.ok ? "text-emerald-400" : st.loading ? "text-white/60" : "text-red-400"
                          }`}
                        >
                          {st.ok ? (
                            <CheckCircle2 className="size-3.5" />
                          ) : !st.loading ? (
                            <XCircle className="size-3.5" />
                          ) : null}
                          <span>{st.msg}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Global Defaults */}
              <div className="rounded-xl border border-white/10 bg-[#191b22] p-3.5">
                <div className="mb-2.5 text-[12px] font-semibold text-white">全局默认能力路由</div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    { key: "chat", label: "对话 / 剧本 / Agent" },
                    { key: "image", label: "文生图 / 打光 / 多角度" },
                    { key: "video", label: "视频生成 / 续接" },
                    { key: "audio", label: "TTS 配音合成" },
                  ].map((item) => {
                    const pKey = `${item.key}ProviderId` as keyof AppConfig["defaults"];
                    const mKey = `${item.key}Model` as keyof AppConfig["defaults"];
                    return (
                      <div key={item.key} className="space-y-1.5">
                        <div className="text-[10px] text-white/55">{item.label}</div>
                        <select
                          value={draft.defaults[pKey] || ""}
                          onChange={(e) =>
                            setDraft((cur) =>
                              cur
                                ? { ...cur, defaults: { ...cur.defaults, [pKey]: e.target.value } }
                                : cur
                            )
                          }
                          className="h-7 w-full rounded border border-white/10 bg-[#101116] px-1.5 text-[11px] text-white"
                        >
                          {draft.providers.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={draft.defaults[mKey] || ""}
                          onChange={(e) =>
                            setDraft((cur) =>
                              cur
                                ? { ...cur, defaults: { ...cur.defaults, [mKey]: e.target.value } }
                                : cur
                            )
                          }
                          placeholder="默认模型名"
                          className="h-7 w-full rounded border border-white/10 bg-[#101116] px-2 text-[11px] text-white"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {tab === "engine" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-white/10 bg-[#191b22] p-4 space-y-3">
                <div className="flex items-center gap-2 font-semibold text-white">
                  <Server className="size-4 text-[#09caf5]" />
                  <span>本地推理与媒体引擎</span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-white/60">ComfyUI 服务地址</label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={draft.comfyuiUrl}
                        onChange={(e) => setDraft({ ...draft, comfyuiUrl: e.target.value })}
                        className="h-8 flex-1 rounded-lg border border-white/10 bg-[#101116] px-2.5 text-[11px] text-white"
                      />
                      <button
                        type="button"
                        onClick={handleTestComfy}
                        className="cursor-pointer rounded-lg bg-white/10 px-3 text-[11px] hover:bg-white/20"
                      >
                        探活
                      </button>
                    </div>
                    {comfyStatus && (
                      <div className={`mt-1 text-[11px] ${comfyStatus.ok ? "text-emerald-400" : "text-amber-400"}`}>
                        {comfyStatus.msg}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] text-white/60">
                      FFmpeg 可执行文件路径（留空则自动探测）
                    </label>
                    <input
                      type="text"
                      value={draft.ffmpegPath}
                      onChange={(e) => setDraft({ ...draft, ffmpegPath: e.target.value })}
                      placeholder={detectedFfmpeg || "例如 G:\\ai\\MuseCanvas\\tools\\ffmpeg.exe"}
                      className="h-8 w-full rounded-lg border border-white/10 bg-[#101116] px-2.5 text-[11px] text-white"
                    />
                    <div className="mt-1 text-[10px] text-white/45">
                      当前探测状态：
                      {detectedFfmpeg ? (
                        <span className="text-emerald-400">可用 ({detectedFfmpeg})</span>
                      ) : (
                        <span className="text-amber-400">未检测到（成片导出将自动回落浏览器 WebM）</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#191b22] p-4 space-y-3">
                <div className="font-semibold text-white">DAG 拓扑调度与容错策略</div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="flex items-center justify-between rounded-lg bg-[#101116] px-3 py-2">
                    <span>同层最大并发数</span>
                    <input
                      type="number"
                      min={1}
                      max={6}
                      value={draft.maxConcurrency}
                      onChange={(e) =>
                        setDraft({ ...draft, maxConcurrency: Math.max(1, Math.min(6, Number(e.target.value) || 2)) })
                      }
                      className="w-16 rounded border border-white/15 bg-black/50 px-2 py-0.5 text-center text-white"
                    />
                  </label>
                  <label className="flex cursor-pointer items-center justify-between rounded-lg bg-[#101116] px-3 py-2">
                    <span>启用 SHA-256 内容指纹缓存（未改动秒过）</span>
                    <input
                      type="checkbox"
                      checked={draft.enableCache}
                      onChange={(e) => setDraft({ ...draft, enableCache: e.target.checked })}
                      className="accent-[#09caf5]"
                    />
                  </label>
                  <label className="flex cursor-pointer items-center justify-between rounded-lg bg-[#101116] px-3 py-2">
                    <span>429 / 5xx / 超时瞬时错误自动重试</span>
                    <input
                      type="checkbox"
                      checked={draft.autoRetry}
                      onChange={(e) => setDraft({ ...draft, autoRetry: e.target.checked })}
                      className="accent-[#09caf5]"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}

          {tab === "usage" && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                { label: "真实 API 总调用", val: usage?.totalCalls ?? 0, color: "text-white" },
                { label: "生图调用次数", val: usage?.imageCalls ?? 0, color: "text-[#09caf5]" },
                { label: "视频生成次数", val: usage?.videoCalls ?? 0, color: "text-emerald-400" },
                { label: "对话 / 分镜 / Agent", val: usage?.chatCalls ?? 0, color: "text-violet-400" },
                { label: "TTS 音频合成", val: usage?.audioCalls ?? 0, color: "text-amber-400" },
                { label: "DAG 缓存命中省流", val: usage?.cacheHits ?? 0, color: "text-cyan-300" },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-white/10 bg-[#191b22] p-4"
                >
                  <div className="text-[11px] text-white/50">{stat.label}</div>
                  <div className={`mt-1 text-[24px] font-bold ${stat.color}`}>{stat.val}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-white/10 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg border border-white/10 px-4 py-1.5 text-[12px] text-white/75 hover:bg-white/10"
          >
            取消
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#09caf5] px-4 py-1.5 text-[12px] font-semibold text-[#04202f] hover:bg-[#5ddcff] disabled:opacity-50"
          >
            <Save className="size-3.5" />
            <span>{saving ? "保存中..." : "保存配置"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
