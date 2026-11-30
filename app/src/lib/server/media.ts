import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { TimelineClip } from "@/types/canvas";
import {
  getDataDir,
  loadConfigRaw,
  resolveLocalMediaPath,
  saveMediaBuffer,
} from "./storage";

const execFileAsync = promisify(execFile);

// 自动探测 FFmpeg（支持设置指定、环境变量 PATH 及同盘常见目录如 G:\ai\MuseCanvas\tools）
export async function detectFfmpegPath(): Promise<string | null> {
  const cfg = loadConfigRaw();
  const candidates: string[] = [];
  if (cfg.ffmpegPath?.trim()) candidates.push(cfg.ffmpegPath.trim());
  candidates.push(
    "ffmpeg",
    "G:\\ai\\MuseCanvas\\tools\\ffmpeg.exe",
    "G:\\ai\\MuseCanvas\\tools\\ffmpeg\\ffmpeg.exe",
    "G:\\ai\\BeefTV\\tools\\ffmpeg.exe",
    "C:\\ffmpeg\\bin\\ffmpeg.exe"
  );

  for (const bin of candidates) {
    try {
      if (bin !== "ffmpeg" && !fs.existsSync(bin)) continue;
      await execFileAsync(bin, ["-version"], { timeout: 5000 });
      return bin;
    } catch {
      // 继续尝试下一个候选路径
    }
  }
  return null;
}

// 从本地视频提取末帧 JPG（借鉴 my-ai-workbench 末帧续接能力）
export async function extractLastFrame(videoUrl: string): Promise<{ imageUrl: string }> {
  const ffmpeg = await detectFfmpegPath();
  if (!ffmpeg) {
    throw new Error("未检测到本机 FFmpeg，请在设置中填写 ffmpeg.exe 路径");
  }
  const inputPath = resolveLocalMediaPath(videoUrl);
  if (!inputPath) {
    throw new Error("仅支持对已落盘到本地媒体库的视频提取末帧");
  }

  const outFile = path.join(os.tmpdir(), `libtv-lastframe-${Date.now()}.jpg`);
  try {
    await execFileAsync(
      ffmpeg,
      ["-y", "-sseof", "-0.25", "-i", inputPath, "-frames:v", "1", "-q:v", "2", outFile],
      { timeout: 30_000 }
    );
    const buf = fs.readFileSync(outFile);
    const saved = saveMediaBuffer(buf, "jpg");
    return { imageUrl: saved.url };
  } finally {
    if (fs.existsSync(outFile)) fs.unlinkSync(outFile);
  }
}

