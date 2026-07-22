import { describe, expect, it } from "vitest";

import wordLibraryData from "../data/words/basic-english-850.json" with { type: "json" };
import {
  createWordContentPlan,
  validateWordContentPlan,
  wordContentPlanSchema,
} from "../src/content/word-content.ts";
import { wordLibrarySchema } from "../src/content/words.ts";

const library = wordLibrarySchema.parse(wordLibraryData);

describe("word content batch planning", () => {
  it("selects the next unoccupied words in stable library order", () => {
    const plan = createWordContentPlan({
      id: "operations-002",
      plannedAt: "2026-07-22T10:00:00+08:00",
      generationPromptVersion: "word-content-v1",
      category: "operations",
      levels: ["L0", "L1"],
      limit: 5,
      words: library.words,
      excludedWordIds: new Set(["come", "get", "give", "go", "keep", "make"]),
    });

    expect(plan.words.map(({ wordId }) => wordId)).toEqual([
      "let",
      "put",
      "seem",
      "take",
      "be",
    ]);
  });

  it("enforces the 25-word boundary and a single category", () => {
    expect(() => createWordContentPlan({
      id: "operations-002",
      plannedAt: "2026-07-22T10:00:00+08:00",
      generationPromptVersion: "word-content-v1",
      category: "operations",
      levels: ["L0", "L1"],
      limit: 26,
      words: library.words,
      excludedWordIds: new Set(),
    })).toThrow("limit must be an integer from 1 to 25");

    const invalid = createWordContentPlan({
      id: "operations-002",
      plannedAt: "2026-07-22T10:00:00+08:00",
      generationPromptVersion: "word-content-v1",
      category: "operations",
      levels: ["L0"],
      limit: 1,
      words: library.words,
      excludedWordIds: new Set(),
    });
    invalid.words[0]!.category = "general";
    expect(() => wordContentPlanSchema.parse(invalid)).toThrow("outside category operations");
  });

  it("rejects stale or invented word metadata", () => {
    const plan = createWordContentPlan({
      id: "operations-002",
      plannedAt: "2026-07-22T10:00:00+08:00",
      generationPromptVersion: "word-content-v1",
      category: "operations",
      levels: ["L0"],
      limit: 1,
      words: library.words,
      excludedWordIds: new Set(),
    });
    plan.words[0]!.cn = "错误释义";
    expect(() => validateWordContentPlan(plan, library)).toThrow(
      "Planned word metadata is out of date: come",
    );
  });
});
