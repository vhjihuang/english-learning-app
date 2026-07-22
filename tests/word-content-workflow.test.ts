import { describe, expect, it } from "vitest";

import {
  createWordContentPlan,
  wordContentBatchSchema,
} from "../src/content/word-content.ts";
import { wordLibrarySchema } from "../src/content/words.ts";
import wordLibraryData from "../data/words/basic-english-850.json" with { type: "json" };
import {
  applyWordContentReview,
  materializeWordContentCandidate,
} from "../scripts/word-content-workflow.ts";

const library = wordLibrarySchema.parse(wordLibraryData);
const plan = createWordContentPlan({
  id: "operations-002",
  plannedAt: "2026-07-22T10:00:00+08:00",
  generationPromptVersion: "word-content-v1",
  category: "operations",
  levels: ["L0", "L1"],
  limit: 2,
  words: library.words,
  excludedWordIds: new Set(["come", "get", "give", "go", "keep"]),
});

function generationResult() {
  return {
    schemaVersion: 1,
    planId: "operations-002",
    generatedAt: "2026-07-22T11:00:00+08:00",
    model: "generation-model",
    promptVersion: "word-content-v1",
    items: [
      {
        wordId: "let",
        text: "Please let me help you.",
        textZh: "请让我帮你。",
        level: "L0",
        grammarPoints: ["let + object + verb"],
        levelReason: "A five-word polite request with one direct verb pattern.",
      },
      {
        wordId: "make",
        text: "We make dinner at home.",
        textZh: "我们在家做晚饭。",
        level: "L0",
        grammarPoints: [],
        levelReason: "A five-word present-tense sentence about a daily activity.",
      },
    ],
  };
}

function reviewResult() {
  const passChecks = {
    grammar: "pass",
    naturalness: "pass",
    translation: "pass",
    difficulty: "pass",
    targetUse: "pass",
    answerUniqueness: "pass",
  } as const;
  return {
    schemaVersion: 1,
    batchId: "operations-002",
    reviewedAt: "2026-07-22T12:00:00+08:00",
    reviewModel: "independent-review-model",
    promptVersion: "word-review-v1",
    items: [
      { wordId: "let", checks: passChecks, issues: [] },
      { wordId: "make", checks: passChecks, issues: [] },
    ],
  };
}

describe("word content generation and review workflow", () => {
  it("derives stable IDs, fill blanks and fingerprints from language-only output", () => {
    const candidate = materializeWordContentCandidate(plan, generationResult());
    const repeated = materializeWordContentCandidate(plan, generationResult());

    expect(candidate.reviewStatus).toBe("draft");
    expect(candidate.items[0]?.exercise).toMatchObject({
      id: "word-let-fill",
      text: "Please ___ me help you.",
      correctAnswer: "let",
    });
    expect(candidate.items[0]?.exercise.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(candidate.items[0]?.exercise.fingerprint).toBe(
      repeated.items[0]?.exercise.fingerprint,
    );
  });

  it("rejects incomplete, reordered or out-of-scope generation output", () => {
    const reordered = generationResult();
    reordered.items.reverse();
    expect(() => materializeWordContentCandidate(plan, reordered)).toThrow(
      "words must exactly match the plan order",
    );

    const unsupported = generationResult();
    unsupported.items[0]!.level = "L2";
    expect(() => materializeWordContentCandidate(plan, unsupported)).toThrow();
  });

  it("applies review in a separate step without publishing the batch", () => {
    const candidate = materializeWordContentCandidate(plan, generationResult());
    const validReview = reviewResult();
    const unexplainedReview = {
      ...validReview,
      items: validReview.items.map((item, index) => index === 0
        ? { ...item, checks: { ...item.checks, grammar: "uncertain" as const } }
        : item),
    };
    expect(() => applyWordContentReview(candidate, unexplainedReview)).toThrow(
      "Uncertain or failed review checks require a specific issue",
    );
    const reviewed = applyWordContentReview(candidate, reviewResult());

    expect(reviewed.reviewStatus).toBe("ai_reviewed");
    expect(reviewed.items.every(({ example, review }) => (
      example.reviewStatus === "ai_reviewed"
      && review?.reviewModel === "independent-review-model"
      && review.reviewedAt === "2026-07-22T12:00:00+08:00"
    ))).toBe(true);

    const falselyPublished = {
      ...reviewed,
      reviewStatus: "published",
      items: reviewed.items.map((item) => ({
        ...item,
        example: { ...item.example, reviewStatus: "published" },
      })),
    };
    falselyPublished.items[0]!.review!.checks.grammar = "uncertain";
    falselyPublished.items[0]!.review!.issues = ["Grammar needs another check."];
    expect(() => wordContentBatchSchema.parse(falselyPublished)).toThrow(
      "Published word content requires a published example and passing review",
    );
  });
});
