import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

import { expect, it } from "vitest";

async function readIfPresent(path: string): Promise<string | null> {
  return readFile(path, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
}

it("validates a generation result without changing candidate files", async () => {
  const root = resolve(import.meta.dirname, "..");
  const plan = JSON.parse(
    await readFile(resolve(root, "data/examples/plans/operations-002.json"), "utf8"),
  );
  const candidatePath = resolve(root, "data/examples/candidates/operations-002.json");
  const before = await readIfPresent(candidatePath);
  const temporaryDirectory = await mkdtemp(resolve(tmpdir(), "word-content-check-"));
  const inputPath = resolve(temporaryDirectory, "generation.json");

  try {
    await writeFile(inputPath, JSON.stringify({
      schemaVersion: 1,
      planId: plan.id,
      generatedAt: "2026-07-24T12:00:00+08:00",
      model: "test-generation-model",
      promptVersion: plan.generationPromptVersion,
      items: plan.words.map(({ wordId }: { wordId: string }) => ({
        wordId,
        text: `We use ${wordId} here.`,
        textZh: `我们在这里使用 ${wordId}。`,
        level: "L0",
        grammarPoints: [],
        levelReason: "A four-word sentence with basic vocabulary and one present-tense structure.",
      })),
    }));

    const output = execFileSync(process.execPath, [
      "--experimental-strip-types",
      resolve(root, "scripts/materialize-word-content.ts"),
      "--plan",
      plan.id,
      "--input",
      inputPath,
      "--check",
    ], { cwd: root, encoding: "utf8" });

    expect(output).toContain(
      "Validated 25 draft items for operations-002 without writing a candidate",
    );
    expect(await readIfPresent(candidatePath)).toBe(before);
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});
