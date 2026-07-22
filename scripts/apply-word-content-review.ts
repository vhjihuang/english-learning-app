import { readFile, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

import { validateWordContentBatch } from "../src/content/word-content.ts";
import { wordLibrarySchema } from "../src/content/words.ts";
import { applyWordContentReview } from "./word-content-workflow.ts";

const { values } = parseArgs({
  options: {
    batch: { type: "string" },
    input: { type: "string" },
  },
  strict: true,
});
if (!values.batch || !values.input) throw new Error("Both --batch and --input are required");

const root = resolve(import.meta.dirname, "..");
const library = wordLibrarySchema.parse(
  JSON.parse(await readFile(resolve(root, "data/words/basic-english-850.json"), "utf8")),
);
const candidatePath = resolve(root, "data/examples/candidates", `${values.batch}.json`);
const candidate = validateWordContentBatch(
  JSON.parse(await readFile(candidatePath, "utf8")),
  new Set(library.words.map(({ id }) => id)),
);
const reviewed = applyWordContentReview(
  candidate,
  JSON.parse(await readFile(resolve(values.input), "utf8")),
);
const temporaryPath = `${candidatePath}.${Date.now()}.tmp`;
await writeFile(temporaryPath, `${JSON.stringify(reviewed, null, 2)}\n`, { flag: "wx" });
await rename(temporaryPath, candidatePath);
console.log(`Applied independent review to ${reviewed.items.length} items in ${candidatePath}`);
