import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";

import {
  validateWordContentBatch,
  validateWordContentPlan,
  type WordContentBatch,
  type WordContentPlan,
} from "../src/content/word-content.ts";
import type { WordLibrary } from "../src/content/words.ts";

function duplicateValues(values: string[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) duplicates.add(value);
    seen.add(value);
  }
  return [...duplicates];
}

export async function readWordContentBatches(
  root: string,
  directory: "candidates" | "published",
  knownWordIds: ReadonlySet<string>,
): Promise<WordContentBatch[]> {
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
  const duplicateBatchIds = duplicateValues(batches.map(({ id }) => id));
  if (duplicateBatchIds.length > 0) {
    throw new Error(`Duplicate ${directory} batch IDs: ${duplicateBatchIds.join(", ")}`);
  }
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
  if (duplicateValues(fingerprints).length > 0) {
    throw new Error(`Duplicate exercise fingerprints across ${directory} batches`);
  }
  return batches;
}

export async function readWordContentPlans(
  root: string,
  library: WordLibrary,
): Promise<WordContentPlan[]> {
  const path = resolve(root, "data/examples/plans");
  const files = await readdir(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const plans = await Promise.all(files.filter((file) => file.endsWith(".json")).sort().map(
    async (file) => validateWordContentPlan(
      JSON.parse(await readFile(resolve(path, file), "utf8")),
      library,
    ),
  ));
  const duplicatePlanIds = duplicateValues(plans.map(({ id }) => id));
  if (duplicatePlanIds.length > 0) {
    throw new Error(`Duplicate plan IDs: ${duplicatePlanIds.join(", ")}`);
  }
  const wordIds = plans.flatMap(({ words }) => words.map(({ wordId }) => wordId));
  const duplicateWordIds = duplicateValues(wordIds);
  if (duplicateWordIds.length > 0) {
    throw new Error(`Duplicate words across plans: ${duplicateWordIds.join(", ")}`);
  }
  return plans;
}
