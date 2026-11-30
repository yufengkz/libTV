import { NextRequest, NextResponse } from "next/server";
import {
  loadConfigForClient,
  loadUsageServer,
  saveConfigFromClient,
} from "@/lib/server/storage";
import { testProviderConnection } from "@/lib/server/providers";
import { detectFfmpegPath } from "@/lib/server/media";

export async function GET() {
  const config = loadConfigForClient();
  const usage = loadUsageServer();
  const detectedFfmpeg = await detectFfmpegPath();
  return NextResponse.json({ config, usage, detectedFfmpeg });
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const config = saveConfigFromClient(body);
    return NextResponse.json({ ok: true, config });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "保存配置失败" },
      { status: 400 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (body.action === "test-provider" && body.provider) {
      const result = await testProviderConnection(body.provider);
      return NextResponse.json(result);
    }
    return NextResponse.json({ ok: false, error: "未知操作" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "测试失败" },
      { status: 500 }
    );
  }
}
