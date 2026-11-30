import { NextRequest, NextResponse } from "next/server";
import {
  deleteAssetServer,
  listAssetsServer,
  saveAssetServer,
} from "@/lib/server/storage";

export async function GET() {
  return NextResponse.json({ assets: listAssetsServer() });
}

export async function POST(req: NextRequest) {
  try {
    const asset = await req.json();
    if (!asset?.id) {
      return NextResponse.json({ error: "缺少 asset.id" }, { status: 400 });
    }
    const assets = saveAssetServer(asset);
    return NextResponse.json({ ok: true, assets });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "保存资产失败" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "缺少 id" }, { status: 400 });
  const assets = deleteAssetServer(id);
  return NextResponse.json({ ok: true, assets });
}
