import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import { buildWordData } from "../src/content/words.ts";
import { readWordContentBatches, readWordContentPlans } from "./word-content-files.ts";

const root = resolve(import.meta.dirname, "..");
const rawPath = resolve(root, "data/raw/basic-english-850.json");
const outputs = {
  [resolve(root, "data/words/basic-english-850.json")]: "library",
  [resolve(root, "data/reports/coverage-report.json")]: "report",
  [resolve(root, "data/examples/published-word-content.json")]: "publishedWordContent",
} as const;

const rawText = await readFile(rawPath, "utf8");
const sourceSha256 = createHash("sha256").update(rawText).digest("hex");
const rawInput: unknown = JSON.parse(rawText);
const baseData = buildWordData(rawInput, sourceSha256);
const knownWordIds = new Set(baseData.library.words.map(({ id }) => id));

const [plans, candidateBatches, publishedBatches] = await Promise.all([
  readWordContentPlans(root, baseData.library),
  readWordContentBatches(root, "candidates", knownWordIds),
  readWordContentBatches(root, "published", knownWordIds),
]);
const publishedWordIds = publishedBatches.flatMap(({ items }) =>
  items.map(({ wordId }) => wordId),
);
const wordData = buildWordData(rawInput, sourceSha256, {
  exampleWordIds: publishedWordIds,
  exerciseWordIds: publishedWordIds,
});
const data = {
  ...wordData,
  publishedWordContent: {
    schemaVersion: 1,
    wordLibraryVersion: wordData.library.contentVersion,
    items: publishedBatches.flatMap(({ items }) => items),
  },
};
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
  `${checkOnly ? "Validated" : "Built"} ${wordData.library.words.length} words; ` +
    `${wordData.report.dataQuality.cleanedDefinitions.length} definitions cleaned; ` +
    `${plans.flatMap(({ words }) => words).length} planned items; ` +
    `${candidateBatches.flatMap(({ items }) => items).length} candidate items; ` +
    `${publishedWordIds.length} published items; ` +
    `${wordData.report.learningCoverage.examples.missing} published examples still missing.`,
);
