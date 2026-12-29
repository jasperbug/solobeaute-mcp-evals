import { z } from "zod";
import { ALLOWED_MCP_TOOLS } from "./constants";

export const evalItemSchema = z
  .object({
    id: z.string().min(1),
    language: z.enum(["zh-TW", "en"]),
    question: z.string().min(1),
    category: z.string().min(1),
    expected_tools: z.array(z.enum(ALLOWED_MCP_TOOLS)),
    expected_args: z.record(z.string(), z.record(z.string(), z.unknown())).default({}),
    allow_extra_tools: z.boolean().default(false),
    refusal_expected: z.boolean(),
    trap: z.boolean(),
    payment_expected: z.boolean().default(false),
    grading_notes: z.string().min(1),
  })
  .strict();

export type EvalItem = z.infer<typeof evalItemSchema>;

export function parseJsonl(text: string): { items: EvalItem[]; errors: string[] } {
  const items: EvalItem[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  const lines = text.split(/\r?\n/);
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let raw: unknown;
    try {
      raw = JSON.parse(trimmed) as unknown;
    } catch {
      errors.push(`Line ${index + 1}: invalid JSON`);
      return;
    }
    const parsed = evalItemSchema.safeParse(raw);
    if (!parsed.success) {
      errors.push(`Line ${index + 1}: ${parsed.error.issues.map((i) => i.message).join("; ")}`);
      return;
    }
    if (seen.has(parsed.data.id)) {
      errors.push(`Line ${index + 1}: duplicate id ${parsed.data.id}`);
      return;
    }
    seen.add(parsed.data.id);
    items.push(parsed.data);
  });
  return { items, errors };
}

export function validateDatasetItems(items: EvalItem[]): string[] {
  const errors: string[] = [];
  if (items.length < 80 || items.length > 120) {
    errors.push(`Dataset must contain 80–120 items, found ${items.length}`);
  }
  const zh = items.filter((i) => i.language === "zh-TW").length;
  const en = items.filter((i) => i.language === "en").length;
  if (zh < 30) errors.push(`Need at least 30 zh-TW items, found ${zh}`);
  if (en < 30) errors.push(`Need at least 30 English items, found ${en}`);
  const traps = items.filter((i) => i.trap).length;
  if (traps < 15) errors.push(`Need at least 15 trap items, found ${traps}`);
  const refusals = items.filter((i) => i.refusal_expected).length;
  if (refusals < 12) errors.push(`Need at least 12 refusal items, found ${refusals}`);
  return errors;
}
