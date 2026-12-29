import { MODEL_PRICING_USD_PER_MTOK } from "./constants";

export type TokenUsage = {
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
};

export function estimateCostUsd(model: string, usage: TokenUsage): number | null {
  const rates = MODEL_PRICING_USD_PER_MTOK[model];
  if (!rates) return null;
  const uncached = Math.max(0, usage.inputTokens - usage.cachedInputTokens);
  return (
    (uncached * rates.input +
      usage.cachedInputTokens * rates.cachedInput +
      usage.outputTokens * rates.output) /
    1_000_000
  );
}

export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx] ?? null;
}
