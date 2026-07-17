import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import { buildWordData } from "../src/content/words.ts";

const root = resolve(import.meta.dirname, "..");
const rawPath = resolve(root, "data/raw/basic-english-850.json");
const outputs = {
  [resolve(root, "data/words/basic-english-850.json")]: "library",
  [resolve(root, "data/reports/coverage-report.json")]: "report",
} as const;

const rawText = await readFile(rawPath, "utf8");
const sourceSha256 = createHash("sha256").update(rawText).digest("hex");
const data = buildWordData(JSON.parse(rawText), sourceSha256);
const checkOnly = process.argv.includes("--check");

for (const [path, key] of Object.entries(outputs)) {
  const expected = `${JSON.stringify(data[key], null, 2)}\n`;
  if (checkOnly) {
    const actual = await readFile(path, "utf8").catch(() => "");
    if (actual !== expected) throw new Error(`${path} is missing or out of date`);
  } else {
    await mkdir(resolve(path, ".."), { recursive: true });
    await writeFile(path, expected);
  }
}

console.log(
  `${checkOnly ? "Validated" : "Built"} ${data.library.words.length} words; ` +
    `${data.report.dataQuality.cleanedDefinitions.length} definitions cleaned; ` +
    `${data.report.learningCoverage.examples.missing} examples still missing.`,
);
