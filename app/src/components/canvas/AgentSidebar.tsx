"use client";

import React, { useState } from "react";
import {
  Bot,
  CheckCircle2,
  Loader2,
  Play,
  Send,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import { AgentMessage, AgentPlan } from "@/types/canvas";

interface AgentSidebarProps {
  open: boolean;
  onClose: () => void;
  messages: AgentMessage[];
  busy?: boolean;
  onRunAgentCommand: (prompt: string) => void;
  onExecutePlan?: (messageId: string, plan: AgentPlan) => void;
}

const QUICK_SKILLS = [
  {
    label: "一句话生成 3 镜头赛博短片",
    prompt: "帮我搭建一个赛博朋克雨夜追逐的3镜头短片工作流，包含剧本、首帧、MAGI-2视频和智能剪辑",
  },
  {
    label: "创建角色三视图一致性管线",
    prompt: "生成角色三视图一致性锚点并连接 Seedream 5.5、多角度机位和电影打光精修",
  },
  {
    label: "搭建 3D-BOX 空间构图导演台",
    prompt: "帮我添加 3D-BOX 导演台，锁定双人站位后连接 MAGI-2 环绕运镜视频",
  },
  {
    label: "为当前画布一键配乐并剪辑成片",
    prompt: "添加电影氛围配乐节点和智能剪辑成片节点，自动接入现有视频镜头",
  },
];

export function AgentSidebar({
  open,
  onClose,
  messages,
  busy = false,
  onRunAgentCommand,
  onExecutePlan,
}: AgentSidebarProps) {
  const [input, setInput] = useState("");

  if (!open) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || busy) return;
    onRunAgentCommand(input.trim());
    setInput("");
  };

  return (
    <aside
      aria-label="AI Agent 智能体助手"
      className="z-30 flex h-full w-[330px] shrink-0 flex-col border-l border-white/10 bg-[#141417]/95 backdrop-blur-md"
    >
      <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-lg bg-[#08b6dd1f] text-[#04caf6]">
            <Bot className="size-4" />
          </span>
          <div>
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-white">
              <span>AI Agent 导演助手</span>
              <span className="rounded bg-white/10 px-1 py-0.5 text-[9px] text-[#04caf6]">
                LLM
              </span>
            </div>
            <div className="text-[11px] text-[#a8a8a8]">先规划方案卡片，确认后一键搭建画布</div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer rounded-lg p-1 text-white/50 hover:bg-white/10 hover:text-white"
        >
          <X className="size-4" />
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col gap-1.5 ${
              msg.role === "user" ? "items-end" : "items-start"
            }`}
          >
            <div
              className={`max-w-[92%] rounded-xl px-3 py-2 text-[12px] leading-relaxed ${
                msg.role === "user"
                  ? "bg-[#09caf5] font-medium text-[#04202f]"
                  : "border border-white/10 bg-[#1d1e24] text-[#f7f7f7]"
              }`}
            >
              {msg.content}
            </div>

            {/* 借鉴 BeefTV：先规划方案卡片，用户确认后再执行搭建 */}
            {msg.plan && (
              <div className="w-[95%] space-y-2 rounded-xl border border-[#09caf5]/35 bg-[#10141c] p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#04caf6]">
                    <Wand2 className="size-3.5" />
                    <span>{msg.plan.title}</span>
                  </div>
                  {msg.plan.estimatedCredits && (
                    <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] text-white/75">
                      预估 {msg.plan.estimatedCredits} 积分
                    </span>
                  )}
                </div>
                {msg.plan.summary && (
                  <p className="text-[11px] leading-relaxed text-white/70">{msg.plan.summary}</p>
                )}
                <div className="space-y-1 text-[10px] text-white/80">
                  {msg.plan.operations
                    .filter((op) => op.type === "create_node")
                    .map((op, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <span className="size-1.5 rounded-full bg-[#09caf5]" />
                        <span>
                          创建 [{op.kind}] {op.title}
                        </span>
                      </div>
                    ))}
                </div>
                {msg.plan.executed ? (
                  <div className="flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-medium text-emerald-300">
                    <CheckCircle2 className="size-3.5" />
                    <span>已搭建到画布并自动连线</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onExecutePlan?.(msg.id, msg.plan!)}
                    className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#09caf5] py-1.5 text-[11px] font-semibold text-[#04202f] hover:bg-[#5ddcff]"
                  >
                    <Play className="size-3 fill-current" />
                    <span>确认并搭建到画布 ({msg.plan.operations.length} 步)</span>
                  </button>
                )}
              </div>
            )}

            {msg.actions && msg.actions.length > 0 && (
              <div className="w-[92%] space-y-1 rounded-xl border border-white/[0.08] bg-[#101216] p-2.5">
                <div className="flex items-center gap-1 text-[10px] font-medium text-[#04caf6]">
                  <Wand2 className="size-3" />
                  <span>Agent Skill 画布编排执行</span>
                </div>
                {msg.actions.map((act, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-1.5 text-[11px] text-white/80"
                  >
                    <CheckCircle2 className="size-3.5 shrink-0 text-emerald-400" />
                    <span>{act.label}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}

        {busy && (
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#1d1e24] px-3 py-2 text-[11px] text-white/70">
            <Loader2 className="size-3.5 animate-spin text-[#09caf5]" />
            <span>导演助手正在分析当前画布并规划分镜管线...</span>
          </div>
        )}

        {/* Quick Agent Skill Chips */}
        <div className="pt-2">
          <div className="mb-2 flex items-center gap-1 text-[11px] font-medium text-white/55">
            <Sparkles className="size-3 text-[#04caf6]" />
            <span>快捷导演技能 (Agent Skills)</span>
          </div>
          <div className="flex flex-col gap-1.5">
            {QUICK_SKILLS.map((skill) => (
              <button
                key={skill.label}
                type="button"
                disabled={busy}
                onClick={() => onRunAgentCommand(skill.prompt)}
                className="cursor-pointer rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-left text-[12px] text-[#f7f7f7]/90 transition-colors hover:border-[#04caf6]/50 hover:bg-[#08b6dd1a] disabled:opacity-50"
              >
                {skill.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Prompt Input */}
      <form onSubmit={submit} className="border-t border-white/[0.08] p-3">
        <div className="flex items-end gap-2 rounded-xl border border-white/15 bg-[#101014] p-2 focus-within:border-[#04caf6]">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit(e);
              }
            }}
            placeholder="告诉 Agent 你想拍什么短片或添加什么节点..."
            className="flex-1 resize-none bg-transparent text-[12px] text-white placeholder:text-white/35 focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy}
            aria-label="发送给 AI Agent"
            className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[#09caf5] text-[#04202f] hover:bg-[#5ddcff] disabled:opacity-50"
          >
            <Send className="size-3.5" />
          </button>
        </div>
      </form>
    </aside>
  );
}
