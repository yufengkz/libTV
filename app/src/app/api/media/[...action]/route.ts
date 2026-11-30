import { NextRequest, NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import {
  getMediaDir,
  saveDataUrlToMedia,
  saveMediaBuffer,
  sniffExtAndMime,
} from "@/lib/server/storage";
import {
  concatVideosWithFfmpeg,
  exportJianYingDraft,
  extractKeyFrames,
  extractLastFrame,
  removeSubtitleFromVideo,
  splitAudioVideo,
} from "@/lib/server/media";

// GET /api/media/file/<filename> 读取本地哈希落盘的媒体文件
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ action: string[] }> }
) {
  const { action } = await context.params;
  if (action[0] === "file" && action[1]) {
    const safeName = path.basename(action[1]);
    if (!safeName || safeName.includes("..")) {
      return NextResponse.json({ error: "非法文件名" }, { status: 400 });
    }
    const fullPath = path.join(getMediaDir(), safeName);
    if (!fs.existsSync(fullPath)) {
      return NextResponse.json({ error: "文件不存在" }, { status: 404 });
    }
    const buf = fs.readFileSync(fullPath);
    const ext = safeName.split(".").pop()?.toLowerCase() || "bin";
    const { mime } = sniffExtAndMime(buf, ext);
    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": mime,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  }
  return NextResponse.json({ error: "未知媒体路径" }, { status: 404 });
}

// POST /api/media/upload | lastframe | concat | jianying
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ action: string[] }> }
) {
  const { action } = await context.params;
  const op = action[0];

  try {
    if (op === "upload") {
      const contentType = req.headers.get("content-type") || "";
      if (contentType.includes("multipart/form-data")) {
        const form = await req.formData();
        const file = form.get("file");
        if (!(file instanceof File)) {
          return NextResponse.json({ ok: false, error: "缺少 file 字段" }, { status: 400 });
        }
        const buf = Buffer.from(await file.arrayBuffer());
        const ext = file.name.split(".").pop()?.toLowerCase() || "png";
        const saved = saveMediaBuffer(buf, ext);
        return NextResponse.json({ ok: true, ...saved });
      }
      const body = await req.json();
      if (body.dataUrl) {
        const saved = saveDataUrlToMedia(body.dataUrl, body.ext || "png");
        return NextResponse.json({ ok: true, ...saved });
      }
      return NextResponse.json({ ok: false, error: "缺少上传数据" }, { status: 400 });
    }

    if (op === "lastframe") {
      const body = await req.json();
      const result = await extractLastFrame(String(body.videoUrl || ""));
      return NextResponse.json({ ok: true, ...result });
    }

    if (op === "concat") {
      const body = await req.json();
      const result = await concatVideosWithFfmpeg({
        videoUrls: Array.isArray(body.videoUrls) ? body.videoUrls : [],
        audioUrl: body.audioUrl,
        format: body.format,
      });
      return NextResponse.json({ ok: true, ...result });
    }

    if (op === "jianying") {
      const body = await req.json();
      const result = exportJianYingDraft({
        projectName: String(body.projectName || "libTV_Project"),
        clips: Array.isArray(body.clips) ? body.clips : [],
        audioUrl: body.audioUrl,
        format: body.format,
      });
      return NextResponse.json({ ok: true, ...result });
    }

    if (op === "split-av") {
      const body = await req.json();
      const result = await splitAudioVideo(String(body.videoUrl || ""));
      return NextResponse.json({ ok: true, ...result });
    }

    if (op === "extract-frames") {
      const body = await req.json();
      const result = await extractKeyFrames(String(body.videoUrl || ""), Number(body.count || 4));
      return NextResponse.json({ ok: true, ...result });
    }

    if (op === "remove-subtitle") {
      const body = await req.json();
      const result = await removeSubtitleFromVideo(
        String(body.videoUrl || ""),
        body.mode === "blur" ? "blur" : "crop"
      );
      return NextResponse.json({ ok: true, ...result });
    }

    return NextResponse.json({ ok: false, error: "不支持的媒体操作" }, { status: 404 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "媒体处理失败";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
