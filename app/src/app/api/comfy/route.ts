import { NextRequest, NextResponse } from "next/server";
import { loadConfigRaw, saveMediaBuffer } from "@/lib/server/storage";

function getComfyBase(override?: string): string {
  const cfg = loadConfigRaw();
  return (override || cfg.comfyuiUrl || "http://127.0.0.1:8188").replace(/\/+$/, "");
}

// 探活与节点元数据检查
export async function GET(req: NextRequest) {
  const base = getComfyBase(req.nextUrl.searchParams.get("endpoint") || undefined);
  try {
    const res = await fetch(`${base}/system_stats`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) {
      return NextResponse.json({ ok: false, error: `ComfyUI 返回 ${res.status}` });
    }
    const stats = await res.json();
    return NextResponse.json({ ok: true, endpoint: base, stats });
  } catch (err) {
    return NextResponse.json({
      ok: false,
      endpoint: base,
      error: err instanceof Error ? err.message : "无法连接到本地 ComfyUI",
    });
  }
}

// 提交 ComfyUI API Workflow 并轮询取回输出图（借鉴 momo-canvas comfy.ts）
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const base = getComfyBase(body.endpoint);
    const workflowRaw = body.workflowJson;
    if (!workflowRaw) {
      return NextResponse.json({ ok: false, error: "请先在节点中粘贴 ComfyUI API 格式工作流 JSON" }, { status: 400 });
    }

    const promptObj = typeof workflowRaw === "string" ? JSON.parse(workflowRaw) : workflowRaw;
    const promptNodeId = body.promptNodeId ? String(body.promptNodeId) : "";
    const promptText = String(body.prompt || "").trim();

    // 自动注入提示词：优先指定节点 ID，否则寻找首个 CLIPTextEncode 节点
    if (promptText) {
      if (promptNodeId && promptObj[promptNodeId]?.inputs) {
        promptObj[promptNodeId].inputs.text = promptText;
      } else {
        for (const key of Object.keys(promptObj)) {
          const n = promptObj[key];
          if (n?.class_type?.includes("CLIPTextEncode") && n.inputs && "text" in n.inputs) {
            n.inputs.text = promptText;
            break;
          }
        }
      }
    }

    const submitRes = await fetch(`${base}/prompt`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: promptObj }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!submitRes.ok) {
      return NextResponse.json(
        { ok: false, error: `ComfyUI 提交失败 (${submitRes.status}): ${(await submitRes.text()).slice(0, 200)}` },
        { status: 500 }
      );
    }
    const submitted = await submitRes.json();
    const promptId = submitted.prompt_id;
    if (!promptId) {
      return NextResponse.json({ ok: false, error: "ComfyUI 未返回 prompt_id" }, { status: 500 });
    }

    // 轮询 /history/{promptId} 最多 120 秒
    const deadline = Date.now() + 120_000;
    let images: string[] = [];
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1500));
      const histRes = await fetch(`${base}/history/${encodeURIComponent(promptId)}`, {
        signal: AbortSignal.timeout(10_000),
      });
      if (!histRes.ok) continue;
      const hist = await histRes.json();
      const entry = hist[promptId];
      if (!entry) continue;

      const outputs = entry.outputs || {};
      const found: Array<{ filename: string; subfolder?: string; type?: string }> = [];
      for (const outNode of Object.values(outputs) as Array<{ images?: Array<{ filename: string; subfolder?: string; type?: string }> }>) {
        if (Array.isArray(outNode.images)) found.push(...outNode.images);
      }

      if (found.length > 0) {
        for (const img of found.slice(0, 4)) {
          const q = new URLSearchParams({
            filename: img.filename,
            subfolder: img.subfolder || "",
            type: img.type || "output",
          });
          const viewRes = await fetch(`${base}/view?${q.toString()}`, {
            signal: AbortSignal.timeout(30_000),
          });
          if (viewRes.ok) {
            const buf = Buffer.from(await viewRes.arrayBuffer());
            images.push(saveMediaBuffer(buf, "png").url);
          }
        }
        break;
      }
      if (entry.status?.status_str === "error") {
        return NextResponse.json({ ok: false, error: "ComfyUI 执行报错" }, { status: 500 });
      }
    }

    if (images.length === 0) {
      return NextResponse.json({ ok: false, error: "ComfyUI 超时或未产出图像" }, { status: 504 });
    }
    return NextResponse.json({ ok: true, promptId, images });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "ComfyUI 执行失败" },
      { status: 500 }
    );
  }
}
