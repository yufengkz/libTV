import { StoryboardShot } from "@/types/canvas";

// Seeded deterministic PRNG
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

interface ScenePalette {
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  accent1: string;
  accent2: string;
  ground: string;
  mood: "cyber" | "golden" | "ink" | "studio" | "fantasy" | "noir";
}

export function inferPalette(prompt: string, style?: string, lighting?: string): ScenePalette {
  const combined = `${prompt} ${style || ""} ${lighting || ""}`.toLowerCase();

  if (
    combined.includes("赛博") ||
    combined.includes("霓虹") ||
    combined.includes("cyber") ||
    combined.includes("雨夜") ||
    combined.includes("未来")
  ) {
    return {
      skyTop: "#060918",
      skyMid: "#131c3d",
      skyBottom: "#25143b",
      accent1: "#09caf5",
      accent2: "#f43f8e",
      ground: "#090b12",
      mood: "cyber",
    };
  }

  if (
    combined.includes("水墨") ||
    combined.includes("国风") ||
    combined.includes("古装") ||
    combined.includes("聊斋") ||
    combined.includes("仙") ||
    combined.includes("山")
  ) {
    return {
      skyTop: "#141d21",
      skyMid: "#293c42",
      skyBottom: "#536869",
      accent1: "#7de2d1",
      accent2: "#d8a45c",
      ground: "#0d1214",
      mood: "ink",
    };
  }

  if (
    combined.includes("黄金") ||
    combined.includes("沙漠") ||
    combined.includes("黄昏") ||
    combined.includes("日落") ||
    combined.includes("复古") ||
    combined.includes("胶片") ||
    combined.includes("暖")
  ) {
    return {
      skyTop: "#1c1015",
      skyMid: "#6b2d22",
      skyBottom: "#d97b38",
      accent1: "#fbbf24",
      accent2: "#f97316",
      ground: "#1a110d",
      mood: "golden",
    };
  }

  if (
    combined.includes("棚拍") ||
    combined.includes("三视图") ||
    combined.includes("产品") ||
    combined.includes("商业") ||
    combined.includes("广告") ||
    combined.includes("tvc")
  ) {
    return {
      skyTop: "#10141c",
      skyMid: "#1c2432",
      skyBottom: "#2b3648",
      accent1: "#38bdf8",
      accent2: "#e2e8f0",
      ground: "#0e1117",
      mood: "studio",
    };
  }

  if (combined.includes("黑白") || combined.includes("悬疑") || combined.includes("暗黑")) {
    return {
      skyTop: "#070709",
      skyMid: "#181a20",
      skyBottom: "#2d313b",
      accent1: "#cbd5e1",
      accent2: "#64748b",
      ground: "#08080a",
      mood: "noir",
    };
  }

  return {
    skyTop: "#0b1326",
    skyMid: "#1b2e4b",
    skyBottom: "#284c66",
    accent1: "#09caf5",
    accent2: "#a78bfa",
    ground: "#0a1019",
    mood: "fantasy",
  };
}