// 多段真实视频归一化拼接 + 可选音轨混音（借鉴 my-ai-workbench D-38/D-41）
export async function concatVideosWithFfmpeg(params: {
  videoUrls: string[];
  audioUrl?: string;
  format?: "16:9 横屏成片" | "9:16 竖屏短剧" | "2.35:1 宽银幕";
}): Promise<{ videoUrl: string }> {
  const ffmpeg = await detectFfmpegPath();
  if (!ffmpeg) {
    throw new Error("FFMPEG_NOT_FOUND");
  }

  const localPaths = params.videoUrls
    .map((u) => resolveLocalMediaPath(u))
    .filter((p): p is string => Boolean(p));

  if (localPaths.length === 0) {
    throw new Error("没有可拼接的本地真实视频片段");
  }

  const targetSize =
    params.format === "9:16 竖屏短剧"
      ? { w: 720, h: 1280 }
      : params.format === "2.35:1 宽银幕"
      ? { w: 1280, h: 544 }
      : { w: 1280, h: 720 };

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "libtv-concat-"));
  const outMp4 = path.join(tmpDir, "final.mp4");

  try {
    // 统一缩放裁切归一化，确保不同模型产出的分辨率/帧率无缝拼接
    const inputs: string[] = [];
    const filterParts: string[] = [];
    localPaths.forEach((p, idx) => {
      inputs.push("-i", p);
      filterParts.push(
        `[${idx}:v]scale=${targetSize.w}:${targetSize.h}:force_original_aspect_ratio=decrease,pad=${targetSize.w}:${targetSize.h}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=24[v${idx}]`
      );
    });
    const concatInputs = localPaths.map((_, idx) => `[v${idx}]`).join("");
    filterParts.push(`${concatInputs}concat=n=${localPaths.length}:v=1:a=0[vout]`);

    const args = ["-y", ...inputs];
    const audioPath = params.audioUrl ? resolveLocalMediaPath(params.audioUrl) : null;
    if (audioPath) {
      args.push("-i", audioPath);
      args.push(
        "-filter_complex",
        filterParts.join(";"),
        "-map",
        "[vout]",
        "-map",
        `${localPaths.length}:a`,
        "-shortest",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        outMp4
      );
    } else {
      args.push(
        "-filter_complex",
        filterParts.join(";"),
        "-map",
        "[vout]",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-pix_fmt",
        "yuv420p",
        outMp4
      );
    }

    await execFileAsync(ffmpeg, args, { timeout: 180_000 });
    const buf = fs.readFileSync(outMp4);
    const saved = saveMediaBuffer(buf, "mp4");
    return { videoUrl: saved.url };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

// 生成剪映草稿工程（draft_content.json + draft_meta_info.json，借鉴轻语AI pyJianYingDraft 交付思路）
export function exportJianYingDraft(params: {
  projectName: string;
  clips: Array<TimelineClip & { videoUrl?: string }>;
  audioUrl?: string;
  format?: string;
}): { draftDir: string; draftContentJson: Record<string, unknown> } {
  const safeName = (params.projectName || "libTV_Draft").replace(/[\\/:*?"<>|]/g, "_");
  const draftDir = path.join(getDataDir(), "jianying-drafts", `${safeName}_${Date.now()}`);
  fs.mkdirSync(draftDir, { recursive: true });

  const canvasW = params.format === "9:16 竖屏短剧" ? 1080 : 1920;
  const canvasH =
    params.format === "9:16 竖屏短剧"
      ? 1920
      : params.format === "2.35:1 宽银幕"
      ? 816
      : 1080;

  let cursorUs = 0;
  const videoMaterials: Record<string, unknown>[] = [];
  const videoSegments: Record<string, unknown>[] = [];
  const textMaterials: Record<string, unknown>[] = [];
  const textSegments: Record<string, unknown>[] = [];

  params.clips.forEach((clip, idx) => {
    const durUs = Math.round((clip.duration || 5) * 1_000_000);
    const matId = `libtv_vmat_${idx + 1}`;
    const txtId = `libtv_tmat_${idx + 1}`;
    const localVideo = clip.videoUrl ? resolveLocalMediaPath(clip.videoUrl) : null;

    videoMaterials.push({
      id: matId,
      type: "video",
      material_name: clip.title,
      path: localVideo || "",
      duration: durUs,
      width: canvasW,
      height: canvasH,
    });

    videoSegments.push({
      id: `libtv_vseg_${idx + 1}`,
      material_id: matId,
      source_timerange: { start: 0, duration: durUs },
      target_timerange: { start: cursorUs, duration: durUs },
      extra_material_refs: [],
    });

    if (clip.subtitle) {
      textMaterials.push({
        id: txtId,
        type: "subtitle",
        content: JSON.stringify({
          text: clip.subtitle,
          styles: [{ fill: { content: { solid: { color: [1, 1, 1] } } }, size: 8 }],
        }),
      });
      textSegments.push({
        id: `libtv_tseg_${idx + 1}`,
        material_id: txtId,
        target_timerange: { start: cursorUs, duration: durUs },
      });
    }

    cursorUs += durUs;
  });

  const audioMaterials: Record<string, unknown>[] = [];
  const audioSegments: Record<string, unknown>[] = [];
  const localAudio = params.audioUrl ? resolveLocalMediaPath(params.audioUrl) : null;
  if (localAudio) {
    audioMaterials.push({
      id: "libtv_amat_1",
      type: "music",
      name: "BGM_Audio",
      path: localAudio,
      duration: cursorUs,
    });
    audioSegments.push({
      id: "libtv_aseg_1",
      material_id: "libtv_amat_1",
      source_timerange: { start: 0, duration: cursorUs },
      target_timerange: { start: 0, duration: cursorUs },
    });
  }

  const draftContentJson = {
    canvas_config: { width: canvasW, height: canvasH, ratio: "original" },
    duration: cursorUs,
    fps: 24.0,
    id: `libtv_${Date.now()}`,
    name: safeName,
    materials: {
      videos: videoMaterials,
      audios: audioMaterials,
      texts: textMaterials,
    },
    tracks: [
      { id: "track_video_0", type: "video", segments: videoSegments },
      ...(audioSegments.length > 0
        ? [{ id: "track_audio_0", type: "audio", segments: audioSegments }]
        : []),
      ...(textSegments.length > 0
        ? [{ id: "track_text_0", type: "text", segments: textSegments }]
        : []),
    ],
  };

  const draftMetaInfo = {
    draft_name: safeName,
    draft_fold_path: draftDir,
    tm_draft_create: Date.now() * 1000,
    tm_draft_modified: Date.now() * 1000,
    tm_duration: cursorUs,
  };

  fs.writeFileSync(
    path.join(draftDir, "draft_content.json"),
    JSON.stringify(draftContentJson, null, 2),
    "utf-8"
  );
  fs.writeFileSync(
    path.join(draftDir, "draft_meta_info.json"),
    JSON.stringify(draftMetaInfo, null, 2),
    "utf-8"
  );

  return { draftDir, draftContentJson };
}

// 1. 分离音视频（FFmpeg 真实提取无声视频 + 独立 MP3 音轨）
export async function splitAudioVideo(videoUrl: string): Promise<{
  videoUrl: string;
  audioUrl: string | null;
  hasAudio: boolean;
}> {
  const ffmpeg = await detectFfmpegPath();
  if (!ffmpeg) throw new Error("未检测到本机 FFmpeg，请在设置中配置路径");
  const inputPath = resolveLocalMediaPath(videoUrl);
  if (!inputPath) throw new Error("仅支持处理已落盘到本地媒体库的视频");

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "libtv-split-"));
  const outVideo = path.join(tmpDir, "mute.mp4");
  const outAudio = path.join(tmpDir, "audio.mp3");

  try {
    // 提取纯画面流
    await execFileAsync(ffmpeg, ["-y", "-i", inputPath, "-an", "-c:v", "copy", outVideo], {
      timeout: 60_000,
    });
    const savedVideo = saveMediaBuffer(fs.readFileSync(outVideo), "mp4");

    // 尝试提取音轨（若原视频无音轨，返回 hasAudio: false 而不报错）
    let savedAudioUrl: string | null = null;
    try {
      await execFileAsync(
        ffmpeg,
        ["-y", "-i", inputPath, "-vn", "-acodec", "libmp3lame", "-q:a", "2", outAudio],
        { timeout: 60_000 }
      );
      if (fs.existsSync(outAudio) && fs.statSync(outAudio).size > 200) {
        savedAudioUrl = saveMediaBuffer(fs.readFileSync(outAudio), "mp3").url;
      }
    } catch {
      savedAudioUrl = null;
    }

    return {
      videoUrl: savedVideo.url,
      audioUrl: savedAudioUrl,
      hasAudio: Boolean(savedAudioUrl),
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

// 2. 逐帧拉片（FFmpeg 等距抽取关键分镜帧）
export async function extractKeyFrames(
  videoUrl: string,
  count = 4
): Promise<{ frames: string[] }> {
  const ffmpeg = await detectFfmpegPath();
  if (!ffmpeg) throw new Error("未检测到本机 FFmpeg，请在设置中配置路径");
  const inputPath = resolveLocalMediaPath(videoUrl);
  if (!inputPath) throw new Error("仅支持对本地视频进行逐帧拉片");

  const safeCount = Math.min(8, Math.max(2, count));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "libtv-frames-"));

  try {
    // 使用 fps 过滤器均匀抽帧（默认按 1fps 最多取 safeCount 帧）
    await execFileAsync(
      ffmpeg,
      [
        "-y",
        "-i",
        inputPath,
        "-vf",
        `fps=1`,
        "-frames:v",
        String(safeCount),
        "-q:v",
        "2",
        path.join(tmpDir, "frame_%02d.jpg"),
      ],
      { timeout: 60_000 }
    );
    const files = fs
      .readdirSync(tmpDir)
      .filter((f) => f.endsWith(".jpg"))
      .sort();
    const frames = files.map((f) => saveMediaBuffer(fs.readFileSync(path.join(tmpDir, f)), "jpg").url);
    if (frames.length === 0) throw new Error("未能从视频中提取到有效帧");
    return { frames };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

// 3. 视频去字幕（FFmpeg 底部 16% 区域高斯去模糊/平滑覆盖或微裁切）
export async function removeSubtitleFromVideo(
  videoUrl: string,
  mode: "crop" | "blur" = "crop"
): Promise<{ videoUrl: string }> {
  const ffmpeg = await detectFfmpegPath();
  if (!ffmpeg) throw new Error("未检测到本机 FFmpeg，请在设置中配置路径");
  const inputPath = resolveLocalMediaPath(videoUrl);
  if (!inputPath) throw new Error("仅支持对本地视频去字幕");

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "libtv-desub-"));
  const outMp4 = path.join(tmpDir, "clean.mp4");

  try {
    // crop 模式裁掉底部 15% 字幕带并保持偶数尺寸；blur 模式对底部区域做 delogo 平滑
    const vf =
      mode === "blur"
        ? "delogo=x=iw*0.08:y=ih*0.82:w=iw*0.84:h=ih*0.15"
        : "crop=iw:trunc(ih*0.85/2)*2:0:0";
    await execFileAsync(
      ffmpeg,
      [
        "-y",
        "-i",
        inputPath,
        "-vf",
        vf,
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "copy",
        outMp4,
      ],
      { timeout: 120_000 }
    );
    const saved = saveMediaBuffer(fs.readFileSync(outMp4), "mp4");
    return { videoUrl: saved.url };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
