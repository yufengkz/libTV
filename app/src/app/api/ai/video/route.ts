import { NextRequest, NextResponse } from "next/server";
import { createVideoTask, pollVideoTask } from "@/lib/server/providers";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const result = await createVideoTask({
      prompt: String(body.prompt || ""),
      providerId: body.providerId,
      model: body.model,
      duration: body.duration,
      aspectRatio: body.aspectRatio,
      resolution: body.resolution,
      firstFrameUrl: body.firstFrameUrl,
      tailFrameUrl: body.tailFrameUrl,
      referenceImages: Array.isArray(body.referenceImages) ? body.referenceImages : [],
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "视频任务创建失败";
    const status = msg === "NO_PROVIDER_CONFIGURED" ? 422 : 500;
    return NextResponse.json({ ok: false, error: msg }, { status });
  }
}

export async function GET(req: NextRequest) {
  try {
    const taskId = req.nextUrl.searchParams.get("taskId");
    const providerId = req.nextUrl.searchParams.get("providerId") || undefined;
    if (!taskId) {
      return NextResponse.json({ ok: false, error: "缺少 taskId" }, { status: 400 });
    }
    const result = await pollVideoTask({ taskId, providerId });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "轮询视频任务失败" },
      { status: 500 }
    );
  }
}