export function paintCinematicFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  options: {
    prompt: string;
    style?: string;
    lighting?: string;
    seed: number;
    time?: number;
    cameraMove?: string;
    mode?: string;
    lut?: string;
    subtitle?: string;
    badge?: string;
  }
) {
  const {
    prompt,
    style = "电影写实",
    lighting = "电影伦勃朗光",
    seed,
    time = 0,
    cameraMove = "推镜 Dolly In",
    mode = "文生图",
    lut = "原片直出",
    subtitle,
    badge,
  } = options;

  const palette = inferPalette(prompt, style, lighting);
  const rand = mulberry32(seed + hashString(prompt.slice(0, 40)));

  ctx.save();

  // Apply camera transform for video animation
  if (time > 0) {
    let scale = 1;
    let dx = 0;
    let dy = 0;
    const progress = (time % 6) / 6;
    const wave = Math.sin(progress * Math.PI * 2);

    if (cameraMove.includes("推镜")) {
      scale = 1 + progress * 0.14;
    } else if (cameraMove.includes("拉镜")) {
      scale = 1.15 - progress * 0.14;
    } else if (cameraMove.includes("横摇")) {
      scale = 1.12;
      dx = (progress - 0.5) * width * 0.1;
    } else if (cameraMove.includes("环绕")) {
      scale = 1.1;
      dx = Math.sin(progress * Math.PI * 2) * width * 0.04;
      dy = Math.cos(progress * Math.PI * 2) * height * 0.02;
    } else if (cameraMove.includes("航拍")) {
      scale = 1.12;
      dy = (0.5 - progress) * height * 0.08;
    } else if (cameraMove.includes("手持")) {
      scale = 1.06;
      dx = Math.sin(time * 5.2) * 3.5;
      dy = Math.cos(time * 4.1) * 2.5;
    } else {
      scale = 1.04 + wave * 0.02;
    }

    ctx.translate(width / 2 + dx, height / 2 + dy);
    ctx.scale(scale, scale);
    ctx.translate(-width / 2, -height / 2);
  }

  // Handle special grid modes
  if (mode === "角色三视图") {
    drawCharacterTurnaround(ctx, width, height, palette, rand, prompt);
    ctx.restore();
    return;
  }
  if (mode === "9宫格分镜") {
    drawGridPanels(ctx, width, height, 3, 3, palette, seed, prompt, "镜");
    ctx.restore();
    return;
  }
  if (mode === "4宫格推演") {
    drawGridPanels(ctx, width, height, 2, 2, palette, seed, prompt, "推演");
    ctx.restore();
    return;
  }

  // Sky / backdrop gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
  skyGrad.addColorStop(0, palette.skyTop);
  skyGrad.addColorStop(0.58, palette.skyMid);
  skyGrad.addColorStop(1, palette.skyBottom);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, width, height);

  // Volumetric light orb / sun / moon
  const orbX = width * (0.28 + rand() * 0.44) + Math.sin(time * 0.7) * 14;
  const orbY = height * (0.22 + rand() * 0.28);
  const orbR = Math.min(width, height) * (0.28 + rand() * 0.22);
  const glow = ctx.createRadialGradient(orbX, orbY, orbR * 0.06, orbX, orbY, orbR);
  glow.addColorStop(0, palette.accent1 + "cc");
  glow.addColorStop(0.35, palette.accent2 + "44");
  glow.addColorStop(1, "transparent");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Atmospheric light shafts
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  for (let i = 0; i < 4; i++) {
    const beamX = width * (0.15 + i * 0.24) + Math.sin(time * 0.5 + i) * 18;
    const beamGrad = ctx.createLinearGradient(beamX, 0, beamX + width * 0.16, height);
    beamGrad.addColorStop(0, palette.accent1 + "28");
    beamGrad.addColorStop(1, "transparent");
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(beamX, 0);
    ctx.lineTo(beamX + width * 0.09, 0);
    ctx.lineTo(beamX + width * 0.24, height);
    ctx.lineTo(beamX + width * 0.06, height);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Midground architecture / mountains / studio stage
  if (palette.mood === "cyber") {
    // Cyberpunk skyline & neon signs
    const buildingCount = 16;
    for (let i = 0; i < buildingCount; i++) {
      const bw = width / buildingCount + rand() * 24;
      const bh = height * (0.25 + rand() * 0.48);
      const bx = (i / buildingCount) * width - 10;
      const by = height * 0.78 - bh;
      ctx.fillStyle = i % 2 === 0 ? "#0c1122" : "#131932";
      ctx.fillRect(bx, by, bw, bh + height * 0.25);

      // Neon edge
      ctx.fillStyle = i % 3 === 0 ? palette.accent1 + "aa" : palette.accent2 + "88";
      ctx.fillRect(bx + 3, by + 6, Math.max(2, bw * 0.08), bh * 0.65);

      // Lit windows
      for (let w = 0; w < 6; w++) {
        if (rand() > 0.4) {
          ctx.fillStyle = rand() > 0.5 ? "#5ddcff66" : "#f472b666";
          ctx.fillRect(bx + 8 + (w % 2) * 10, by + 16 + Math.floor(w / 2) * 14, 6, 4);
        }
      }
    }
    // Wet street reflection
    const roadY = height * 0.76;
    const roadGrad = ctx.createLinearGradient(0, roadY, 0, height);
    roadGrad.addColorStop(0, "#101628");
    roadGrad.addColorStop(1, "#05070e");
    ctx.fillStyle = roadGrad;
    ctx.fillRect(0, roadY, width, height - roadY);
    for (let r = 0; r < 14; r++) {
      const rx = rand() * width;
      const ry = roadY + rand() * (height - roadY);
      ctx.fillStyle = r % 2 === 0 ? palette.accent1 + "44" : palette.accent2 + "44";
      ctx.fillRect(rx, ry, 26 + rand() * 44, 2);
    }
  } else if (palette.mood === "studio") {
    // Sleek 3D product stage & reflective floor
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.lineWidth = 1;
    const horizon = height * 0.68;
    for (let i = -6; i <= 6; i++) {
      ctx.beginPath();
      ctx.moveTo(width / 2 + i * 26, horizon);
      ctx.lineTo(width / 2 + i * 110, height);
      ctx.stroke();
    }
    // Studio pedestal & glowing sculpture
    const cx = width * 0.5;
    const cy = height * 0.52;
    const pedGrad = ctx.createRadialGradient(cx, cy + 56, 8, cx, cy + 56, 120);
    pedGrad.addColorStop(0, palette.accent1 + "66");
    pedGrad.addColorStop(1, "transparent");
    ctx.fillStyle = pedGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 58, 120, 26, 0, 0, Math.PI * 2);
    ctx.fill();

    // Floating crystalline studio hero object
    ctx.save();
    ctx.translate(cx, cy + Math.sin(time * 2) * 5);
    const objGrad = ctx.createLinearGradient(-44, -54, 48, 46);
    objGrad.addColorStop(0, "#f8fafc");
    objGrad.addColorStop(0.45, palette.accent1);
    objGrad.addColorStop(1, "#1e293b");
    ctx.fillStyle = objGrad;
    ctx.beginPath();
    ctx.moveTo(0, -56);
    ctx.lineTo(48, -12);
    ctx.lineTo(28, 44);
    ctx.lineTo(-34, 40);
    ctx.lineTo(-46, -16);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.45)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  } else {
    // Layered cinematic mountains / landscape silhouette
    for (let layer = 0; layer < 3; layer++) {
      const baseY = height * (0.58 + layer * 0.11);
      ctx.fillStyle =
        layer === 0
          ? palette.skyBottom + "aa"
          : layer === 1
          ? palette.ground + "cc"
          : palette.ground;
      ctx.beginPath();
      ctx.moveTo(0, height);
      const steps = 10;
      for (let s = 0; s <= steps; s++) {
        const px = (s / steps) * width;
        const peak =
          Math.sin(s * 1.15 + layer * 2.4 + seed * 0.01) * (height * (0.12 - layer * 0.025)) +
          (rand() - 0.5) * 16;
        ctx.lineTo(px, baseY - Math.abs(peak));
      }
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fill();
    }

    // Cinematic foreground figure silhouette
    const figX = width * 0.48;
    const figY = height * 0.72;
    ctx.fillStyle = "#06080d";
    ctx.beginPath();
    ctx.arc(figX, figY - 32, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(figX - 18, figY + 26);
    ctx.quadraticCurveTo(figX - 14, figY - 14, figX, figY - 18);
    ctx.quadraticCurveTo(figX + 14, figY - 14, figX + 20, figY + 26);
    ctx.closePath();
    ctx.fill();
    // Rim light on figure
    ctx.strokeStyle = palette.accent1 + "bb";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(figX, figY - 32, 11.5, -Math.PI * 0.7, Math.PI * 0.1);
    ctx.stroke();
  }

  // Animated floating cinematic particles / rain
  const particleCount = palette.mood === "cyber" ? 42 : 28;
  for (let i = 0; i < particleCount; i++) {
    const px = ((rand() * width + time * (palette.mood === "cyber" ? -28 : 16) * (0.4 + rand())) % width + width) % width;
    const py = ((rand() * height + time * (palette.mood === "cyber" ? 130 : -14) * (0.5 + rand())) % height + height) % height;
    if (palette.mood === "cyber") {
      ctx.strokeStyle = "rgba(186, 230, 253, 0.25)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px - 2, py + 12);
      ctx.stroke();
    } else {
      ctx.fillStyle = i % 2 === 0 ? palette.accent1 + "77" : "#ffffff66";
      ctx.beginPath();
      ctx.arc(px, py, 1 + rand() * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();

  // LUT color grading overlay
  if (lut === "电影青橙") {
    ctx.save();
    ctx.globalCompositeOperation = "overlay";
    const g = ctx.createLinearGradient(0, 0, width, height);
    g.addColorStop(0, "rgba(6, 182, 212, 0.28)");
    g.addColorStop(1, "rgba(249, 115, 22, 0.3)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  } else if (lut === "黑白胶片") {
    ctx.save();
    ctx.globalCompositeOperation = "saturation";
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  } else if (lut === "赛博霓虹") {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    const g = ctx.createLinearGradient(0, 0, width, 0);
    g.addColorStop(0, "rgba(236, 72, 153, 0.22)");
    g.addColorStop(1, "rgba(9, 202, 245, 0.22)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  } else if (lut === "日系清新") {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = "rgba(186, 230, 253, 0.14)";
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // Subtle vignette
  const vig = ctx.createRadialGradient(
    width / 2,
    height / 2,
    Math.min(width, height) * 0.35,
    width / 2,
    height / 2,
    Math.max(width, height) * 0.72
  );
  vig.addColorStop(0, "transparent");
  vig.addColorStop(1, "rgba(0,0,0,0.48)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  // Subtle metadata badge
  if (badge) {
    ctx.fillStyle = "rgba(0,0,0,0.52)";
    roundRect(ctx, 10, 10, Math.min(width - 20, ctx.measureText(badge).width + 26), 22, 6);
    ctx.fill();
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "500 10px -apple-system, PingFang SC, sans-serif";
    ctx.fillText(badge, 18, 24);
  }

  // Optional subtitle bar
  if (subtitle) {
    ctx.fillStyle = "rgba(0,0,0,0.62)";
    ctx.fillRect(0, height - 34, width, 34);
    ctx.fillStyle = "#ffffff";
    ctx.font = "500 13px -apple-system, PingFang SC, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(subtitle, width / 2, height - 12);
    ctx.textAlign = "start";
  }
}

function drawCharacterTurnaround(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  palette: ScenePalette,
  rand: () => number,
  prompt: string
) {
  ctx.fillStyle = "#161922";
  ctx.fillRect(0, 0, width, height);

  // Studio grid lines
  ctx.strokeStyle = "rgba(255,255,255,0.06)";
  ctx.lineWidth = 1;
  for (let y = 24; y < height; y += 24) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  const views = ["正面 FRONT", "侧面 SIDE", "背面 BACK"];
  const colW = width / 3;
  views.forEach((label, idx) => {
    const cx = colW * idx + colW / 2;
    const baseY = height * 0.84;

    if (idx > 0) {
      ctx.strokeStyle = "rgba(255,255,255,0.1)";
      ctx.beginPath();
      ctx.moveTo(colW * idx, 16);
      ctx.lineTo(colW * idx, height - 16);
      ctx.stroke();
    }

    // Character silhouette stylized for turnaround sheet
    const headY = height * 0.25;
    const torsoH = height * 0.24;
    const legH = height * 0.3;

    // Ground shadow
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 4, 24, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Outfit body
    const suitGrad = ctx.createLinearGradient(cx - 24, headY, cx + 24, baseY);
    suitGrad.addColorStop(0, palette.accent1);
    suitGrad.addColorStop(0.55, "#334155");
    suitGrad.addColorStop(1, palette.accent2);

    // Head
    ctx.fillStyle = "#e2e8f0";
    ctx.beginPath();
    ctx.arc(cx, headY, 13, 0, Math.PI * 2);
    ctx.fill();

    // Torso
    ctx.fillStyle = suitGrad;
    const torsoW = idx === 1 ? 18 : 30;
    roundRect(ctx, cx - torsoW / 2, headY + 15, torsoW, torsoH, 8);
    ctx.fill();

    // Legs
    ctx.fillStyle = "#1e293b";
    if (idx === 1) {
      roundRect(ctx, cx - 7, headY + 15 + torsoH - 2, 14, legH, 5);
      ctx.fill();
    } else {
      roundRect(ctx, cx - 13, headY + 15 + torsoH - 2, 11, legH, 4);
      ctx.fill();
      roundRect(ctx, cx + 2, headY + 15 + torsoH - 2, 11, legH, 4);
      ctx.fill();
    }

    // Label
    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 10px -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(label, cx, height - 10);
  });

  // Top header tag
  ctx.fillStyle = "rgba(9, 202, 245, 0.16)";
  roundRect(ctx, 10, 8, 128, 20, 4);
  ctx.fill();
  ctx.fillStyle = "#09caf5";
  ctx.font = "600 10px -apple-system, PingFang SC, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(`角色三视图 · ${prompt.slice(0, 8) || "主角设定"}`, 16, 21);
  void rand;
}

function drawGridPanels(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  cols: number,
  rows: number,
  palette: ScenePalette,
  seed: number,
  prompt: string,
  prefix: string
) {
  ctx.fillStyle = "#0d0f14";
  ctx.fillRect(0, 0, width, height);
  const gap = 4;
  const cellW = (width - gap * (cols + 1)) / cols;
  const cellH = (height - gap * (rows + 1)) / rows;
  const labels =
    cols === 2
      ? ["-3秒 铺垫", "关键参考帧", "+3秒 推演", "+6秒 结局"]
      : ["远景", "全景", "中景", "近景", "特写", "过肩", "俯拍", "仰拍", "空镜"];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const x = gap + c * (cellW + gap);
      const y = gap + r * (cellH + gap);
      ctx.save();
      ctx.beginPath();
      roundRect(ctx, x, y, cellW, cellH, 4);
      ctx.clip();
      ctx.translate(x, y);
      paintCinematicFrame(ctx, cellW, cellH, {
        prompt: `${prompt} ${idx}`,
        seed: seed + idx * 137,
        mode: "文生图",
        lighting: idx % 2 === 0 ? "电影伦勃朗光" : "黄金时刻逆光",
      });
      ctx.fillStyle = "rgba(0,0,0,0.58)";
      roundRect(ctx, 4, 4, 58, 16, 4);
      ctx.fill();
      ctx.fillStyle = "#09caf5";
      ctx.font = "600 9px -apple-system, PingFang SC, sans-serif";
      ctx.fillText(labels[idx] || `${prefix}${idx + 1}`, 8, 15);
      ctx.restore();
    }
  }
  void palette;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function generateProceduralImageDataUrl(options: {
  prompt: string;
  style?: string;
  lighting?: string;
  seed: number;
  aspectRatio?: string;
  mode?: string;
  badge?: string;
}): string {
  if (typeof document === "undefined") return "";
  const ratio = options.aspectRatio || "16:9";
  let w = 480;
  let h = 270;
  if (ratio === "9:16") {
    w = 270;
    h = 480;
  } else if (ratio === "1:1") {
    w = 360;
    h = 360;
  } else if (ratio === "2.35:1") {
    w = 516;
    h = 220;
  } else if (ratio === "3:4") {
    w = 315;
    h = 420;
  }

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  paintCinematicFrame(ctx, w, h, options);
  return canvas.toDataURL("image/png");
}

// Enhance Chinese/English prompts with cinematic filmmaking details
export function enhancePromptText(prompt: string, style?: string): string {
  const base = prompt.trim() || "雨夜赛博朋克街头，一名身穿风衣的侦探站在霓虹灯下";
  if (base.includes("电影质感") && base.includes("景深")) return base;
  const styleText = style || "电影写实";
  return `${base}，${styleText}风格，35mm变形宽银幕镜头，浅景深电影质感，体积光束与细腻胶片颗粒，8K超高清细节`;
}

// Parse synopsis into structured storyboard shots
export function generateStoryboardFromSynopsis(synopsis: string): StoryboardShot[] {
  const clean = synopsis.trim() || "雨夜霓虹都市，少女在天台发现一枚发光的星图罗盘，启动时空之门";
  const fragments = clean
    .split(/[，。！？\n；]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const f1 = fragments[0] || "雨夜霓虹都市全景，湿润街道倒映青蓝霓虹";
  const f2 = fragments[1] || "主角特写镜头，雨水顺着衣领滑落，眼神坚定望向前方";
  const f3 = fragments[2] || "手中的发光装置骤然亮起，能量光束刺破夜空";
  const f4 = fragments[3] || "镜头高速拉远航拍，整座城市在光浪中苏醒";

  return [
    {
      id: `shot-${Date.now()}-1`,
      shotNo: "S01",
      shotSize: "全景 Establishing",
      cameraMove: "航拍 Crane",
      description: `${f1}，电影宽银幕构图，体积雾与冷暖对比光`,
      dialogue: "旁白：一切的起点，就在那个下着暴雨的夜晚。",
      duration: 5,
    },
    {
      id: `shot-${Date.now()}-2`,
      shotNo: "S02",
      shotSize: "中近景 Medium Close",
      cameraMove: "推镜 Dolly In",
      description: `${f2}，伦勃朗侧逆光勾勒人物轮廓`,
      dialogue: "主角：这一次，我不会再错过了。",
      duration: 5,
    },
    {
      id: `shot-${Date.now()}-3`,
      shotNo: "S03",
      shotSize: "特写 Close-Up",
      cameraMove: "环绕 Orbit",
      description: `${f3}，微距景深，空气粒子随光场悬浮`,
      dialogue: "（装置启动音效与低频嗡鸣）",
      duration: 5,
    },
    {
      id: `shot-${Date.now()}-4`,
      shotNo: "S04",
      shotSize: "大远景 Wide",
      cameraMove: "拉镜 Dolly Out",
      description: `${f4}，黄金与青蓝双色史诗收尾镜头`,
      dialogue: "旁白：新的纪元，正式开启。",
      duration: 5,
    },
  ];
}

// Synthesize real playable audio using Web Audio API
let activeAudioCtx: AudioContext | null = null;
let activeStopTimer: number | null = null;

export function stopSynthesizedAudio() {
  if (activeStopTimer) {
    window.clearTimeout(activeStopTimer);
    activeStopTimer = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
  if (activeAudioCtx) {
    activeAudioCtx.close().catch(() => {});
    activeAudioCtx = null;
  }
}

export function playSynthesizedAudio(options: {
  mode: "AI 配音" | "背景音乐" | "环境音效";
  text?: string;
  preset?: string;
  duration?: number;
  onEnded?: () => void;
}) {
  stopSynthesizedAudio();
  if (typeof window === "undefined") return;

  const { mode, text, preset = "史诗交响", duration = 5, onEnded } = options;

  if (mode === "AI 配音" && "speechSynthesis" in window && text?.trim()) {
    const utter = new SpeechSynthesisUtterance(text.trim());
    utter.lang = "zh-CN";
    utter.rate = preset.includes("紧张") ? 1.15 : 0.96;
    utter.pitch = preset.includes("女声") ? 1.18 : 0.85;
    utter.onend = () => onEnded?.();
    utter.onerror = () => onEnded?.();
    window.speechSynthesis.speak(utter);
    return;
  }

  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    activeStopTimer = window.setTimeout(() => onEnded?.(), duration * 1000);
    return;
  }

  const ctx = new AudioCtx();
  activeAudioCtx = ctx;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.001, ctx.currentTime);
  master.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + 0.4);
  master.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
  master.connect(ctx.destination);

  if (mode === "环境音效") {
    // Filtered rain/wind noise
    const bufferSize = ctx.sampleRate * duration;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.45;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = preset.includes("雨") ? 1200 : 420;
    filter.Q.value = 0.8;
    noise.connect(filter);
    filter.connect(master);
    noise.start();
  } else {
    // Lush cinematic ambient chord progression
    const chords = preset.includes("赛博")
      ? [
          [110, 164.81, 220, 329.63],
          [130.81, 196, 261.63, 392],
        ]
      : [
          [130.81, 196, 246.94, 329.63],
          [146.83, 220, 293.66, 369.99],
        ];
    chords.forEach((chord, cIdx) => {
      const start = ctx.currentTime + cIdx * (duration / 2);
      const end = start + duration / 2 + 0.3;
      chord.forEach((freq) => {
        const osc = ctx.createOscillator();
        osc.type = preset.includes("赛博") ? "sawtooth" : "triangle";
        osc.frequency.setValueAtTime(freq, start);
        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(900, start);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, start);
        g.gain.linearRampToValueAtTime(0.14 / chord.length, start + 0.4);
        g.gain.linearRampToValueAtTime(0.001, end);
        osc.connect(filter);
        filter.connect(g);
        g.connect(master);
        osc.start(start);
        osc.stop(end);
      });
    });
  }

  activeStopTimer = window.setTimeout(() => {
    stopSynthesizedAudio();
    onEnded?.();
  }, duration * 1000);
}
