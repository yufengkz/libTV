import { CanvasNodeData, StoryboardShot } from "@/types/canvas";

// 借鉴 Comfy-SLM《新·AI提示词生成框架_三模式.txt》：17 种标准运镜词库
export const CAMERA_MOVEMENT_LIBRARY = [
  { name: "推镜 Dolly In", desc: "镜头缓慢向前推进，聚焦人物情绪与细节", tag: "慢推聚焦" },
  { name: "拉镜 Dolly Out", desc: "镜头向后拉远，逐步揭示宏大环境与人物孤立感", tag: "拉远揭示" },
  { name: "横摇 Pan", desc: "固定机位水平缓慢扫视，展现空间格局与关系", tag: "水平扫视" },
  { name: "纵摇 Tilt", desc: "镜头由下至上仰拍揭示高大建筑或压迫主体", tag: "仰俯揭示" },
  { name: "环绕 Orbit", desc: "以主角为圆心 180°/360° 稳定环绕，营造英雄高光感", tag: "英雄环绕" },
  { name: "跟拍 Tracking", desc: "侧向或后背贴身跟随移动主体，强化速度与代入感", tag: "动态跟拍" },
  { name: "航拍 Crane", desc: "摇臂高空俯冲或升起，宏大电影开场建立镜头", tag: "史诗升格" },
  { name: "手持 Handheld", desc: "轻微自然呼吸晃动，增强纪实紧张与临场压迫", tag: "临场紧张" },
  { name: "希区柯克变焦 Dolly Zoom", desc: "机位后退同时焦距拉近，背景畸变凸显心理冲击", tag: "眩晕冲击" },
  { name: "低角度仰拍 Low Angle", desc: "低机位仰视主体，强化威严与戏剧张力", tag: "威严张力" },
  { name: "鸟瞰俯拍 Top-Down", desc: "垂直俯视几何构图，交代全局动线与命运感", tag: "上帝视角" },
  { name: "微距特写 Macro", desc: "极近景捕捉瞳孔、雨滴、霓虹反光等微细节", tag: "情绪微距" },
] as const;

// 7 种经典运镜组合公式
export const CAMERA_COMBO_FORMULAS = [
  {
    name: "开场建立",
    text: "【镜头1，时长5秒】高空航拍俯冲接入雨夜霓虹街道，缓慢推镜至街角孤影，潮湿地面反射青橙双色光，无文字无字幕无水印。",
  },
  {
    name: "情绪升级",
    text: "【镜头2，时长5秒】中景缓慢推镜至主角面部特写，冷月轮廓光勾勒眼神微颤，人物低声念白：<d>这一次，我不会再退后。</d>",
  },
  {
    name: "英雄登场",
    text: "【镜头3，时长5秒】低角度仰拍配合 180 度环绕运镜，披风随风猎猎作响，逆光烟雾穿透丁达尔光束，史诗电影质感。",
  },
  {
    name: "紧张对峙",
    text: "【镜头4，时长5秒】过肩正反打镜头配合轻微手持呼吸晃动，两位角色目光交锋，环境电流低鸣，人物冷笑：<d>你终于来了。</d>",
  },
  {
    name: "逃亡追逐",
    text: "【镜头5，时长5秒】高速低机位侧向跟拍，霓虹光斑飞速拉丝掠过，雨水飞溅，镜头随拐角猛烈甩摇，紧凑压迫感。",
  },
] as const;

export type H3PromptMode = "T2VA" | "FL2VA" | "Ref2VA" | "Music3";

