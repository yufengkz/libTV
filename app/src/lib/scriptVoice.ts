// 从剧本台词自动拆配音轨：按说话人聚合，按情绪/性别给音色
// 支持的分镜脚本文法：
//   ③ 2秒｜特写｜定镜｜……｜台词：祝无咎（平静·沉稳缓慢）：还在数自己还剩几口气。｜音效：呼吸声
//   台词：霍狰：验过。            ← 无括号
//   台词：无                      ← 跳过

export interface ScriptVoiceTrack {
  speaker: string;
  voicePreset: string;
  /** 按镜头顺序拼接的台词，行间用换行分隔，便于 TTS 自然停顿 */
  text: string;
  lineCount: number;
  /** 出现的镜头号（顺序） */
  shotNos: number[];
}

const SKIP_TEXTS = new Set(["", "无", "（无）", "(无)", "空", "暂无", "-"]);

/** 女性 / 孩童角色名或关键词 → 温柔少女音（小满这类童声也用这条，音色更贴） */
const FEMALE_HINTS = ["桑落", "小满", "姑娘", "少女", "妇人", "夫人", "娘", "嫂", "婆", "母", "姐", "妹"];

/** 威权、压迫感的语气 → 紧张悬疑男声，其余默认磁性电影旁白 */
const AUTHORITY_HINTS = ["威严", "冷漠", "命令", "怒", "厉", "沉声", "一字一顿", "喝"];

const VOICE_NARRATOR = "磁性电影旁白";
const VOICE_FEMALE = "温柔少女音";
const VOICE_AUTHORITY = "紧张悬疑男声";
const VOICE_OPERA = "古风戏腔";

function pickVoice(speaker: string, emotion: string): string {
  const isFemale = FEMALE_HINTS.some((h) => speaker.includes(h));
  if (isFemale) return emotion.includes("戏腔") ? VOICE_OPERA : VOICE_FEMALE;
  if (AUTHORITY_HINTS.some((h) => emotion.includes(h))) return VOICE_AUTHORITY;
  return VOICE_NARRATOR;
}

/** 解析一行台词，返回 { speaker, emotion, text } 或 null */
function parseDialogueSegment(segment: string): { speaker: string; emotion: string; text: string } | null {
  // segment 形如：台词：祝无咎（平静·沉稳缓慢）：还在数自己还剩几口气。
  // 也可能是：台词：桑落：接着。 / 台词：祝无咎（画外）：……
  const body = segment.replace(/^台词[:：]\s*/, "").trim();
  if (!body) return null;

  // 说话人 + 可选（情绪）
  const m = body.match(/^([^（(：:]{1,12})?(?:[（(]([^）)]*)[）)])?\s*[:：]\s*(.*)$/);
  if (!m) return null;
  const rawSpeaker = (m[1] || "").trim();
  const emotion = (m[2] || "").trim();
  const text = (m[3] || "").trim();

  if (!rawSpeaker || SKIP_TEXTS.has(text)) return null;
  if (SKIP_TEXTS.has(rawSpeaker)) return null;
  return { speaker: rawSpeaker, emotion, text };
}

export function parseScriptDialogue(text: string): ScriptVoiceTrack[] {
  const src = (text || "").replace(/\r/g, "");
  const lines = src.split("\n");

  let shotNo = 0;
  const acc = new Map<string, ScriptVoiceTrack & { emotions: string[] }>();

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const shotMatch = line.match(/^【镜头\s*(\d+)/);
    if (shotMatch) {
      shotNo = Number(shotMatch[1]) || shotNo;
      continue;
    }
    if (!line.includes("台词")) continue;

    for (const seg of line.split("｜")) {
      if (!/台词\s*[:：]/.test(seg)) continue;
      const parsed = parseDialogueSegment(seg.trim());
      if (!parsed) continue;

      const key = parsed.speaker;
      const existing = acc.get(key);
      if (existing) {
        existing.text += (existing.text ? "\n" : "") + parsed.text;
        existing.lineCount += 1;
        existing.emotions.push(parsed.emotion);
        if (shotNo && !existing.shotNos.includes(shotNo)) existing.shotNos.push(shotNo);
      } else {
        acc.set(key, {
          speaker: key,
          voicePreset: "",
          text: parsed.text,
          lineCount: 1,
          shotNos: shotNo ? [shotNo] : [],
          emotions: [parsed.emotion],
        });
      }
    }
  }

  return Array.from(acc.values()).map((t) => {
    const emotionBlob = t.emotions.join("·");
    return {
      speaker: t.speaker,
      voicePreset: pickVoice(t.speaker, emotionBlob),
      text: t.text,
      lineCount: t.lineCount,
      shotNos: t.shotNos,
    };
  });
}
