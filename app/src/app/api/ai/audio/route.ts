import { NextRequest, NextResponse } from "next/server";
import { callAudioGeneration } from "@/lib/server/providers";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const result = await callAudioGeneration({
      text: String(body.text || ""),
      voice: body.voice,
      providerId: body.providerId,
      model: body.model,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "音频合成失败";
    const status = msg === "NO_PROVIDER_CONFIGURED" ? 422 : 500;
    return NextResponse.json({ ok: false, error: msg }, { status });
  }
}
