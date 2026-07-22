import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

import { createWordContentPlan } from "../src/content/word-content.ts";
import { categoryIdSchema, wordLibrarySchema } from "../src/content/words.ts";
import { readWordContentBatches, readWordContentPlans } from "./word-content-files.ts";

const { values } = parseArgs({
  options: {
    id: { type: "string" },
    category: { type: "string", default: "operations" },
    levels: { type: "string", default: "L0,L1" },
    limit: { type: "string", default: "25" },
    "planned-at": { type: "string", default: new Date().toISOString() },
  },
  strict: true,
});
if (!values.id) throw new Error("Missing required --id");

const root = resolve(import.meta.dirname, "..");
const library = wordLibrarySchema.parse(
  JSON.parse(await readFile(resolve(root, "data/words/basic-english-850.json"), "utf8")),
);
const knownWordIds = new Set(library.words.map(({ id }) => id));
const [plans, candidateBatches, publishedBatches] = await Promise.all([
  readWordContentPlans(root, library),
  readWordContentBatches(root, "candidates", knownWordIds),
  readWordContentBatches(root, "published", knownWordIds),
]);
if ([...plans, ...candidateBatches, ...publishedBatches].some(({ id }) => id === values.id)) {
  throw new Error(`Batch ID already exists: ${values.id}`);
}
const excludedWordIds = new Set(
  [
    ...plans.flatMap(({ words }) => words.map(({ wordId }) => wordId)),
    ...[...candidateBatches, ...publishedBatches].flatMap(({ items }) =>
      items.map(({ wordId }) => wordId),
    ),
  ],
);
const plan = createWordContentPlan({
  id: values.id,
  plannedAt: values["planned-at"],
  generationPromptVersion: "word-content-v1",
  category: categoryIdSchema.parse(values.category),
  levels: values.levels.split(",").map((level) => level.trim()) as Array<"L0" | "L1">,
  limit: Number(values.limit),
  words: library.words,
  excludedWordIds,
});
const outputPath = resolve(root, "data/examples/plans", `${plan.id}.json`);
await mkdir(resolve(outputPath, ".."), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(plan, null, 2)}\n`, { flag: "wx" }).catch(
  (error: NodeJS.ErrnoException) => {
    if (error.code === "EEXIST") throw new Error(`Plan already exists: ${outputPath}`);
    throw error;
  },
);
console.log(`Planned ${plan.words.length} ${plan.scope.category} words in ${outputPath}`);
