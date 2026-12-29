import { NextResponse } from "next/server";
import { DEMO_LIMITS } from "@/lib/constants";
import { hasOpenAIKey } from "@/lib/openai";

export function GET() {
  return NextResponse.json({
    ok: true,
    assistantConfigured: hasOpenAIKey(),
    limits: DEMO_LIMITS,
  });
}