export function buildH3Template(mode: H3PromptMode, coreIdea: string, refs?: string[]): string {
  const idea = coreIdea.trim() || "雨夜霓虹都市，身着风衣的赛博侦探缓步走向悬浮车";
  if (mode === "T2VA") {
    return `【镜头1，时长5秒】\n[画面主体与环境] ${idea}，35mm 电影镜头，浅景深，高质感材质与真实物理光影，严禁出现任何文字、字幕或水印。\n[运镜与动作] 中景缓慢推镜（Dolly In）至近景，人物微微转头目光坚定，衣角随雨风摆动。\n[声音与对白] 环境雨声与远处霓虹电流嗡鸣，低沉电影旁白：<d>黑夜从未真正吞噬真相。</d>`;
  }
  if (mode === "FL2VA") {
    return `【镜头1，时长5秒 · 首尾帧控制】\n[首帧衔接] 严格承接首帧构图、人物服装与冷暖光线，画面平滑起幅。\n[中段演变] ${idea}，镜头以稳定推拉运镜完成空间过渡，动作连贯自然无形变。\n[尾帧落幅] 精准收敛至尾帧指定姿态与机位，环境氛围音渐强。`;
  }
  if (mode === "Ref2VA") {
    const refLines =
      refs && refs.length > 0
        ? refs.map((r, i) => `<Picture ${i + 1}> = ${r}`).join("\n")
        : "<Picture 1> = 主角正面定妆照\n<Picture 2> = 核心场景锚点";
    return `【镜头1，时长5秒 · 多参考一致性 Ref2VA】\n[参考绑定]\n${refLines}\n[剧情画面] 保持 <Picture 1> 角色面部与服饰高度一致，置身于 <Picture 2> 空间中：${idea}。电影级伦勃朗光，无文字无水印。\n[运镜与对白] 缓慢环绕运镜，主角开口：<d>准备就绪，开始行动。</d>\n[声音与配乐] 写实环境声底 + 低频悬疑合成器铺底。`;
  }
  return `[Caption] 电影级赛博朋克氛围电子配乐，BPM 96，深沉模拟合成器贝斯与空灵女声吟唱交织，渐进式史诗鼓点推进。\n[Lyrics]\n[Intro]\n(雨声与低频脉冲铺底)\n[Verse]\n霓虹在潮湿的夜色里坠落\n穿过钢铁与迷雾的边界\n[Chorus]\n直到黎明点亮整座失眠的城`;
}

// 校验 H3 漫剧提示词常见防翻车项（台词标签、禁令等）
export function lintH3Prompt(text: string): string[] {
  const warnings: string[] = [];
  if (!text.trim()) return ["提示词为空"];
  if ((text.includes("说：") || text.includes("台词") || text.includes("“")) && !text.includes("<d>")) {
    warnings.push("检测到对白内容，建议用 <d>台词内容</d> 包裹以确保音画同源模型正确发声");
  }
  if (!/推镜|拉镜|环绕|跟拍|摇|航拍|手持|俯拍|仰拍|特写|全景|中景/.test(text)) {
    warnings.push("缺少明确景别或运镜描述，建议补充如「中景缓慢推镜」以稳定画面动态");
  }
  return warnings;
}

// 借鉴 momo-canvas cameraLight.ts：将电影打光参数转译为“自然语言 + 角度数值”双表达提示词
export function compileRelightPrompt(data: CanvasNodeData, basePrompt?: string): string {
  const az = data.relightAzimuth ?? 45;
  const el = data.relightElevation ?? 30;
  const intensity = data.relightIntensity ?? 75;
  const temp = data.relightTemp || "青橙电影双色";
  const rim = data.relightRimLight ?? true;

  const dirLabel =
    az >= -30 && az <= 30
      ? "正面顺光"
      : az > 30 && az <= 120
      ? "右侧45度戏剧侧光"
      : az < -30 && az >= -120
      ? "左侧45度伦勃朗侧光"
      : "戏剧性逆光剪影";

  const heightLabel = el > 45 ? "高角度顶光" : el < 5 ? "低角度底光" : "标准电影眼平光";
  const rimText = rim ? "，叠加锐利轮廓边缘光（Rim Light）分离主体与背景" : "";

  return [
    basePrompt ? `保持原图主体、构图与人物面部完全一致，针对画面进行电影级重新布光：${basePrompt}。` : "保持原图主体、人物特征与构图完全不变，重新进行电影级灯光渲染。",
    `主光源位于${dirLabel}（方位角 ${az}°，仰角 ${el}°，${heightLabel}），光照强度 ${intensity}%，色温氛围为「${temp}」${rimText}。`,
    "真实物理阴影过渡，电影级调色质感，无畸变、无文字水印。",
  ].join(" ");
}

