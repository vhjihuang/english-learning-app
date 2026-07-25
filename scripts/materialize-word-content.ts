import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

import { validateWordContentPlan } from "../src/content/word-content.ts";
import { wordLibrarySchema } from "../src/content/words.ts";
import { materializeWordContentCandidate } from "./word-content-workflow.ts";

const { values } = parseArgs({
  options: {
    plan: { type: "string" },
    input: { type: "string" },
    check: { type: "boolean", default: false },
  },
  strict: true,
});
if (!values.plan || !values.input) throw new Error("Both --plan and --input are required");

const root = resolve(import.meta.dirname, "..");
const library = wordLibrarySchema.parse(
  JSON.parse(await readFile(resolve(root, "data/words/basic-english-850.json"), "utf8")),
);
const plan = validateWordContentPlan(
  JSON.parse(await readFile(resolve(root, "data/examples/plans", `${values.plan}.json`), "utf8")),
  library,
);
const candidate = materializeWordContentCandidate(
  plan,
  JSON.parse(await readFile(resolve(values.input), "utf8")),
);
if (values.check) {
  console.log(
    `Validated ${candidate.items.length} draft items for ${candidate.id} without writing a candidate`,
  );
} else {
  const outputPath = resolve(root, "data/examples/candidates", `${candidate.id}.json`);
  await mkdir(resolve(outputPath, ".."), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(candidate, null, 2)}\n`, { flag: "wx" }).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === "EEXIST") throw new Error(`Candidate already exists: ${outputPath}`);
      throw error;
    },
  );
  console.log(`Materialized ${candidate.items.length} draft items in ${outputPath}`);
}
