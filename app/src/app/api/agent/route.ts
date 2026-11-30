import { NextRequest, NextResponse } from "next/server";
import { callChatCompletion } from "@/lib/server/providers";
import { AgentOperation, AgentPlan } from "@/types/canvas";

// 宽容提取 LLM 返回的 JSON（优先 fenced json，其次括号平衡匹配，防止未转义引号或前后缀文本导致 500）
function safeExtractJson<T>(raw: string): T | null {
  const candidates: string[] = [];
  const fenceMatches = raw.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi);
  for (const m of fenceMatches) {
    if (m[1]?.trim()) candidates.push(m[1].trim());
  }

  // 倒序扫描所有顶层 JSON 候选对象（兼容 Muse 网页流式偶发前缀半截文本拼接）
  const starts: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === "{") starts.push(i);
  }
  for (let s = starts.length - 1; s >= 0; s--) {
    const start = starts[s];
    let depth = 0;
    let inStr = false;
    let escaped = false;
    for (let i = start; i < raw.length; i++) {
      const ch = raw[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === "\\") {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inStr = !inStr;
        continue;
      }
      if (!inStr) {
        if (ch === "{") depth += 1;
        else if (ch === "}") {
          depth -= 1;
          if (depth === 0) {
            const sub = raw.slice(start, i + 1);
            if (sub.includes('"reply"') || sub.includes('"plan"')) {
              candidates.push(sub);
            }
            break;
          }
        }
      }
    }
  }

  for (const cand of candidates) {
    try {
      return JSON.parse(cand) as T;
    } catch {
      // 尝试清理控制换行与尾部多余逗号后再试一次
      try {
        const cleaned = cand
          .replace(/,\s*([}\]])/g, "$1")
          .replace(/[\u0000-\u001F]+/g, " ");
        return JSON.parse(cleaned) as T;
      } catch {
        // continue
      }
    }
  }
  return null;
}

const SYSTEM_PROMPT = `你是 libTV 专业 AI 影视与漫剧导演 Agent。
用户会向你描述创作需求，同时附带当前画布的节点摘要。
你必须严格输出一个合法 JSON 对象，格式如下：
{
  "reply": "给用户的简明中文导演建议（1-3句）",
  "plan": {
    "title": "方案名称（如：古风水墨武侠双镜头短片）",
    "summary": "简述即将创建的节点链路",
    "estimatedCredits": 36,
    "operations": [
      {
        "type": "create_node",
        "tempId": "n1",
        "kind": "script|text|image|video|audio|threeD|smartEdit|asset|relight|multiAngle|comfy",
        "title": "节点名称",
        "data": { "prompt": "简洁电影感中文画面提示词（不超过60字）", "cameraMove": "推镜 Dolly In" }
      },
      {
        "type": "connect",
        "fromTempId": "n1",
        "toTempId": "n2",
        "portType": "text|image|video|audio|3d"
      }
    ]
  }
}
铁律：
1. JSON 字符串值内部严禁出现英文双引号 "，如需引号一律使用中文书名号或「」。
2. 节点数量控制在 3-7 个，每个 prompt 精炼在 60 字以内，避免输出过长被截断。
3. 若用户只是闲聊或提问不需要改动画布，将 "plan" 设为 null。`;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const prompt = String(body.prompt || "").trim();
    const canvasSummary = String(body.canvasSummary || "当前画布为空");

    const result = await callChatCompletion({
      jsonMode: true,
      temperature: 0.5,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: `当前画布摘要：\n${canvasSummary}\n\n用户导演指令：\n${prompt}`,
        },
      ],
    });

    const parsed = safeExtractJson<{
      reply?: string;
      plan?: {
        title?: string;
        summary?: string;
        estimatedCredits?: number;
        operations?: AgentOperation[];
      } | null;
    }>(result.text);

    if (!parsed) {
      // 即使上游模型未按 JSON 格式输出，也优雅返回纯文本建议而不报 500
      return NextResponse.json({
        ok: true,
        reply: result.text.replace(/```[\s\S]*?```/g, "").trim() || "已收到你的指令。",
        plan: null,
        usedRealApi: true,
        model: result.model,
      });
    }

    let plan: AgentPlan | null = null;
    if (parsed.plan && Array.isArray(parsed.plan.operations) && parsed.plan.operations.length > 0) {
      plan = {
        id: `plan-${Date.now()}`,
        title: String(parsed.plan.title || "AI 导演编排方案"),
        summary: String(parsed.plan.summary || ""),
        estimatedCredits: Number(parsed.plan.estimatedCredits || parsed.plan.operations.length * 6),
        operations: parsed.plan.operations,
        executed: false,
      };
    }

    return NextResponse.json({
      ok: true,
      reply: String(parsed.reply || "已为你规划好画布编排方案，确认后即可一键搭建。"),
      plan,
      usedRealApi: true,
      model: result.model,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Agent 调用失败";
    const status = msg === "NO_PROVIDER_CONFIGURED" ? 422 : 500;
    return NextResponse.json({ ok: false, error: msg }, { status });
  }
}
