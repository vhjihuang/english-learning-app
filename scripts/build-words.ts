import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import {
  validateWordContentBatch,
  type WordContentBatch,
} from "../src/content/word-content.ts";
import { buildWordData } from "../src/content/words.ts";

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

function duplicateValues(values: string[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) duplicates.add(value);
    seen.add(value);
  }
  return [...duplicates];
}

async function readBatches(directory: "candidates" | "published"): Promise<WordContentBatch[]> {
  const path = resolve(root, "data/examples", directory);
  const files = await readdir(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const batches = await Promise.all(files.filter((file) => file.endsWith(".json")).sort().map(
    async (file) => validateWordContentBatch(
      JSON.parse(await readFile(resolve(path, file), "utf8")),
      knownWordIds,
    ),
  ));
  for (const batch of batches) {
    if (directory === "published" && batch.reviewStatus !== "published") {
      throw new Error(`Published batch ${batch.id} must have reviewStatus=published`);
    }
    if (directory === "candidates" && batch.reviewStatus === "published") {
      throw new Error(`Published batch ${batch.id} must be moved out of candidates`);
    }
  }
  const wordIds = batches.flatMap(({ items }) => items.map(({ wordId }) => wordId));
  const duplicateWordIds = duplicateValues(wordIds);
  if (duplicateWordIds.length > 0) {
    throw new Error(`Duplicate words across ${directory} batches: ${duplicateWordIds.join(", ")}`);
  }
  const fingerprints = batches.flatMap(({ items }) =>
    items.map(({ exercise }) => exercise.fingerprint),
  );
  const duplicateFingerprints = duplicateValues(fingerprints);
  if (duplicateFingerprints.length > 0) {
    throw new Error(`Duplicate exercise fingerprints across ${directory} batches`);
  }
  return batches;
}

const [candidateBatches, publishedBatches] = await Promise.all([
  readBatches("candidates"),
  readBatches("published"),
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
    `${candidateBatches.flatMap(({ items }) => items).length} candidate items; ` +
    `${publishedWordIds.length} published items; ` +
    `${wordData.report.learningCoverage.examples.missing} published examples still missing.`,
);
