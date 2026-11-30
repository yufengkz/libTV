import { NextRequest, NextResponse } from "next/server";
import { callImageGeneration } from "@/lib/server/providers";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const result = await callImageGeneration({
      prompt: String(body.prompt || ""),
      negativePrompt: body.negativePrompt,
      providerId: body.providerId,
      model: body.model,
      aspectRatio: body.aspectRatio,
      resolution: body.resolution,
      count: body.count,
      referenceImages: Array.isArray(body.referenceImages) ? body.referenceImages : [],
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "生图失败";
    const status = msg === "NO_PROVIDER_CONFIGURED" ? 422 : 500;
    return NextResponse.json({ ok: false, error: msg }, { status });
  }
}
