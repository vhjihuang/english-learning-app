import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

import {
  validateWordContentBatch,
  validateWordContentPlan,
} from "../src/content/word-content.ts";
import { wordLibrarySchema } from "../src/content/words.ts";
import {
  generateWordContentWithOllama,
  reviewWordContentWithOllama,
} from "./ollama-word-content.ts";

const { values } = parseArgs({
  options: {
    task: { type: "string" },
    plan: { type: "string" },
    batch: { type: "string" },
    model: { type: "string" },
    output: { type: "string" },
    url: { type: "string", default: "http://127.0.0.1:11434" },
    timeout: { type: "string", default: "300000" },
    "chunk-size": { type: "string", default: "5" },
  },
  strict: true,
});
if (!values.model || !values.output) throw new Error("Both --model and --output are required");
const timeoutMs = Number(values.timeout);
if (!Number.isInteger(timeoutMs) || timeoutMs < 1) throw new Error("--timeout must be a positive integer");
const chunkSize = Number(values["chunk-size"]);

const root = resolve(import.meta.dirname, "..");
const library = wordLibrarySchema.parse(
  JSON.parse(await readFile(resolve(root, "data/words/basic-english-850.json"), "utf8")),
);
const now = new Date().toISOString();
let result: unknown;
if (values.task === "generate" && values.plan && !values.batch) {
  const plan = validateWordContentPlan(
    JSON.parse(await readFile(resolve(root, "data/examples/plans", `${values.plan}.json`), "utf8")),
    library,
  );
  result = await generateWordContentWithOllama({
    plan,
    model: values.model,
    generatedAt: now,
    baseUrl: values.url,
    timeoutMs,
    chunkSize,
  });
} else if (values.task === "review" && values.batch && !values.plan) {
  const batch = validateWordContentBatch(
    JSON.parse(await readFile(
      resolve(root, "data/examples/candidates", `${values.batch}.json`),
      "utf8",
    )),
    new Set(library.words.map(({ id }) => id)),
  );
  result = await reviewWordContentWithOllama({
    batch,
    library,
    model: values.model,
    reviewedAt: now,
    baseUrl: values.url,
    timeoutMs,
    chunkSize,
  });
} else {
  throw new Error("Use --task generate with --plan, or --task review with --batch");
}

const outputPath = resolve(values.output);
await mkdir(resolve(outputPath, ".."), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(result, null, 2)}\n`, { flag: "wx" }).catch(
  (error: NodeJS.ErrnoException) => {
    if (error.code === "EEXIST") throw new Error(`Output already exists: ${outputPath}`);
    throw error;
  },
);
console.log(`Validated model output and wrote ${outputPath}`);
