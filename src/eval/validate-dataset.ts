import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseJsonl, validateDatasetItems } from "../lib/dataset";

const path = resolve(process.cwd(), "data/evals.jsonl");
const { items, errors } = parseJsonl(readFileSync(path, "utf8"));
const more = validateDatasetItems(items);
const all = [...errors, ...more];
if (all.length) {
  console.error(all.join("\n"));
  process.exit(1);
}
console.log(`Dataset OK: ${items.length} items`);
