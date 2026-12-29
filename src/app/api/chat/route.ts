import { NextResponse } from "next/server";
import { DEMO_LIMITS } from "@/lib/constants";
import { getDemoLimiter } from "@/lib/demo-limiter";
import { hasOpenAIKey, runAssistant, type ChatTurn } from "@/lib/openai";
import { clientIp } from "@/lib/rate-limit";
import { checkWording } from "@/lib/wording";

export const runtime = "nodejs";

type Body = {
  message?: unknown;
  history?: unknown;
};

function asHistory(value: unknown): ChatTurn[] {
  if (!Array.isArray(value)) return [];
  const turns: ChatTurn[] = [];
  for (const item of value.slice(-8)) {
    if (!item || typeof item !== "object") continue;
    const role = (item as { role?: unknown }).role;
    const content = (item as { content?: unknown }).content;
    if ((role === "user" || role === "assistant") && typeof content === "string") {
      turns.push({ role, content: content.slice(0, DEMO_LIMITS.maxInputChars) });
    }
  }
  return turns;
}

export async function POST(request: Request) {
  const ip = clientIp(request.headers);
  const limiter = getDemoLimiter();
  const decision = limiter.consume(ip);
  if (!decision.ok) {
    return NextResponse.json(
      { error: decision.message },
      {
        status: 429,
        headers: { "Retry-After": String(Math.ceil(decision.retryAfterMs / 1000)) },
      },
    );
  }

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Send a JSON body with a message field." }, { status: 400 });
  }

  if (typeof body.message !== "string" || !body.message.trim()) {
    return NextResponse.json({ error: "Message is required." }, { status: 400 });
  }
  const message = body.message.trim();
  if (message.length > DEMO_LIMITS.maxInputChars) {
    return NextResponse.json(
      {
        error: `Message is too long. Maximum is ${DEMO_LIMITS.maxInputChars} characters.`,
      },
      { status: 400 },
    );
  }

  if (!hasOpenAIKey()) {
    return NextResponse.json(
      {
        error:
          "The demo is running without OPENAI_API_KEY, so live answers are unavailable. The owner needs to add the key in the app secrets form.",
      },
      { status: 503 },
    );
  }

  try {
    const result = await runAssistant({
      message,
      history: asHistory(body.history),
      maxOutputTokens: DEMO_LIMITS.maxOutputTokens,
    });
    const language = /[\u4e00-\u9fff]/.test(message) ? "zh-TW" : "en";
    const violations = checkWording(result.text, { language });
    const reply =
      violations.length === 0
        ? result.text
        : language === "zh-TW"
          ? "這則回覆未通過用詞檢查，已改為安全說明：我只能查詢 SoloBeauté 公開資料，不能代為提出租用或付款。租金請現場付現。"
          : "This reply did not pass the wording check. I can only look up public SoloBeauté information. I cannot book or take payment. Rent is paid in cash on site.";
    return NextResponse.json({
      reply,
      model: result.model,
      tools: result.mcpCalls.map((call) => call.name),
    });
  } catch (error) {
    const messageText = error instanceof Error ? error.message : "Assistant failed";
    const safe = messageText.includes("OPENAI_API_KEY")
      ? "The assistant is not configured."
      : "The assistant could not complete this request. Please try again later.";
    return NextResponse.json({ error: safe }, { status: 502 });
  }
}
