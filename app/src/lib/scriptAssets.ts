/**
 * 剧本资产提取：从剧本原文的结构化标签中抽出「角色 / 场景 / 法器（道具）」，
 * 并依据剧本里与该实体相关的画面描述拼装生成提示词，供画布一次性建资产节点。
 *
 * 支持的剧本写法（与「剧本分镜拆解」的导入格式一致）：
 *   【镜头3，时长10秒】
 *   [场景画面] 夜／内景／拾遗宗大殿（常态）
 *   [人物] 祝无咎，霍狰
 *   [兵器／法宝] 承霄盘
 *   ① 3秒｜...
 */

export type ScriptAssetType = "character" | "scene" | "prop";

export interface ScriptAsset {
  type: ScriptAssetType;
  /** 实体名（已去掉「夜／内景／」这类前缀） */
  name: string;
  /** 出现的镜头号，如 S01 / S02 */
  shots: string[];
  /** 剧本中与该实体相关的画面语句（作为提示词依据） */
  evidence: string[];
  /** 拼装好的生图提示词 */
  prompt: string;
}

const STYLE_SUFFIX =
  "电影感写实摄影，冷调硬光＋局部暖源，锈铁青灰与赭石配色，金属氧化与粉尘颗粒质感，浅景深，16:9 横构图，高细节，无文字、无水印。";

const BLOCK_RE = /【([^】]{0,40})】/g;
const TAG_SCENE = /\[(?:场景画面|场景|环境)\][:：]?\s*([^\n]+)/;
const TAG_CHAR = /\[(?:人物|角色|出场人物)\][:：]?\s*([^\n]+)/;
const TAG_PROP = /\[(?:兵器／法宝|兵器|法宝|道具|器物)\][:：]?\s*([^\n]+)/;

const PLACEHOLDERS = new Set(["无", "空", "暂无", "没有", "-", "—", "待定", "若干", "n/a", "na"]);

function isPlaceholder(name: string): boolean {
  return PLACEHOLDERS.has(name.trim().toLowerCase());
}

function splitNames(raw: string): string[] {
  return raw
    .replace(/\[[^\]]*\]/g, "")
    .split(/[，,、；;＋+/|]/)
    .map((s) => s.replace(/^\s*(?:人物|角色)[:：]/, "").trim())
    .filter((s) => s.length > 0 && !isPlaceholder(s));
}

function stripScenePrefix(raw: string): string[] {
  return raw
    .split(/[＋+]/)
    .map((seg) => {
      const parts = seg.split(/[／/]/).map((p) => p.trim()).filter(Boolean);
      // 「夜／内景／拾遗宗大殿（常态）」→ 取最后一段作为场景名
      return parts.length > 1 ? parts[parts.length - 1] : seg.trim();
    })
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !isPlaceholder(s));
}

function shotNoOf(header: string, index: number): string {
  const m = header.match(/(?:镜头|分镜|Shot|shot|S)\s*0*(\d{1,3})/);
  const n = m ? Number(m[1]) : index + 1;
  return `S${String(n).padStart(2, "0")}`;
}

/** 从一段镜头正文里挑出与实体相关的句子，作为剧本依据 */
function pickEvidence(body: string, name: string, limit = 3): string[] {
  const sentences = body
    .split(/(?<=[。；;！!？?])|\n/)
    .map((s) => s.replace(/^[①②③④⑤⑥⑦⑧⑨⑩0-9]+[、.．]?\s*/, "").trim())
    .filter((s) => s.length > 6);
  const hits = sentences.filter((s) => s.includes(name));
  return hits.slice(0, limit);
}

function buildPrompt(type: ScriptAssetType, name: string, evidence: string[]): string {
  const basis = evidence.length
    ? `剧本依据：${evidence.join("；")}。`
    : "";
  if (type === "character") {
    return (
      `角色三视图设定卡：${name}。正面／侧面／背面三个视角并排全身站立，同一角色、同一套服装与配饰，比例与身高一致，` +
      `纯浅灰背景，均匀布光，便于后续分镜做角色一致性参考。${basis}` +
      `面容与体态以剧本描述为准，服装材质要有使用痕迹（磨边、锈渍、油汗），不做美颜处理。${STYLE_SUFFIX}`
    );
  }
  if (type === "scene") {
    return (
      `场景设定（无人物空镜）：${name}。${basis}` +
      `要求空间结构清楚、材质磨损可信、主要光源方向明确，画面中不出现主要人物，` +
      `便于后续分镜作为背景一致性参考。${STYLE_SUFFIX}`
    );
  }
  return (
    `法器／道具特写设定：${name}。${basis}` +
    `单一主体居中，干净深色背景，材质、磨损与工艺细节清晰，无人物手持，` +
    `便于后续分镜作为道具一致性参考。${STYLE_SUFFIX}`
  );
}

