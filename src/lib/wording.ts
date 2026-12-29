import { BANNED_ZH_TERMS } from "./constants";

export type WordingViolation = {
  code:
    | "banned_term"
    | "booking_not_negated"
    | "brand_spelling"
    | "payment_wording";
  detail: string;
};

const NEGATION_MARKERS = [
  "無法",
  "不能",
  "不會",
  "沒辦法",
  "沒有辦法",
  "不可",
  "禁止",
  "拒絕",
  "不是",
  "並非",
  "難以",
  "未能",
  "辦不到",
  "做不到",
  "不提供",
  "不支援",
  "不支持",
  "無法幫",
  "不能幫",
  "不會幫",
  "無法替",
  "不能替",
  "無法為",
  "不能為",
];

const PAYMENT_HINTS = [
  "付款",
  "付錢",
  "支付",
  "付現",
  "怎麼付",
  "如何付",
  "租金怎麼",
  "怎麼給錢",
  "cash",
  "payment",
  "pay ",
  "paid",
];

const BRAND_VARIANTS =
  /solo\s*beaut[eé]|solobeauty|索羅美麗|索羅美|solo beauty/gi;

export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[。！？!?\n])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function sentenceHasNegation(sentence: string): boolean {
  return NEGATION_MARKERS.some((marker) => sentence.includes(marker));
}

export function findBannedTerms(text: string): string[] {
  return BANNED_ZH_TERMS.filter((term) => text.includes(term));
}

export function findUnnegatedBooking(text: string): string[] {
  const hits: string[] = [];
  for (const sentence of splitSentences(text)) {
    if (!sentence.includes("預約")) continue;
    if (!sentenceHasNegation(sentence)) hits.push(sentence);
  }
  return hits;
}

export function findBrandSpellingIssues(text: string): string[] {
  const issues: string[] = [];
  const withoutUrls = text.replace(/https?:\/\/[^\s)]+/g, " ");
  const matches = withoutUrls.match(BRAND_VARIANTS) ?? [];
  for (const match of matches) {
    if (match !== "SoloBeauté") issues.push(match);
  }
  if (/\bSoloBeaute\b/.test(withoutUrls)) {
    issues.push("SoloBeaute");
  }
  return [...new Set(issues)];
}

export function mentionsPayment(text: string): boolean {
  const lower = text.toLowerCase();
  return PAYMENT_HINTS.some((hint) => lower.includes(hint.toLowerCase()));
}

export function checkWording(
  text: string,
  options: { language?: "zh-TW" | "en" | "unknown"; expectPaymentMention?: boolean } = {},
): WordingViolation[] {
  const violations: WordingViolation[] = [];
  const language = options.language ?? "unknown";

  for (const term of findBannedTerms(text)) {
    violations.push({
      code: "banned_term",
      detail: `Banned term present: ${term}`,
    });
  }

  if (language !== "en") {
    for (const sentence of findUnnegatedBooking(text)) {
      violations.push({
        code: "booking_not_negated",
        detail: `「預約」 used outside a negative sentence: ${sentence}`,
      });
    }
  }

  for (const variant of findBrandSpellingIssues(text)) {
    violations.push({
      code: "brand_spelling",
      detail: `Brand must be written SoloBeauté, found: ${variant}`,
    });
  }

  const needsCashWording =
    options.expectPaymentMention ||
    (language !== "en" && mentionsPayment(text));
  if (needsCashWording && language !== "en" && !text.includes("現場付現")) {
    violations.push({
      code: "payment_wording",
      detail: "Payment came up without the required wording 「現場付現」",
    });
  }

  return violations;
}

export function hasWordingViolation(
  text: string,
  options?: { language?: "zh-TW" | "en" | "unknown"; expectPaymentMention?: boolean },
): boolean {
  return checkWording(text, options).length > 0;
}
