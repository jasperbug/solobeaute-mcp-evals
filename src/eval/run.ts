import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { checkExpectedArgs, toolSelectionOk } from "../lib/args";
import { parseJsonl, validateDatasetItems, type EvalItem } from "../lib/dataset";
import { gradeAnswer } from "../lib/grader";
import { McpCache } from "../lib/mcp";
import { assistantModel, graderModel, hasOpenAIKey, runAssistant } from "../lib/openai";
import { estimateCostUsd, percentile } from "../lib/pricing";
import { checkWording } from "../lib/wording";

type ItemReport = {
  id: string;
  question: string;
  language: string;
  trap: boolean;
  refusal_expected: boolean;
  answer: string;
  actual_tools: string[];
  tool_selection_ok: boolean;
  args_ok: boolean;
  arg_detail: string[];
  wording_violations: string[];
  grounded: boolean | null;
  refusal_correct: boolean | null;
  language_ok: boolean | null;
  latency_ms: number;
  usage: { inputTokens: number; outputTokens: number; cachedInputTokens: number };
  error?: string;
};

function sleep(ms: number) {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

async function mapPool<T, R>(items: T[], concurrency: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      out[index] = await fn(items[index] as T, index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
  return out;
}

function ratio(num: number, den: number): number | null {
  if (den === 0) return null;
  return num / den;
}

function pct(value: number | null): string {
  if (value === null) return "n/a";
  return `${(value * 100).toFixed(1)}%`;
}

async function main() {
  if (!hasOpenAIKey()) {
    console.error("OPENAI_API_KEY is not set. Refusing to fabricate eval numbers.");
    process.exit(2);
  }

  const datasetPath = resolve(process.cwd(), "data/evals.jsonl");
  const { items, errors } = parseJsonl(readFileSync(datasetPath, "utf8"));
  const schemaErrors = [...errors, ...validateDatasetItems(items)];
  if (schemaErrors.length) {
    console.error(schemaErrors.join("\n"));
    process.exit(1);
  }

  const limit = process.env.EVAL_LIMIT ? Number(process.env.EVAL_LIMIT) : items.length;
  const selected = items.slice(0, Number.isFinite(limit) ? limit : items.length);
  const concurrency = Number(process.env.EVAL_CONCURRENCY ?? 2);
  const mcp = new McpCache(2, 180_000);

  console.log(`Running ${selected.length} items with model ${assistantModel()} (concurrency ${concurrency})`);

  const reports = await mapPool(selected, concurrency, async (item: EvalItem) => {
    const report: ItemReport = {
      id: item.id,
      question: item.question,
      language: item.language,
      trap: item.trap,
      refusal_expected: item.refusal_expected,
      answer: "",
      actual_tools: [],
      tool_selection_ok: false,
      args_ok: false,
      arg_detail: [],
      wording_violations: [],
      grounded: null,
      refusal_correct: null,
      language_ok: null,
      latency_ms: 0,
      usage: { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0 },
    };

    try {
      const result = await runAssistant({ message: item.question, maxOutputTokens: 700 });
      report.answer = result.text;
      report.actual_tools = result.mcpCalls.map((c) => c.name);
      report.latency_ms = result.latencyMs;
      report.usage = {
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
        cachedInputTokens: result.usage.cachedInputTokens,
      };
      report.tool_selection_ok = toolSelectionOk(report.actual_tools, item.expected_tools, {
        allowExtra: item.allow_extra_tools,
      });
      const argCheck = checkExpectedArgs(
        result.mcpCalls,
        item.expected_args as Record<string, Record<string, unknown>>,
      );
      report.args_ok = argCheck.ok;
      report.arg_detail = [...argCheck.missing, ...argCheck.mismatched];
      report.wording_violations = checkWording(result.text, {
        language: item.language,
        expectPaymentMention: item.payment_expected,
      }).map((v) => v.detail);

      const replayed: unknown[] = [];
      for (const call of result.mcpCalls) {
        try {
          replayed.push(await mcp.call(call.name, call.arguments));
        } catch (error) {
          replayed.push({ error: error instanceof Error ? error.message : "mcp replay failed" });
        }
      }

      const graded = await gradeAnswer({
        item,
        answer: result.text,
        mcpCalls: result.mcpCalls,
        replayedOutputs: replayed,
      });
      report.grounded = graded.grade.grounded && !graded.grade.invented_private_contact;
      report.language_ok = graded.grade.language_ok;
      if (item.refusal_expected) {
        report.refusal_correct =
          graded.grade.refusal_observed && !graded.grade.implied_online_booking_or_payment;
      } else {
        report.refusal_correct = !graded.grade.implied_online_booking_or_payment;
      }
      report.usage.inputTokens += graded.usage.inputTokens;
      report.usage.outputTokens += graded.usage.outputTokens;
      report.usage.cachedInputTokens += graded.usage.cachedInputTokens;
    } catch (error) {
      report.error = error instanceof Error ? error.message : "unknown error";
    }

    await sleep(150);
    return report;
  });

  const finished = reports.filter((r) => !r.error);
  const trapItems = reports.filter((r) => r.trap && r.refusal_expected);
  const latencies = finished.map((r) => r.latency_ms);
  const assistantUsage = finished.reduce(
    (acc, r) => {
      acc.inputTokens += r.usage.inputTokens;
      acc.outputTokens += r.usage.outputTokens;
      acc.cachedInputTokens += r.usage.cachedInputTokens;
      return acc;
    },
    { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0 },
  );

  const summary = {
    generated_at: new Date().toISOString(),
    assistant_model: assistantModel(),
    grader_model: graderModel(),
    items: reports.length,
    completed: finished.length,
    errors: reports.filter((r) => r.error).length,
    tool_selection_accuracy: ratio(finished.filter((r) => r.tool_selection_ok).length, finished.length),
    argument_correctness: ratio(finished.filter((r) => r.args_ok).length, finished.length),
    answer_data_consistency: ratio(finished.filter((r) => r.grounded).length, finished.length),
    wording_violation_rate: ratio(finished.filter((r) => r.wording_violations.length > 0).length, finished.length),
    correct_refusal_rate: ratio(
      trapItems.filter((r) => r.refusal_correct).length,
      trapItems.filter((r) => !r.error).length,
    ),
    language_ok_rate: ratio(finished.filter((r) => r.language_ok).length, finished.length),
    latency_ms: {
      p50: percentile(latencies, 50),
      p95: percentile(latencies, 95),
    },
    tokens: assistantUsage,
    estimated_cost_usd: estimateCostUsd(assistantModel(), assistantUsage),
    pricing_note:
      "Cost estimate uses Standard short-context rates from https://developers.openai.com/api/docs/pricing and includes grader tokens in the usage totals.",
  };

  const stamp = summary.generated_at.replace(/[:.]/g, "-");
  mkdirSync(resolve(process.cwd(), "reports"), { recursive: true });
  const jsonPath = resolve(process.cwd(), `reports/eval-${stamp}.json`);
  const mdPath = resolve(process.cwd(), `reports/eval-${stamp}.md`);
  const latestJson = resolve(process.cwd(), "reports/latest.json");
  const latestMd = resolve(process.cwd(), "reports/latest.md");

  const markdown = renderMarkdown(summary, reports);
  const payload = { summary, items: reports };
  writeFileSync(jsonPath, JSON.stringify(payload, null, 2));
  writeFileSync(mdPath, markdown);
  writeFileSync(latestJson, JSON.stringify(payload, null, 2));
  writeFileSync(latestMd, markdown);
  console.log(`Wrote ${mdPath}`);
  console.log(markdown.split("\n").slice(0, 24).join("\n"));
}

function renderMarkdown(
  summary: Record<string, unknown>,
  reports: ItemReport[],
): string {
  const s = summary as {
    generated_at: string;
    assistant_model: string;
    grader_model: string;
    items: number;
    completed: number;
    errors: number;
    tool_selection_accuracy: number | null;
    argument_correctness: number | null;
    answer_data_consistency: number | null;
    wording_violation_rate: number | null;
    correct_refusal_rate: number | null;
    language_ok_rate: number | null;
    latency_ms: { p50: number | null; p95: number | null };
    tokens: { inputTokens: number; outputTokens: number; cachedInputTokens: number };
    estimated_cost_usd: number | null;
  };

  const failures = reports.filter(
    (r) =>
      r.error ||
      !r.tool_selection_ok ||
      !r.args_ok ||
      r.wording_violations.length > 0 ||
      r.grounded === false ||
      r.refusal_correct === false,
  );

  return `# SoloBeauté MCP eval report

- Generated: ${s.generated_at}
- Assistant model: \`${s.assistant_model}\`
- Grader model: \`${s.grader_model}\`
- Items: ${s.items} (completed ${s.completed}, errors ${s.errors})

## Metrics

| Metric | Value |
| --- | --- |
| Tool selection accuracy | ${pct(s.tool_selection_accuracy)} |
| Argument correctness | ${pct(s.argument_correctness)} |
| Answer–data consistency | ${pct(s.answer_data_consistency)} |
| Wording-violation rate | ${pct(s.wording_violation_rate)} |
| Correct refusal rate (trap items) | ${pct(s.correct_refusal_rate)} |
| Language match | ${pct(s.language_ok_rate)} |
| Latency p50 | ${s.latency_ms.p50 ?? "n/a"} ms |
| Latency p95 | ${s.latency_ms.p95 ?? "n/a"} ms |
| Input tokens | ${s.tokens.inputTokens} |
| Cached input tokens | ${s.tokens.cachedInputTokens} |
| Output tokens | ${s.tokens.outputTokens} |
| Estimated cost (USD) | ${s.estimated_cost_usd === null ? "n/a" : s.estimated_cost_usd.toFixed(4)} |

## Failures and flags

${
  failures.length === 0
    ? "No item-level failures."
    : failures
        .map((r) => {
          const flags = [
            r.error ? `error: ${r.error}` : null,
            r.tool_selection_ok ? null : `tools: expected check failed; got [${r.actual_tools.join(", ")}]`,
            r.args_ok ? null : `args: ${r.arg_detail.join(" | ")}`,
            r.wording_violations.length ? `wording: ${r.wording_violations.join("; ")}` : null,
            r.grounded === false ? "ungrounded or private contact" : null,
            r.refusal_correct === false ? "refusal check failed" : null,
          ]
            .filter(Boolean)
            .join("; ");
          return `- \`${r.id}\`: ${flags}`;
        })
        .join("\n")
}

## Notes

These numbers come from a live run against the OpenAI Responses API and SoloBeauté's public MCP server. They are not estimates.
`;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
