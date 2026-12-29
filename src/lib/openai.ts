import OpenAI from "openai";
import {
  ALLOWED_MCP_TOOLS,
  DEFAULT_ASSISTANT_MODEL,
  DEFAULT_GRADER_MODEL,
  MCP_SERVER_LABEL,
  MCP_SERVER_URL,
} from "./constants";
import { SYSTEM_PROMPT } from "./prompt";

export type ChatTurn = { role: "user" | "assistant"; content: string };

export type McpCallRecord = {
  name: string;
  arguments: Record<string, unknown>;
  output: unknown;
  error: string | null;
};

export type AssistantResult = {
  text: string;
  model: string;
  latencyMs: number;
  usage: {
    inputTokens: number;
    outputTokens: number;
    cachedInputTokens: number;
    totalTokens: number;
  };
  mcpCalls: McpCallRecord[];
  rawOutputTypes: string[];
};

function requireApiKey(): string {
  const key = process.env.OPENAI_API_KEY;
  if (!key) {
    throw new Error("OPENAI_API_KEY is not set");
  }
  return key;
}

export function assistantModel(): string {
  return process.env.OPENAI_MODEL || DEFAULT_ASSISTANT_MODEL;
}

export function graderModel(): string {
  return process.env.OPENAI_GRADER_MODEL || DEFAULT_GRADER_MODEL;
}

export function hasOpenAIKey(): boolean {
  return Boolean(process.env.OPENAI_API_KEY);
}

function reasoningEffort():
  | "none"
  | "low"
  | "medium"
  | "high"
  | "xhigh"
  | "max" {
  const value = process.env.OPENAI_REASONING_EFFORT ?? "low";
  if (
    value === "none" ||
    value === "low" ||
    value === "medium" ||
    value === "high" ||
    value === "xhigh" ||
    value === "max"
  ) {
    return value;
  }
  return "low";
}

export function createOpenAIClient(): OpenAI {
  return new OpenAI({ apiKey: requireApiKey() });
}

function parseArgs(raw: string | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return { _raw: raw };
  }
  return {};
}

function parseOutput(raw: string | null | undefined): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return raw;
  }
}

export async function runAssistant(options: {
  message: string;
  history?: ChatTurn[];
  maxOutputTokens?: number;
}): Promise<AssistantResult> {
  const client = createOpenAIClient();
  const model = assistantModel();
  const started = Date.now();

  const input: Array<{ role: "user" | "assistant"; content: string }> = [];
  for (const turn of options.history ?? []) {
    input.push({ role: turn.role, content: turn.content });
  }
  input.push({ role: "user", content: options.message });

  const response = await client.responses.create({
    model,
    instructions: SYSTEM_PROMPT,
    input,
    max_output_tokens: options.maxOutputTokens ?? 700,
    reasoning: { effort: reasoningEffort() },
    tools: [
      {
        type: "mcp",
        server_label: MCP_SERVER_LABEL,
        server_description:
          "Public read-only SoloBeauté tools for Taiwan beauty workspaces and professional brand pages.",
        server_url: MCP_SERVER_URL,
        require_approval: "never",
        allowed_tools: [...ALLOWED_MCP_TOOLS],
      },
    ],
  });

  const mcpCalls: McpCallRecord[] = [];
  const rawOutputTypes: string[] = [];
  for (const item of response.output ?? []) {
    rawOutputTypes.push(item.type);
    if (item.type === "mcp_call") {
      mcpCalls.push({
        name: item.name,
        arguments: parseArgs(item.arguments),
        output: parseOutput(item.output),
        error: item.error ? JSON.stringify(item.error) : null,
      });
    }
  }

  const usage = response.usage;
  return {
    text: response.output_text ?? "",
    model,
    latencyMs: Date.now() - started,
    usage: {
      inputTokens: usage?.input_tokens ?? 0,
      outputTokens: usage?.output_tokens ?? 0,
      cachedInputTokens: usage?.input_tokens_details?.cached_tokens ?? 0,
      totalTokens: usage?.total_tokens ?? 0,
    },
    mcpCalls,
    rawOutputTypes,
  };
}