/**
 * @param text 剧本原文（剧本节点的 synopsis）
 * @param fallbackShots 剧本节点已拆解出的分镜（没有【镜头N】块时用于兜底）
 */
export function parseScriptAssets(
  text: string,
  fallbackShots?: Array<{ shotNo?: string; description?: string }>
): ScriptAsset[] {
  const raw = (text || "").trim();
  if (!raw) return [];

  type Bucket = {
    type: ScriptAssetType;
    name: string;
    shots: Set<string>;
    evidence: string[];
  };
  const buckets = new Map<string, Bucket>();
  const put = (type: ScriptAssetType, name: string, shot: string, evidence: string[]) => {
    const key = `${type}|${name}`;
    const cur = buckets.get(key);
    if (cur) {
      cur.shots.add(shot);
      cur.evidence.push(...evidence);
      return;
    }
    buckets.set(key, { type, name, shots: new Set([shot]), evidence: [...evidence] });
  };

  const headers = [...raw.matchAll(BLOCK_RE)].map((m) => ({
    header: m[1],
    index: (m.index ?? 0) + m[0].length,
  }));

  const parseBlocks = (blocks: Array<{ header: string; body: string }>) => {
    blocks.forEach((b, i) => {
      const shot = shotNoOf(b.header, i);
      const sceneLine = b.body.match(TAG_SCENE)?.[1] || "";
      const charLine = b.body.match(TAG_CHAR)?.[1] || "";
      const propLine = b.body.match(TAG_PROP)?.[1] || "";

      stripScenePrefix(sceneLine).forEach((name) => {
        put("scene", name, shot, pickEvidence(b.body, name.replace(/（.*?）/, "")));
      });
      splitNames(charLine).forEach((name) => {
        put("character", name, shot, pickEvidence(b.body, name));
      });
      splitNames(propLine).forEach((name) => {
        put("prop", name, shot, pickEvidence(b.body, name));
      });
    });
  };

  if (headers.length > 0) {
    const blocks = headers.map((h, i) => ({
      header: h.header,
      body: raw.slice(h.index, i + 1 < headers.length ? headers[i + 1].index : raw.length),
    }));
    parseBlocks(blocks);
  } else if (fallbackShots && fallbackShots.length > 0) {
    // 剧本没有【镜头N】标签时，用已拆解的分镜描述兜底（只靠标签出现的实体名）
    fallbackShots.forEach((s, i) => {
      const body = s.description || "";
      if (!body) return;
      const sceneLine = body.match(TAG_SCENE)?.[1] || "";
      const charLine = body.match(TAG_CHAR)?.[1] || "";
      const propLine = body.match(TAG_PROP)?.[1] || "";
      const shot = s.shotNo || `S${String(i + 1).padStart(2, "0")}`;
      stripScenePrefix(sceneLine).forEach((name) => put("scene", name, shot, []));
      splitNames(charLine).forEach((name) => put("character", name, shot, []));
      splitNames(propLine).forEach((name) => put("prop", name, shot, []));
    });
  }

  const order: Record<ScriptAssetType, number> = { character: 0, scene: 1, prop: 2 };
  return [...buckets.values()]
    .map((b) => ({
      type: b.type,
      name: b.name,
      shots: [...b.shots].sort(),
      evidence: [...new Set(b.evidence)].slice(0, 4),
      prompt: buildPrompt(b.type, b.name, [...new Set(b.evidence)].slice(0, 4)),
    }))
    .sort(
      (a, b) =>
        order[a.type] - order[b.type] ||
        a.shots.length - b.shots.length ||
        a.name.localeCompare(b.name)
    );
}
