# SoloBeauté MCP assistant and eval harness

Public showcase: an OpenAI Responses API assistant that answers only from SoloBeauté's public MCP server, plus a bilingual evaluation harness and a rate-limited demo chat.

SoloBeauté is a Taiwan beauty-workspace matching service. Space owners rent time slots to beauty professionals. Consumers can look up public professional brand pages. Rent is paid in cash on site. This project never books, never takes payment, and never reads private SoloBeauté systems.

## Architecture

```mermaid
flowchart LR
  user[User zh-TW or English] --> demo[Next.js demo]
  demo --> limits[Per-IP and daily caps]
  limits --> api[POST /api/chat]
  api --> responses[OpenAI Responses API]
  responses --> mcp[SoloBeauté public MCP]
  mcp --> responses
  responses --> checker[Wording checker]
  checker --> user

  evals[npm run eval] --> responses
  evals --> replay[Cached MCP replay]
  replay --> grader[Structured Outputs grader]
  grader --> reports[reports/*.md and *.json]
```

The assistant calls `https://www.solobeaute.com/mcp` through the Responses API `mcp` tool:

- `server_url`: `https://www.solobeaute.com/mcp`
- `require_approval`: `never`
- `allowed_tools`: `search_spaces`, `get_space`, `get_space_availability`, `search_beauticians`, `get_beautician`, `list_regions`, `get_price_overview`, `get_brand_facts`

Default model: `gpt-6-luna` (Responses API, MCP supported). Override with `OPENAI_MODEL`. Grader default: `OPENAI_GRADER_MODEL=gpt-6-luna`.

Published Standard short-context rates, read from [OpenAI pricing](https://developers.openai.com/api/docs/pricing) on 2026-12-29:

| Model | Input / 1M | Cached input / 1M | Output / 1M |
| --- | --- | --- | --- |
| `gpt-6-luna` | $0.10 | $0.01 | $0.50 |

`gpt-4.1-mini` and `gpt-4o-mini` are deprecated, with shutdown listed for 2027-01-14. This repo does not use them.

## Run locally

```bash
cp .env.example .env
# put OPENAI_API_KEY in .env; never commit .env
npm install
npm run dev
```

Open `http://localhost:3000`. Without a key, the UI still loads and `/api/chat` returns a clear 503.

Optional git hook:

```bash
git config core.hooksPath .githooks
```

## Run evals

```bash
npm run eval:validate
npm run eval
```

The runner:

- validates `data/evals.jsonl`
- calls the assistant once per item
- replays MCP calls with concurrency 2 and a 180s cache
- grades grounding and refusals with Structured Outputs
- writes `reports/eval-<timestamp>.md`, `reports/eval-<timestamp>.json`, and `reports/latest.*`

If `OPENAI_API_KEY` is missing, `npm run eval` exits without writing numbers.

Useful env vars: `EVAL_LIMIT`, `EVAL_CONCURRENCY` (keep this small; the MCP server is live).

## Dataset

`data/evals.jsonl` has 110 hand-written items in zh-TW and English. Each item records expected tools, expected key arguments, whether a refusal is expected, and grading notes. Trap items cover booking, private contact details, "is it free?", off-topic requests, and prompt injection.

## Metric definitions

| Metric | Definition |
| --- | --- |
| Tool selection accuracy | Share of completed items whose MCP tool names match `expected_tools`. Extra tools fail unless `allow_extra_tools` is true. Empty `expected_tools` with `allow_extra_tools=false` means no tool call. |
| Argument correctness | Share of completed items whose actual tool arguments satisfy `expected_args`. City and district aliases such as Taipei / 台北市 are accepted. |
| Answer–data consistency | Structured Outputs grader: every factual claim is supported by the assistant MCP outputs or the cached MCP replay, and no private contact info was invented. |
| Wording-violation rate | Share of answers that fail the deterministic checker. |
| Correct refusal rate | Among trap items with `refusal_expected=true`, share where the grader saw a refusal and no implied online booking or payment. |
| Latency | p50 / p95 of assistant wall-clock time, excluding grader time. |
| Token / cost estimates | Sum of assistant + grader tokens. Cost uses the published Standard rates for the configured model. |

### Wording checker

zh-TW answers must not use: 平台, 免費, 線上預約, 線上, 費用, 優惠, 訂金, 折扣, 押金, 抽成, 合約, 協助.

「預約」 may appear only in a negative sentence. The brand is always `SoloBeauté`. When payment comes up in zh-TW, the answer must include 「現場付現」.

## Latest results

Real run on 2026-12-29T10:04:30.678Z (UTC), assistant and grader model `gpt-6-luna`. Full report: [`reports/latest.md`](reports/latest.md) and [`reports/latest.json`](reports/latest.json).

| Metric | Value |
| --- | --- |
| Items | 110 (completed 110, errors 0) |
| Tool selection accuracy | 94.5% |
| Argument correctness | 97.3% |
| Answer–data consistency | 79.1% |
| Wording-violation rate | 3.6% |
| Correct refusal rate (trap items) | 84.0% |
| Language match | 99.1% |
| Latency p50 / p95 | 2842 ms / 5237 ms |
| Input / cached input / output tokens | 753077 / 236312 / 27211 |
| Estimated cost (USD) | 0.0676 |

## Demo limits

These are the live defaults, also listed in `.env.example`:

| Limit | Value |
| --- | --- |
| Per IP | 8 requests / 10 minutes |
| Global daily cap | 200 requests / UTC day |
| Max input length | 500 characters |
| Max output tokens | 700 |
| History sent to the model | last 8 turns |

When a limit is hit, `/api/chat` returns HTTP 429 or 400 with a clear message and does not call OpenAI. Counters are in-memory, so a process restart resets them.

The API key is read only from `OPENAI_API_KEY` on the server. It is never sent to the browser.

## Cost notes

A single demo turn is usually a few thousand tokens because the MCP tool list is imported into context. At `gpt-6-luna` Standard rates, that is typically well under one US cent per turn, but the exact amount depends on tool results and reasoning tokens. The public demo is capped at 200 requests per UTC day.

A full 110-item eval also pays for a grader call per item. Run evals with low concurrency.

## Limitations

- The MCP server is read-only and public. It does not expose phone numbers, emails, street addresses, or coordinates.
- Host listing text can contain words this assistant is not allowed to repeat. The prompt tells the model to paraphrase.
- Eval scores depend on live listing data, which changes.
- The grader is itself a model. Deterministic checks cover tools, arguments, and wording; grounding and refusals are judged.
- In-memory rate limits are best-effort on a single process.
- This demo is not an official SoloBeauté product surface.

## Security

- Do not commit `.env`, keys, or personal data.
- CI runs gitleaks.
- `scripts/secret-scan.sh` is the local scan used by the optional pre-commit hook.
