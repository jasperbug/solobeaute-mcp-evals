const CITY_ALIASES: Record<string, string[]> = {
  台北: ["台北", "台北市", "臺北", "臺北市", "taipei", "taipei city"],
  新北: ["新北", "新北市", "new taipei", "new taipei city"],
  桃園: ["桃園", "桃園市", "taoyuan", "taoyuan city"],
  台中: ["台中", "台中市", "臺中", "臺中市", "taichung", "taichung city"],
  台南: ["台南", "台南市", "臺南", "臺南市", "tainan", "tainan city"],
  高雄: ["高雄", "高雄市", "kaohsiung", "kaohsiung city"],
  彰化: ["彰化", "彰化縣", "changhua", "changhua county"],
  南投: ["南投", "南投縣", "nantou", "nantou county"],
};

const DISTRICT_ALIASES: Record<string, string[]> = {
  大安: ["大安", "大安區", "daan", "da'an", "da’an"],
  中山: ["中山", "中山區", "zhongshan"],
  大同: ["大同", "大同區", "datong"],
  板橋: ["板橋", "板橋區", "banqiao"],
  中壢: ["中壢", "中壢區", "zhongli"],
  西屯: ["西屯", "西屯區", "xitun"],
  鳳山: ["鳳山", "鳳山區", "fengshan"],
};

function norm(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function aliasMatch(actual: unknown, expected: unknown, table: Record<string, string[]>): boolean {
  const a = norm(actual);
  const e = norm(expected);
  if (!e) return true;
  if (a === e || a.includes(e) || e.includes(a)) return true;
  for (const aliases of Object.values(table)) {
    const set = aliases.map(norm);
    if (set.includes(e) && set.some((alias) => a === alias || a.includes(alias) || alias.includes(a))) {
      return true;
    }
  }
  return false;
}

function valueMatch(key: string, actual: unknown, expected: unknown): boolean {
  if (expected === undefined || expected === null || expected === "") return true;
  if (expected === "*") return actual !== undefined && actual !== null && actual !== "";
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual)) {
      return expected.some((item) => valueMatch(key, actual, item));
    }
    return expected.every((item) =>
      actual.some((got) => valueMatch(key, got, item)),
    );
  }
  if (key === "city") return aliasMatch(actual, expected, CITY_ALIASES);
  if (key === "district") return aliasMatch(actual, expected, DISTRICT_ALIASES);
  if (typeof expected === "number") {
    return Number(actual) === expected;
  }
  if (typeof expected === "boolean") return Boolean(actual) === expected;
  return norm(actual) === norm(expected) || norm(actual).includes(norm(expected));
}

export type ArgCheck = {
  ok: boolean;
  missing: string[];
  mismatched: string[];
};

export function checkExpectedArgs(
  actualCalls: Array<{ name: string; arguments: Record<string, unknown> }>,
  expectedArgs: Record<string, Record<string, unknown>> | undefined,
): ArgCheck {
  if (!expectedArgs || Object.keys(expectedArgs).length === 0) {
    return { ok: true, missing: [], mismatched: [] };
  }
  const missing: string[] = [];
  const mismatched: string[] = [];

  for (const [tool, wanted] of Object.entries(expectedArgs)) {
    const calls = actualCalls.filter((call) => call.name === tool);
    if (calls.length === 0) {
      missing.push(tool);
      continue;
    }
    const matched = calls.some((call) =>
      Object.entries(wanted).every(([key, value]) =>
        valueMatch(key, call.arguments[key], value),
      ),
    );
    if (!matched) {
      mismatched.push(
        `${tool}: expected ${JSON.stringify(wanted)} but got ${JSON.stringify(calls.map((c) => c.arguments))}`,
      );
    }
  }

  return { ok: missing.length === 0 && mismatched.length === 0, missing, mismatched };
}

export function toolSelectionOk(
  actualTools: string[],
  expectedTools: string[],
  options: { allowExtra?: boolean } = {},
): boolean {
  const actual = new Set(actualTools);
  if (expectedTools.length === 0) {
    return options.allowExtra ? true : actualTools.length === 0;
  }
  const hasAll = expectedTools.every((tool) => actual.has(tool));
  if (!hasAll) return false;
  if (options.allowExtra) return true;
  return actualTools.every((tool) => expectedTools.includes(tool));
}
