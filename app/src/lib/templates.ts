import {
  CanvasEdge,
  CanvasNode,
  CanvasProject,
  NodeKind,
  NodePort,
} from "@/types/canvas";

export interface NodeBlueprint {
  kind: NodeKind;
  title: string;
  category: "创意剧本" | "视觉生成" | "音频与剪辑" | "导演与协作";
  description: string;
  width: number;
  height: number;
  inputs: NodePort[];
  outputs: NodePort[];
}

export const NODE_BLUEPRINTS: Record<NodeKind, NodeBlueprint> = {
  text: {
    kind: "text",
    title: "文本提示词",
    category: "创意剧本",
    description: "编写创意描述、提示词并一键AI润色",
    width: 300,
    height: 230,
    inputs: [],
    outputs: [{ id: "out-text", label: "提示词", type: "text" }],
  },
  script: {
    kind: "script",
    title: "剧本分镜拆解",
    category: "创意剧本",
    description: "输入剧情大纲，自动拆解分镜表并展开为镜头节点",
    width: 360,
    height: 310,
    inputs: [{ id: "in-text", label: "故事大纲", type: "text" }],
    outputs: [{ id: "out-script", label: "分镜脚本", type: "text" }],
  },
  image: {
    kind: "image",
    title: "图片生成",
    category: "视觉生成",
    description: "Seedream 5.5 / 三视图 / 9宫格分镜 / 4宫格剧情推演",
    width: 330,
    height: 340,
    inputs: [
      { id: "in-text", label: "提示词", type: "text" },
      { id: "in-image", label: "参考图", type: "image" },
      { id: "in-3d", label: "3D构图", type: "3d" },
    ],
    outputs: [{ id: "out-image", label: "生成图像", type: "image" }],
  },
  video: {
    kind: "video",
    title: "视频生成",
    category: "视觉生成",
    description: "MAGI-2 / Wan 3.0 / Seedance 2.5 首尾帧与运镜控制",
    width: 350,
    height: 365,
    inputs: [
      { id: "in-text", label: "运镜提示", type: "text" },
      { id: "in-image", label: "首帧/参考", type: "image" },
      { id: "in-tail-image", label: "尾帧图", type: "image" },
      { id: "in-3d", label: "3D机位", type: "3d" },
    ],
    outputs: [{ id: "out-video", label: "视频片段", type: "video" }],
  },
  threeD: {
    kind: "threeD",
    title: "3D-BOX 导演台",
    category: "导演与协作",
    description: "轻量3D人偶摆位、灯光与焦段预演，锁定空间构图",
    width: 350,
    height: 340,
    inputs: [],
    outputs: [
      { id: "out-3d", label: "3D构图", type: "3d" },
      { id: "out-image", label: "机位截图", type: "image" },
    ],
  },
  asset: {
    kind: "asset",
    title: "角色/场景一致性",
    category: "视觉生成",
    description: "锁定角色三视图、服装道具或场景风格锚点",
    width: 290,
    height: 270,
    inputs: [{ id: "in-image", label: "导入图像", type: "image" }],
    outputs: [{ id: "out-image", label: "一致性锚点", type: "image" }],
  },
  audio: {
    kind: "audio",
    title: "音频生成",
    category: "音频与剪辑",
    description: "AI 配音对白、电影级 BGM 配乐与环境音效",
    width: 310,
    height: 265,
    inputs: [{ id: "in-text", label: "台词/氛围", type: "text" }],
    outputs: [{ id: "out-audio", label: "音频轨道", type: "audio" }],
  },
  smartEdit: {
    kind: "smartEdit",
    title: "智能剪辑成片",
    category: "音频与剪辑",
    description: "多轨时间轴编排、转场、LUT调色、字幕与WebM成片导出",
    width: 440,
    height: 360,
    inputs: [
      { id: "in-video", label: "视频轨", type: "video" },
      { id: "in-audio", label: "音频轨", type: "audio" },
    ],
    outputs: [{ id: "out-video", label: "最终成片", type: "video" }],
  },
  relight: {
    kind: "relight",
    title: "电影打光精修",
    category: "视觉生成",
    description: "交互控制主光源方位、仰角、色温与轮廓光，重渲染画面布光",
    width: 320,
    height: 330,
    inputs: [
      { id: "in-image", label: "原图", type: "image" },
      { id: "in-text", label: "补充提示", type: "text" },
    ],
    outputs: [{ id: "out-image", label: "打光成图", type: "image" }],
  },
  multiAngle: {
    kind: "multiAngle",
    title: "多角度机位",
    category: "视觉生成",
    description: "锁定角色与场景一致性，自由旋转水平/俯仰视角与景别",
    width: 320,
    height: 330,
    inputs: [
      { id: "in-image", label: "主体参考", type: "image" },
      { id: "in-text", label: "补充提示", type: "text" },
    ],
    outputs: [{ id: "out-image", label: "新视角图", type: "image" }],
  },
  comfy: {
    kind: "comfy",
    title: "ComfyUI 工作流",
    category: "视觉生成",
    description: "直连本机 ComfyUI，导入 API JSON 自动注入提示词并出图",
    width: 340,
    height: 330,
    inputs: [
      { id: "in-text", label: "提示词", type: "text" },
      { id: "in-image", label: "参考图", type: "image" },
    ],
    outputs: [{ id: "out-image", label: "Comfy 输出", type: "image" }],
  },
  frame: {
    kind: "frame",
    title: "分镜分组画框",
    category: "导演与协作",
    description: "归类整理一组镜头节点，支持整体拖拽移动",
    width: 520,
    height: 390,
    inputs: [],
    outputs: [],
  },
  note: {
    kind: "note",
    title: "团队批注便签",
    category: "导演与协作",
    description: "记录导演修改意见与协同审片批注",
    width: 240,
    height: 175,
    inputs: [],
    outputs: [],
  },
};

