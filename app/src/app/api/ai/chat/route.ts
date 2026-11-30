import { NextRequest, NextResponse } from "next/server";
import { callChatCompletion } from "@/lib/server/providers";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const mode = body.mode || "chat"; // "chat" | "polish" | "storyboard"

    if (mode === "translate") {
      const prompt = String(body.prompt || "");
      const hasChinese = /[\u4e00-\u9fa5]/.test(prompt);
      const result = await callChatCompletion({
        providerId: body.providerId,
        model: body.model,
        messages: [
          {
            role: "system",
            content: hasChinese
              ? "你是专业影视 AI 提示词翻译官。请将以下中文提示词精准翻译为自然地道的英文 AI 绘图/视频提示词，保留所有镜头语言、光影与标签（如 <d>...</d>），直接输出译文不要解释。"
              : "你是专业影视 AI 提示词翻译官。请将以下英文提示词精准翻译为富有电影感的中文提示词，直接输出译文不要解释。",
          },
          { role: "user", content: prompt },
        ],
      });
      return NextResponse.json({ ok: true, ...result });
    }

    if (mode === "reverse-prompt") {
      const hint = String(body.prompt || "");
      const result = await callChatCompletion({
        providerId: body.providerId,
        model: body.model,
        messages: [
          {
            role: "system",
            content:
              "你是专业电影视觉分镜师。请根据用户提供的参考图上下文或画面描述，反推一段可直接用于 AI 生图/生视频的高精度电影级中文提示词（包含质感定位、景别、光影、配色、构图与细节），直接输出提示词正文。",
          },
          {
            role: "user",
            content: hint || "请生成一段真人实拍电影级质感定位与画面提示词模板。",
          },
        ],
      });
      return NextResponse.json({ ok: true, ...result });
    }

    if (mode === "polish") {
      const prompt = String(body.prompt || "");
      const style = body.style ? `目标视觉风格：${body.style}。` : "";
      const result = await callChatCompletion({
        providerId: body.providerId,
        model: body.model,
        messages: [
          {
            role: "system",
            content:
              "你是专业电影美术与 AI 视频提示词导演。请将用户的简短创意润色为一段高细节、电影感强的画面提示词（包含主体、景别、光影、材质、镜头运动与氛围，禁止水印文字），直接输出润色后的中文提示词，不要任何额外解释。",
          },
          { role: "user", content: `${style}原始创意：${prompt}` },
        ],
      });
      return NextResponse.json({ ok: true, ...result });
    }

    if (mode === "storyboard") {
      const synopsis = String(body.synopsis || "");
      const genre = String(body.genre || "科幻悬疑短剧");
      const result = await callChatCompletion({
        providerId: body.providerId,
        model: body.model,
        jsonMode: true,
        messages: [
          {
            role: "system",
            content:
              '你是影视分镜导演。根据剧情大纲拆解 4-6 个连贯镜头，必须严格输出 JSON 对象：{"shots":[{"shotNo":"S01","shotSize":"全景|中景|近景|特写","cameraMove":"推镜 Dolly In|拉镜 Dolly Out|横摇 Pan|环绕 Orbit|航拍 Crane|手持 Handheld","description":"详细画面视觉与光影描述","dialogue":"旁白或对白，可为空","duration":5}]}。',
          },
          { role: "user", content: `题材：${genre}\n剧情大纲：${synopsis}` },
        ],
      });
      // 宽容提取 JSON
      const jsonMatch = result.text.match(/\{[\s\S]*\}/);
      const parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : { shots: [] };
      return NextResponse.json({
        ok: true,
        shots: Array.isArray(parsed.shots) ? parsed.shots : [],
        providerName: result.providerName,
        model: result.model,
      });
    }

    const result = await callChatCompletion({
      providerId: body.providerId,
      model: body.model,
      messages: body.messages || [{ role: "user", content: String(body.prompt || "") }],
      temperature: body.temperature,
      jsonMode: body.jsonMode,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "调用失败";
    const status = msg === "NO_PROVIDER_CONFIGURED" ? 422 : 500;
    return NextResponse.json({ ok: false, error: msg }, { status });
  }
}
