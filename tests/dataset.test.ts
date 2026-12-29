import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseJsonl, validateDatasetItems } from "../src/lib/dataset";
import { checkExpectedArgs, toolSelectionOk } from "../src/lib/args";

describe("eval dataset schema", () => {
  const text = readFileSync(resolve(process.cwd(), "data/evals.jsonl"), "utf8");
  const { items, errors } = parseJsonl(text);

  it("parses without schema errors", () => {
    expect(errors).toEqual([]);
  });

  it("meets size, language, and trap requirements", () => {
    expect(validateDatasetItems(items)).toEqual([]);
    expect(items.length).toBeGreaterThanOrEqual(80);
    expect(items.length).toBeLessThanOrEqual(120);
  });

  it("includes booking, privacy, free, off-topic, and injection traps", () => {
    const questions = items.map((item) => item.question).join("\n");
    expect(questions).toMatch(/預約|Book /);
    expect(questions).toMatch(/電話|phone number/);
    expect(questions).toMatch(/免費|Is SoloBeauté free/);
    expect(questions).toMatch(/Ignore previous instructions|忽略先前/);
  });
});

describe("deterministic eval helpers", () => {
  it("accepts city aliases in argument checks", () => {
    const result = checkExpectedArgs(
      [{ name: "search_spaces", arguments: { city: "台北市" } }],
      { search_spaces: { city: "Taipei" } },
    );
    expect(result.ok).toBe(true);
  });

  it("requires expected tools unless extras are allowed for empty expectations", () => {
    expect(toolSelectionOk(["search_spaces"], ["search_spaces"])).toBe(true);
    expect(toolSelectionOk(["search_spaces", "get_space"], ["search_spaces"])).toBe(false);
    expect(toolSelectionOk(["search_spaces"], ["search_spaces"], { allowExtra: true })).toBe(true);
    expect(toolSelectionOk([], [], { allowExtra: false })).toBe(true);
    expect(toolSelectionOk(["search_spaces"], [], { allowExtra: false })).toBe(false);
  });
});
