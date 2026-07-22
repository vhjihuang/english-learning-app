import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { buildWordData } from "../src/content/words.ts";

const rawText = readFileSync("data/raw/basic-english-850.json", "utf8");
const sourceSha256 = createHash("sha256").update(rawText).digest("hex");

function readRaw() {
  return JSON.parse(rawText) as Record<string, unknown>;
}

describe("Basic English 850 import", () => {
  it("builds the complete unique library with expected categories", () => {
    const { library } = buildWordData(readRaw(), sourceSha256);

    expect(library.words).toHaveLength(850);
    expect(new Set(library.words.map(({ id }) => id)).size).toBe(850);
    expect(Object.fromEntries(library.categories.map(({ id, count }) => [id, count]))).toEqual({
      operations: 100,
      general: 400,
      picturable: 200,
      qualities: 100,
      opposites: 50,
    });
  });

  it("preserves uppercase I, supports ord, and cleans repeated definitions", () => {
    const { library, report } = buildWordData(readRaw(), sourceSha256);

    expect(library.words.find(({ id }) => id === "i")?.word).toBe("I");
    expect(library.words.find(({ id }) => id === "first")?.pos).toContain("ord");
    expect(library.words.find(({ id }) => id === "for")?.cn).toBe("为了；因为；对于");
    expect(report.dataQuality.cleanedDefinitions).toHaveLength(9);
  });

  it("does not mutate the raw source and rejects duplicate words", () => {
    const raw = readRaw();
    const before = JSON.stringify(raw);
    buildWordData(raw, sourceSha256);
    expect(JSON.stringify(raw)).toBe(before);

    const duplicate = structuredClone(raw) as {
      categories: Array<{ words: Array<{ word: string }> }>;
    };
    duplicate.categories[0].words[1].word = duplicate.categories[0].words[0].word;
    expect(() => buildWordData(duplicate, sourceSha256)).toThrow("Duplicate words");
  });

  it("counts only supplied published learning coverage", () => {
    const { report } = buildWordData(readRaw(), sourceSha256, {
      exampleWordIds: ["come", "get"],
      exerciseWordIds: ["come"],
    });

    expect(report.learningCoverage.examples).toMatchObject({ covered: 2, missing: 848 });
    expect(report.learningCoverage.exercises).toMatchObject({ covered: 1, missing: 849 });
    expect(report.status).toBe("incomplete");
    expect(() => buildWordData(readRaw(), sourceSha256, {
      exampleWordIds: ["mystery"],
    })).toThrow("Coverage contains unknown word IDs: mystery");
  });
});