// 借鉴 momo-canvas MultiAngleNode：将球面视角参数转译为多角度机位生成提示词
export function compileMultiAnglePrompt(data: CanvasNodeData, basePrompt?: string): string {
  const az = data.angleAzimuth ?? 35;
  const el = data.angleElevation ?? 10;
  const shotSize = data.angleShotSize || "中景";
  const keepId = data.angleKeepIdentity ?? true;

  const yawLabel =
    Math.abs(az) <= 20
      ? "正视机位"
      : az > 20 && az <= 75
      ? "右前 3/4 侧面机位"
      : az > 75 && az <= 135
      ? "右侧正侧机位"
      : az < -20 && az >= -75
      ? "左前 3/4 侧面机位"
      : az < -75 && az >= -135
      ? "左侧正侧机位"
      : "背面过肩视角";

  const pitchLabel =
    el >= 35 ? "高角度俯拍" : el <= -15 ? "低角度仰拍" : "平视机位";

  return [
    keepId
      ? "严格保持参考图中的人物面部、发型、服装与环境材质一致性，切换摄影机机位重新拍摄："
      : "根据参考图场景切换摄影机机位：",
    `${shotSize}，${yawLabel}（水平旋转 ${az}°），${pitchLabel}（俯仰角 ${el}°）。`,
    basePrompt || "",
    "透视准确，构图平衡，35mm 电影镜头质感，无文字水印。",
  ]
    .filter(Boolean)
    .join(" ");
}

// 借鉴 momo-canvas 剧本三态导入：自动识别“成品提示词包 / 已分段分镜 / 普通大纲”
export function parseImportedStoryboard(rawText: string): StoryboardShot[] {
  const text = rawText.trim();
  if (!text) return [];

  // 模式 1：匹配 【镜头N，时长X秒】 或 S01 / 镜头1 等显式分段
  const blockRegex =
    /(?:【\s*镜头\s*\d+[^】]*】|(?:^|\n)(?:S\d+|镜头\s*\d+|Shot\s*\d+)[:：\s-]+)/gi;
  const matches = [...text.matchAll(blockRegex)];

  if (matches.length >= 2) {
    const shots: StoryboardShot[] = [];
    for (let i = 0; i < matches.length; i++) {
      const start = matches[i].index ?? 0;
      const end = i + 1 < matches.length ? matches[i + 1].index ?? text.length : text.length;
      const chunk = text.slice(start, end).trim();
      const durMatch = chunk.match(/(\d+)\s*秒/);
      const diaMatch = chunk.match(/<d>([\s\S]*?)<\/d>/);
      const moveMatch = chunk.match(/(推镜|拉镜|横摇|环绕|航拍|手持|跟拍)/);
      const sizeMatch = chunk.match(/(全景|中景|近景|特写|远景)/);

      const moveMap: Record<string, string> = {
        推镜: "推镜 Dolly In",
        拉镜: "拉镜 Dolly Out",
        横摇: "横摇 Pan",
        环绕: "环绕 Orbit",
        航拍: "航拍 Crane",
        手持: "手持 Handheld",
        跟拍: "推镜 Dolly In",
      };

      shots.push({
        id: `imp-${Date.now()}-${i}`,
        shotNo: `S${String(i + 1).padStart(2, "0")}`,
        shotSize: sizeMatch?.[1] || (i === 0 ? "全景" : "中景"),
        cameraMove: moveMatch ? moveMap[moveMatch[1]] || "推镜 Dolly In" : "推镜 Dolly In",
        description: chunk.replace(/^【[^】]+】/, "").trim(),
        dialogue: diaMatch?.[1]?.trim() || "",
        duration: durMatch ? Math.min(15, Math.max(3, parseInt(durMatch[1], 10))) : 5,
      });
    }
    return shots;
  }

  // 模式 2：按空行或换行切分多行分镜
  const lines = text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length > 4);
  if (lines.length >= 2) {
    return lines.slice(0, 10).map((line, i) => ({
      id: `imp-${Date.now()}-${i}`,
      shotNo: `S${String(i + 1).padStart(2, "0")}`,
      shotSize: i === 0 ? "全景" : i % 2 === 1 ? "中景" : "特写",
      cameraMove: i % 2 === 0 ? "推镜 Dolly In" : "环绕 Orbit",
      description: line,
      dialogue: "",
      duration: 5,
    }));
  }

  return [];
}
