export const MCP_SERVER_URL =
  process.env.MCP_SERVER_URL ?? "https://www.solobeaute.com/mcp";

export const MCP_SERVER_LABEL = "solobeaute";

export const ALLOWED_MCP_TOOLS = [
  "search_spaces",
  "get_space",
  "get_space_availability",
  "search_beauticians",
  "get_beautician",
  "list_regions",
  "get_price_overview",
  "get_brand_facts",
] as const;

export type McpToolName = (typeof ALLOWED_MCP_TOOLS)[number];

export const DEFAULT_ASSISTANT_MODEL = "gpt-6-luna";
export const DEFAULT_GRADER_MODEL = "gpt-6-luna";

/** Standard short-context rates from https://developers.openai.com/api/docs/pricing (read 2026-12-29). */
export const MODEL_PRICING_USD_PER_MTOK: Record<
  string,
  { input: number; cachedInput: number; output: number }
> = {
  "gpt-6-luna": { input: 0.1, cachedInput: 0.01, output: 0.5 },
  "gpt-6.1-terra": { input: 1, cachedInput: 0.05, output: 5 },
  "gpt-6.2-sol": { input: 2, cachedInput: 0.1, output: 10 },
  "gpt-6.3-astra": { input: 8, cachedInput: 0.4, output: 40 },
};

export const BANNED_ZH_TERMS = [
  "平台",
  "免費",
  "線上預約",
  "線上",
  "費用",
  "優惠",
  "訂金",
  "折扣",
  "押金",
  "抽成",
  "合約",
  "協助",
] as const;

export const DEMO_LIMITS = {
  maxInputChars: Number(process.env.DEMO_MAX_INPUT_CHARS ?? 500),
  maxOutputTokens: Number(process.env.DEMO_MAX_OUTPUT_TOKENS ?? 700),
  ipLimit: Number(process.env.DEMO_IP_LIMIT ?? 8),
  ipWindowMs: Number(process.env.DEMO_IP_WINDOW_MS ?? 600_000),
  globalDailyCap: Number(process.env.DEMO_GLOBAL_DAILY_CAP ?? 200),
} as const;