let uidCounter = 100;
export function nextId(prefix: string) {
  uidCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${uidCounter}`;
}

export function createNode(
  kind: NodeKind,
  x: number,
  y: number,
  overrides?: Partial<CanvasNode> & { data?: Partial<CanvasNode["data"]> }
): CanvasNode {
  const bp = NODE_BLUEPRINTS[kind];
  const baseSeed = Math.floor(Math.random() * 900000) + 100000;

  const defaultDataByKind: Record<NodeKind, CanvasNode["data"]> = {
    text: {
      prompt: "雨夜赛博朋克老街，青蓝霓虹反射在潮湿青石板上，身穿黑色长风衣的少女回眸，电影宽银幕构图",
      negativePrompt: "模糊，低画质，变形手指，水印",
      styleTag: "电影写实",
    },
    script: {
      genre: "科幻悬疑短片",
      synopsis: "暴雨倾盆的未来都市天台，少女发现一枚发光的星图罗盘，启动尘封十年的时空之门。",
      shots: [
        {
          id: "shot-init-1",
          shotNo: "S01",
          shotSize: "大远景",
          cameraMove: "航拍 Crane",
          description: "暴雨夜霓虹摩天楼群，闪电照亮湿滑天台",
          dialogue: "旁白：信号消失十年后，它再次亮了起来。",
          duration: 5,
        },
        {
          id: "shot-init-2",
          shotNo: "S02",
          shotSize: "中近景",
          cameraMove: "推镜 Dolly In",
          description: "少女握紧青铜星图罗盘，青色光束映亮双眸",
          dialogue: "少女：原来坐标一直都在这里。",
          duration: 5,
        },
      ],
    },
    image: {
      // 留空表示「跟随全局默认生图模型」，不要写死演示模型名，否则节点浮层会误报实际模型
      model: "",
      imageMode: "文生图",
      aspectRatio: "16:9",
      resolution: "2K",
      batchCount: 1,
      cfg: 7.5,
      steps: 28,
      seed: baseSeed,
      styleTag: "电影写实",
      lightingPreset: "霓虹赛博双色光",
      prompt: "雨夜霓虹都市天台，身穿黑色机能风衣的少女手持发光星图罗盘，电影级布光",
      activeImageIndex: 0,
    },
    video: {
      model: "MAGI-2",
      videoMode: "图生视频",
      duration: 5,
      resolution: "1080p",
      fps: 24,
      cameraMove: "推镜 Dolly In",
      motionStrength: 68,
      lightingPreset: "霓虹赛博双色光",
      seed: baseSeed,
      prompt: "镜头缓缓推进，细雨在霓虹光束中飘落，少女衣摆随风轻扬，电影级景深",
    },
    threeD: {
      camAzimuth: 32,
      camElevation: 18,
      camFocal: 35,
      lightAngle: 45,
      lightColor: "#09caf5",
      sceneObjects: [
        { id: "obj-1", name: "主角人偶 A", shape: "mannequin", x: -0.9, y: 0, z: 0.4, scale: 1, rotY: 18, color: "#09caf5" },
        { id: "obj-2", name: "对手人偶 B", shape: "mannequin", x: 1.1, y: 0, z: -0.5, scale: 0.95, rotY: -25, color: "#f472b6" },
        { id: "obj-3", name: "场景建筑体", shape: "pillar", x: 0.2, y: 0, z: -2.1, scale: 1.3, rotY: 0, color: "#64748b" },
      ],
    },
    asset: {
      assetRole: "角色主体",
      referenceWeight: 0.85,
      lockFace: true,
      lockOutfit: true,
      seed: baseSeed,
      prompt: "主角三视图锚点：黑发机能风衣少女，银色耳坠，青色瞳孔",
    },
    audio: {
      audioMode: "背景音乐",
      voicePreset: "赛博氛围电子",
      tempo: 96,
      audioDuration: 5,
      audioText: "一切的起点，就在那个下着暴雨的夜晚。这一次，我不会再错过了。",
    },
    smartEdit: {
      lutPreset: "电影青橙",
      exportFormat: "16:9 横屏成片",
      clips: [],
    },
    relight: {
      relightAzimuth: 45,
      relightElevation: 30,
      relightIntensity: 78,
      relightTemp: "青橙电影双色",
      relightRimLight: true,
      seed: baseSeed,
      prompt: "",
    },
    multiAngle: {
      angleAzimuth: 40,
      angleElevation: 12,
      angleShotSize: "中景",
      angleKeepIdentity: true,
      seed: baseSeed,
      prompt: "",
    },
    comfy: {
      comfyEndpoint: "http://127.0.0.1:8188",
      comfyPromptNodeId: "",
      comfyWorkflowJson: "",
      prompt: "",
      seed: baseSeed,
    },
    frame: {
      frameColor: "#09caf5",
    },
    note: {
      noteColor: "#fbbf24",
      noteAuthor: "导演组 · 审片",
      noteResolved: false,
      noteText: "镜头 02 建议加强雨滴反光和轮廓光，运镜改为慢推突出眼神。",
    },
  };

  return {
    id: overrides?.id || nextId(kind),
    kind,
    title: overrides?.title || bp.title,
    x,
    y,
    width: overrides?.width || bp.width,
    height: overrides?.height || bp.height,
    status: overrides?.status || "idle",
    inputs: bp.inputs.map((p) => ({ ...p })),
    outputs: bp.outputs.map((p) => ({ ...p })),
    data: {
      ...defaultDataByKind[kind],
      ...(overrides?.data || {}),
    },
  };
}

export interface WorkflowTemplate {
  key: string;
  name: string;
  tag: string;
  description: string;
  build: () => CanvasProject;
}

export function buildTemplateProject(key: string): CanvasProject {
  const now = Date.now();

  if (key === "script") {
    const nScript = createNode("script", 80, 120, {
      id: "tpl-script-1",
      title: "AI 剧本与分镜拆解",
    });
    const nImg = createNode("image", 510, 80, {
      id: "tpl-img-1",
      title: "分镜关键帧 · Seedream 5.5",
      data: { imageMode: "9宫格分镜", model: "Seedream 5.5" },
    });
    const nVid = createNode("video", 920, 80, {
      id: "tpl-vid-1",
      title: "视频镜头 · MAGI-2",
      data: { model: "MAGI-2", cameraMove: "推镜 Dolly In" },
    });
    const nAudio = createNode("audio", 510, 455, {
      id: "tpl-aud-1",
      title: "旁白配音 · AI TTS",
      data: { audioMode: "AI 配音", voicePreset: "磁性电影旁白" },
    });
    const nEdit = createNode("smartEdit", 1340, 160, {
      id: "tpl-edit-1",
      title: "智能剪辑成片",
    });
    return {
      id: `proj-${key}-${now}`,
      name: "剧本一键分镜成片工作流",
      description: "剧本拆解 → 9宫格分镜 → MAGI-2 视频生成 → 智能剪辑",
      updatedAt: now,
      viewport: { x: 40, y: 40, zoom: 0.78 },
      nodes: [nScript, nImg, nVid, nAudio, nEdit],
      edges: [
        { id: "e1", sourceId: nScript.id, sourcePortId: "out-script", targetId: nImg.id, targetPortId: "in-text", type: "text" },
        { id: "e2", sourceId: nImg.id, sourcePortId: "out-image", targetId: nVid.id, targetPortId: "in-image", type: "image" },
        { id: "e3", sourceId: nScript.id, sourcePortId: "out-script", targetId: nAudio.id, targetPortId: "in-text", type: "text" },
        { id: "e4", sourceId: nVid.id, sourcePortId: "out-video", targetId: nEdit.id, targetPortId: "in-video", type: "video" },
        { id: "e5", sourceId: nAudio.id, sourcePortId: "out-audio", targetId: nEdit.id, targetPortId: "in-audio", type: "audio" },
      ],
    };
  }

  if (key === "3d-box") {
    const n3d = createNode("threeD", 80, 110, {
      id: "tpl-3d-1",
      title: "3D-BOX 空间导演台",
    });
    const nText = createNode("text", 80, 490, {
      id: "tpl-txt-1",
      title: "场景光影提示词",
      data: {
        prompt: "赛博朋克地下实验室对峙，两位角色一前一后站位清晰，青色主光与品红轮廓光，电影广角透视",
        styleTag: "赛博朋克",
      },
    });
    const nImg = createNode("image", 510, 160, {
      id: "tpl-img-3d",
      title: "3D构图生图 · Seedream 5.5",
      data: { model: "Seedream 5.5", lightingPreset: "霓虹赛博双色光" },
    });
    const nVid = createNode("video", 920, 160, {
      id: "tpl-vid-3d",
      title: "MAGI-2 电影运镜",
      data: { model: "MAGI-2", cameraMove: "环绕 Orbit" },
    });
    return {
      id: `proj-${key}-${now}`,
      name: "3D-BOX 精准空间构图工作流",
      description: "3D 素模站位与焦段预演 → 锁定空间透视生图 → MAGI-2 环绕运镜",
      updatedAt: now,
      viewport: { x: 60, y: 40, zoom: 0.82 },
      nodes: [n3d, nText, nImg, nVid],
      edges: [
        { id: "e1", sourceId: n3d.id, sourcePortId: "out-3d", targetId: nImg.id, targetPortId: "in-3d", type: "3d" },
        { id: "e2", sourceId: nText.id, sourcePortId: "out-text", targetId: nImg.id, targetPortId: "in-text", type: "text" },
        { id: "e3", sourceId: nImg.id, sourcePortId: "out-image", targetId: nVid.id, targetPortId: "in-image", type: "image" },
        { id: "e4", sourceId: n3d.id, sourcePortId: "out-3d", targetId: nVid.id, targetPortId: "in-3d", type: "3d" },
      ],
    };
  }

  if (key === "image-generate" || key === "seedream-5.5") {
    const nText = createNode("text", 100, 160, {
      id: "tpl-txt-img",
      title: "创意提示词",
      data: {
        prompt: "东方水墨仙侠孤舟，云雾缭绕青黛山峦，舟头红灯笼倒映水面，老上美电影质感",
        styleTag: "东方水墨",
      },
    });
    const nAsset = createNode("asset", 100, 420, {
      id: "tpl-asset-char",
      title: "角色三视图一致性",
      data: { assetRole: "角色主体" },
    });
    const nImg1 = createNode("image", 490, 110, {
      id: "tpl-img-a",
      title: "Seedream 5.5 · 主画面",
      data: { model: "Seedream 5.5", imageMode: "文生图", lightingPreset: "晨雾漫射天光" },
    });
    const nImg2 = createNode("image", 490, 480, {
      id: "tpl-img-b",
      title: "角色三视图定妆",
      data: { model: "角色三视图专用", imageMode: "角色三视图" },
    });
    const nImg3 = createNode("image", 890, 240, {
      id: "tpl-img-c",
      title: "4宫格剧情推演 (±3秒)",
      data: { model: "Seedream 5.5", imageMode: "4宫格推演" },
    });
    return {
      id: `proj-${key}-${now}`,
      name: "Seedream 5.5 一致性生图与剧情推演",
      description: "提示词 + 角色三视图锚点 → 主画面与 4宫格剧情推演",
      updatedAt: now,
      viewport: { x: 60, y: 30, zoom: 0.8 },
      nodes: [nText, nAsset, nImg1, nImg2, nImg3],
      edges: [
        { id: "e1", sourceId: nText.id, sourcePortId: "out-text", targetId: nImg1.id, targetPortId: "in-text", type: "text" },
        { id: "e2", sourceId: nText.id, sourcePortId: "out-text", targetId: nImg2.id, targetPortId: "in-text", type: "text" },
        { id: "e3", sourceId: nAsset.id, sourcePortId: "out-image", targetId: nImg1.id, targetPortId: "in-image", type: "image" },
        { id: "e4", sourceId: nImg1.id, sourcePortId: "out-image", targetId: nImg3.id, targetPortId: "in-image", type: "image" },
      ],
    };
  }

  if (key === "smart-edit" || key === "audio-generate") {
    const nVid1 = createNode("video", 80, 70, {
      id: "tpl-v1",
      title: "镜头 01 · 航拍开场",
      data: {
        model: "MAGI-2",
        cameraMove: "航拍 Crane",
        prompt: "黄金时刻沙漠公路航拍，复古跑车卷起金色尘浪",
        lightingPreset: "黄金时刻逆光",
      },
    });
    const nVid2 = createNode("video", 80, 470, {
      id: "tpl-v2",
      title: "镜头 02 · 主角特写",
      data: {
        model: "Seedance 2.5",
        cameraMove: "推镜 Dolly In",
        prompt: "车窗内主角戴上墨镜回眸，晚霞映照车窗玻璃",
        lightingPreset: "复古胶片暖钨丝",
      },
    });
    const nAud = createNode("audio", 500, 490, {
      id: "tpl-a1",
      title: "电影感公路配乐",
      data: { audioMode: "背景音乐", voicePreset: "史诗交响" },
    });
    const nEdit = createNode("smartEdit", 520, 80, {
      id: "tpl-e1",
      title: "智能剪辑 · 多轨成片",
      data: { lutPreset: "电影青橙" },
    });
    return {
      id: `proj-${key}-${now}`,
      name: "多镜头智能剪辑与音画合成",
      description: "双镜头视频流 + BGM 配乐 → 时间轴转场与电影级调色导出",
      updatedAt: now,
      viewport: { x: 80, y: 30, zoom: 0.8 },
      nodes: [nVid1, nVid2, nAud, nEdit],
      edges: [
        { id: "e1", sourceId: nVid1.id, sourcePortId: "out-video", targetId: nEdit.id, targetPortId: "in-video", type: "video" },
        { id: "e2", sourceId: nVid2.id, sourcePortId: "out-video", targetId: nEdit.id, targetPortId: "in-video", type: "video" },
        { id: "e3", sourceId: nAud.id, sourcePortId: "out-audio", targetId: nEdit.id, targetPortId: "in-audio", type: "audio" },
      ],
    };
  }

  // Default / MAGI-2 / Wan 3.0 / Seedance 2.5 / create_new flagship studio workflow
  const selectedVideoModel =
    key === "wanx3.0"
      ? "Wan 3.0"
      : key === "seedance-25-flash"
      ? "SD 2.5 Flash"
      : key === "seedance-25"
      ? "Seedance 2.5"
      : "MAGI-2";

  const nFrame = createNode("frame", 48, 56, {
    id: "tpl-frame-main",
    title: "镜头 01 · 雨夜赛博短片管线",
    width: 1120,
    height: 440,
    data: { frameColor: "#09caf5" },
  });
  const nText = createNode("text", 80, 120, {
    id: "tpl-txt-main",
    title: "创意提示词",
    data: {
      prompt: "雨夜赛博朋克都市天台，身穿黑色长风衣的女侦探手持全息星图，霓虹倒影与细雨飞扬，电影宽银幕构图",
      styleTag: "赛博朋克",
    },
  });
  const nImg = createNode("image", 430, 100, {
    id: "tpl-img-main",
    title: "首帧画面 · Seedream 5.5",
    data: {
      model: "Seedream 5.5",
      lightingPreset: "霓虹赛博双色光",
      prompt: "雨夜赛博朋克都市天台，黑色风衣女侦探手持全息星图，电影级构图",
    },
  });
  const nVid = createNode("video", 805, 95, {
    id: "tpl-vid-main",
    title: `视频生成 · ${selectedVideoModel}`,
    data: {
      model: selectedVideoModel,
      cameraMove: "推镜 Dolly In",
      lightingPreset: "霓虹赛博双色光",
      prompt: "镜头缓慢推近，细雨在青蓝霓虹中飘落，全息光纹缓缓旋转",
    },
  });
  const nAudio = createNode("audio", 430, 520, {
    id: "tpl-aud-main",
    title: "氛围配乐 · BGM",
    data: { audioMode: "背景音乐", voicePreset: "赛博氛围电子" },
  });
  const nEdit = createNode("smartEdit", 1220, 180, {
    id: "tpl-edit-main",
    title: "智能剪辑成片",
    data: { lutPreset: "电影青橙" },
  });
  const nNote = createNode("note", 80, 525, {
    id: "tpl-note-main",
    title: "导演审片批注",
    data: {
      noteAuthor: "导演 · 林默",
      noteText: "点击顶部「一键运行工作流」可按拓扑顺序逐级渲染并合成成片！也可拖拽任意节点端口自由连线。",
    },
  });

  return {
    id: `proj-${key || "default"}-${now}`,
    name: key === "create_new" ? "未命名画布项目" : `${selectedVideoModel} 电影级全链路创作画布`,
    description: `提示词 → Seedream 5.5 首帧 → ${selectedVideoModel} 视频生成 + 音频配乐 → 智能剪辑`,
    updatedAt: now,
    viewport: { x: 24, y: 42, zoom: 0.65 },
    nodes: [nFrame, nText, nImg, nVid, nAudio, nEdit, nNote],
    edges: [
      { id: "e-main-1", sourceId: nText.id, sourcePortId: "out-text", targetId: nImg.id, targetPortId: "in-text", type: "text" },
      { id: "e-main-2", sourceId: nImg.id, sourcePortId: "out-image", targetId: nVid.id, targetPortId: "in-image", type: "image" },
      { id: "e-main-3", sourceId: nText.id, sourcePortId: "out-text", targetId: nVid.id, targetPortId: "in-text", type: "text" },
      { id: "e-main-4", sourceId: nVid.id, sourcePortId: "out-video", targetId: nEdit.id, targetPortId: "in-video", type: "video" },
      { id: "e-main-5", sourceId: nAudio.id, sourcePortId: "out-audio", targetId: nEdit.id, targetPortId: "in-audio", type: "audio" },
    ],
  };
}

export const WORKFLOW_TEMPLATES: WorkflowTemplate[] = [
  {
    key: "MAGI-2",
    name: "MAGI-2 电影级全链路",
    tag: "独家首发",
    description: "提示词 → 首帧生图 → MAGI-2 视频 → 智能剪辑",
    build: () => buildTemplateProject("MAGI-2"),
  },
  {
    key: "script",
    name: "剧本一键分镜短剧",
    tag: "短剧漫剧",
    description: "剧本拆解 → 9宫格分镜 → 批量视频 + 配音",
    build: () => buildTemplateProject("script"),
  },
  {
    key: "3d-box",
    name: "3D-BOX 空间导演构图",
    tag: "3D预演",
    description: "3D人偶站位焦段 → 锁定透视生图 → 环绕运镜",
    build: () => buildTemplateProject("3d-box"),
  },
  {
    key: "image-generate",
    name: "角色三视图与剧情推演",
    tag: "一致性",
    description: "角色三视图锁定 + 4宫格 ±3秒剧情推演",
    build: () => buildTemplateProject("image-generate"),
  },
  {
    key: "smart-edit",
    name: "多镜头智能剪辑合成",
    tag: "后期成片",
    description: "多轨视频拼接、转场、LUT 调色与 WebM 导出",
    build: () => buildTemplateProject("smart-edit"),
  },
];

// Homepage curated gallery catalog (neutral original sample works matching all 12 tabs)
export interface GalleryWorkItem {
  id: string;
  title: string;
  author: string;
  categories: string[];
  hasWorkflow: boolean;
  templateKey: string;
  likesBadge?: string;
  palette: [string, string, string];
  motif: "cyber" | "ink" | "desert" | "anime" | "studio" | "scifi" | "noir" | "fantasy";
  duration: string;
  nodeCount: number;
}

export const GALLERY_TABS = [
  { id: "all", label: "全部" },
  { id: "viral", label: "全网爆款", hot: true },
  { id: "featured_canvas", label: "精选画布" },
  { id: "drama", label: "短剧漫剧" },
  { id: "commercial", label: "商业广告" },
  { id: "tutorial", label: "教学教程" },
  { id: "theater", label: "王者无界剧场计划" },
  { id: "film", label: "专业影视" },
  { id: "game", label: "动漫游戏" },
  { id: "lifestyle", label: "教育生活" },
  { id: "toolbox", label: "TV工具箱" },
  { id: "hackathon", label: "AI短片黑客松" },
] as const;

const BASE_GALLERY_WORKS: GalleryWorkItem[] = [
  {
    id: "w-1",
    title: "第五季 · 星云序幕",
    author: "光影拾荒者",
    categories: ["all", "film", "featured_canvas", "theater"],
    hasWorkflow: true,
    templateKey: "MAGI-2",
    palette: ["#0d1b3e", "#1e4b7a", "#09caf5"],
    motif: "fantasy",
    duration: "01:24",
    nodeCount: 14,
  },
  {
    id: "w-2",
    title: "星辰尽头 · 纪元重启",
    author: "深空导演组",
    categories: ["all", "viral", "film", "hackathon"],
    hasWorkflow: true,
    templateKey: "3d-box",
    likesBadge: "全网点赞100万+",
    palette: ["#1b1210", "#7c3219", "#fbbf24"],
    motif: "desert",
    duration: "02:10",
    nodeCount: 19,
  },
  {
    id: "w-3",
    title: "雨夜霓虹 · 迷雾追光",
    author: "霓虹剪辑室",
    categories: ["all", "viral", "drama", "featured_canvas"],
    hasWorkflow: true,
    templateKey: "MAGI-2",
    likesBadge: "全网点赞30万+",
    palette: ["#090c1c", "#2d1441", "#f43f8e"],
    motif: "cyber",
    duration: "01:48",
    nodeCount: 12,
  },
  {
    id: "w-4",
    title: "创意短片｜夜猫大冒险",
    author: "像素工坊",
    categories: ["all", "commercial", "game", "viral"],
    hasWorkflow: true,
    templateKey: "script",
    likesBadge: "全网点赞10万+",
    palette: ["#0d111a", "#1e293b", "#38bdf8"],
    motif: "noir",
    duration: "00:56",
    nodeCount: 9,
  },
  {
    id: "w-5",
    title: "美式动画开场片头工作流",
    author: "动画实验室",
    categories: ["all", "game", "featured_canvas", "tutorial"],
    hasWorkflow: true,
    templateKey: "image-generate",
    palette: ["#1e1b4b", "#4338ca", "#f59e0b"],
    motif: "anime",
    duration: "01:05",
    nodeCount: 16,
  },
  {
    id: "w-6",
    title: "《夜莺密令》复古悬疑片",
    author: "胶片叙事",
    categories: ["all", "drama", "film", "theater"],
    hasWorkflow: true,
    templateKey: "smart-edit",
    palette: ["#1f1410", "#5c301c", "#d97706"],
    motif: "desert",
    duration: "02:32",
    nodeCount: 21,
  },
  {
    id: "w-7",
    title: "《海风小叙》港风双人对话02",
    author: "海港制片厂",
    categories: ["all", "drama", "lifestyle", "viral"],
    hasWorkflow: true,
    templateKey: "script",
    likesBadge: "全网点赞25万+",
    palette: ["#0c1f2e", "#1d5d7a", "#7dd3fc"],
    motif: "anime",
    duration: "01:36",
    nodeCount: 11,
  },
  {
    id: "w-8",
    title: "极光彼岸 · 轻赛博概念片",
    author: "极光视觉",
    categories: ["all", "featured_canvas", "film", "game"],
    hasWorkflow: true,
    templateKey: "3d-box",
    palette: ["#091326", "#16395c", "#09caf5"],
    motif: "scifi",
    duration: "01:18",
    nodeCount: 15,
  },
  {
    id: "w-9",
    title: "《破光》声画情绪短片",
    author: "静默影业",
    categories: ["all", "film", "hackathon", "viral"],
    hasWorkflow: true,
    templateKey: "smart-edit",
    likesBadge: "全网点赞50万+",
    palette: ["#0b0d12", "#263238", "#34d399"],
    motif: "noir",
    duration: "01:52",
    nodeCount: 13,
  },
  {
    id: "w-10",
    title: "水墨孤舟 · 烟雨渡口",
    author: "青黛画院",
    categories: ["all", "viral", "featured_canvas", "drama", "tutorial"],
    hasWorkflow: true,
    templateKey: "image-generate",
    likesBadge: "全网点赞18万+",
    palette: ["#0f1b1f", "#27474e", "#7de2d1"],
    motif: "ink",
    duration: "01:12",
    nodeCount: 10,
  },
  {
    id: "w-11",
    title: "旗舰跑车 · 4K 商业TVC广告",
    author: "锋芒创意",
    categories: ["all", "commercial", "featured_canvas", "toolbox"],
    hasWorkflow: true,
    templateKey: "3d-box",
    palette: ["#0e1118", "#232c3d", "#38bdf8"],
    motif: "studio",
    duration: "00:30",
    nodeCount: 17,
  },
  {
    id: "w-12",
    title: "《云端仙侠》三视图一致性漫剧",
    author: "长安漫研社",
    categories: ["all", "drama", "game", "featured_canvas"],
    hasWorkflow: true,
    templateKey: "image-generate",
    palette: ["#141c24", "#2e4c5a", "#fbbf24"],
    motif: "ink",
    duration: "02:05",
    nodeCount: 18,
  },
  {
    id: "w-13",
    title: "未来耳机 · 棚拍微距产品片",
    author: "工业美学TV",
    categories: ["all", "commercial", "toolbox"],
    hasWorkflow: true,
    templateKey: "3d-box",
    palette: ["#0d131f", "#1e293b", "#09caf5"],
    motif: "studio",
    duration: "00:45",
    nodeCount: 12,
  },
  {
    id: "w-14",
    title: "AI风格词典：32种风格全演示+实战教程",
    author: "光影学院",
    categories: ["all", "tutorial", "toolbox", "lifestyle"],
    hasWorkflow: true,
    templateKey: "MAGI-2",
    palette: ["#151324", "#3b235c", "#a78bfa"],
    motif: "fantasy",
    duration: "03:40",
    nodeCount: 22,
  },
  {
    id: "w-15",
    title: "《荒野摆渡人》废土机甲预告",
    author: "重工影像",
    categories: ["all", "drama", "game", "hackathon"],
    hasWorkflow: true,
    templateKey: "MAGI-2",
    palette: ["#1c170f", "#4a3b1f", "#eab308"],
    motif: "desert",
    duration: "01:44",
    nodeCount: 15,
  },
  {
    id: "w-16",
    title: "高定香氛 · 液体光影品牌片",
    author: "流光商业",
    categories: ["all", "commercial", "lifestyle", "featured_canvas"],
    hasWorkflow: true,
    templateKey: "smart-edit",
    palette: ["#16101c", "#422048", "#f472b6"],
    motif: "studio",
    duration: "00:38",
    nodeCount: 11,
  },
];

const SERIES_SUFFIXES = [
  { tag: "序章", authorSuffix: "" },
  { tag: "分镜篇", authorSuffix: " · 分镜组" },
  { tag: "3D预演版", authorSuffix: " · 导演台" },
  { tag: "电影调色版", authorSuffix: " · 后期室" },
  { tag: "全流程画布", authorSuffix: " · 工作流" },
];

export const GALLERY_WORKS: GalleryWorkItem[] = Array.from({ length: 72 }, (_, idx) => {
  const base = BASE_GALLERY_WORKS[idx % BASE_GALLERY_WORKS.length];
  const cycle = Math.floor(idx / BASE_GALLERY_WORKS.length);
  if (cycle === 0) return base;
  const s = SERIES_SUFFIXES[cycle % SERIES_SUFFIXES.length];
  return {
    ...base,
    id: `w-ext-${idx + 1}`,
    title: `${base.title} · ${s.tag}`,
    author: `${base.author}${s.authorSuffix}`,
    nodeCount: base.nodeCount + cycle * 2,
  };
});

export const QUICK_TOOLS = [
  {
    key: "MAGI-2",
    label: "MAGI-2",
    subBadge: "独家首发",
    topBadge: "低至12积分/秒",
    icon: "hourglass",
  },
  { key: "wanx3.0", label: "Wan 3.0", icon: "sparkles" },
  { key: "seedance-25-flash", label: "SD 2.5 Flash", icon: "zap" },
  { key: "seedance-25", label: "Seedance 2.5", icon: "film" },
  { key: "video-generate", label: "视频生成", icon: "video" },
  { key: "image-generate", label: "图片生成", icon: "image" },
  { key: "audio-generate", label: "音频生成", icon: "audio" },
  { key: "script", label: "剧本生成", icon: "script" },
  { key: "smart-edit", label: "智能剪辑", icon: "scissors" },
] as const;

export const RECENT_RELEASES = [
  {
    key: "MAGI-2",
    title: "MAGI-2",
    badge: "独家首发·低至12积分/秒",
    badgeTone: "cyan" as const,
    subtitle: "电影级三模态视频模型",
    palette: ["#091322", "#164666", "#09caf5"] as [string, string, string],
  },
  {
    key: "script",
    title: "AI视频创作大师课",
    badge: "",
    badgeTone: "cyan" as const,
    subtitle: "从分镜画布到商业成片全流程",
    palette: ["#10183a", "#263c8c", "#38bdf8"] as [string, string, string],
  },
  {
    key: "3d-box",
    title: "2026 AI电影展 · 作品征集",
    badge: "评审中",
    badgeTone: "red" as const,
    subtitle: "年度AI影视短片竞赛单元",
    palette: ["#1d1229", "#4f2766", "#f472b6"] as [string, string, string],
  },
  {
    key: "seedance-25-flash",
    title: "Seedance 2.5 Flash",
    badge: "模型上新",
    badgeTone: "cyan" as const,
    subtitle: "极速出片 · 低成本批量渲染",
    palette: ["#0b1a1f", "#18464f", "#2dd4bf"] as [string, string, string],
  },
  {
    key: "seedream-5.5",
    title: "Seedream 5.5",
    badge: "模型上新",
    badgeTone: "cyan" as const,
    subtitle: "角色一致性与4K细节飞跃",
    palette: ["#21140e", "#6b381f", "#fb923c"] as [string, string, string],
  },
];
