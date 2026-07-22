import { describe, expect, it } from "vitest";

import { validateWordContentBatch } from "../src/content/word-content.ts";

const knownWordIds = new Set(["come", "please"]);

function validBatch() {
  return {
    schemaVersion: 1,
    contentVersion: "operations-001-v1",
    generatedAt: "2026-07-22T00:00:00+08:00",
    changeNote: "First word-content candidate batch.",
    id: "operations-001",
    wordLibraryVersion: "basic-english-850-v1",
    generation: {
      model: "generation-model",
      promptVersion: "word-content-v1",
    },
    reviewStatus: "draft",
    items: [{
      wordId: "come",
      example: {
        id: "word-come-example",
        text: "Please come with me.",
        textZh: "请跟我来。",
        level: "L0",
        targetWords: ["come"],
        grammarPoints: [],
        levelReason: "A short direct request with one target word.",
        sourceType: "ai_candidate",
        sourceRef: "operations-001",
        generation: {
          model: "generation-model",
          promptVersion: "word-content-v1",
        },
        rightsStatus: "verified",
        reviewStatus: "draft",
        reviewMethod: "rules_and_ai",
      },
      exercise: {
        id: "word-come-fill",
        fingerprint: "0".repeat(64),
        type: "fill_blank",
        prompt: "Complete the sentence with 'come'.",
        promptZh: "使用 come 补全句子。",
        targetWords: ["come"],
        text: "Please ___ with me.",
        correctAnswer: "come",
      },
    }],
  };
}

function passingReview() {
  return {
    reviewModel: "independent-review-model",
    promptVersion: "word-review-v1",
    checks: {
      grammar: "pass",
      naturalness: "pass",
      translation: "pass",
      difficulty: "pass",
      targetUse: "pass",
      answerUniqueness: "pass",
    },
    issues: [],
  };
}

describe("word content batches", () => {
  it("accepts a traceable draft with a restorable fill-blank exercise", () => {
    expect(validateWordContentBatch(validBatch(), knownWordIds).items[0]?.wordId).toBe("come");
  });

  it("rejects unknown words and examples with a repeated target", () => {
    const unknown = validBatch();
    unknown.items[0]!.wordId = "mystery";
    unknown.items[0]!.example.id = "word-mystery-example";
    unknown.items[0]!.example.targetWords = ["mystery"];
    unknown.items[0]!.exercise.id = "word-mystery-fill";
    unknown.items[0]!.exercise.targetWords = ["mystery"];
    unknown.items[0]!.exercise.correctAnswer = "mystery";
    unknown.items[0]!.example.text = "Please mystery with me.";
    expect(() => validateWordContentBatch(unknown, knownWordIds)).toThrow(
      "Unknown Basic English 850 word IDs: mystery",
    );

    const repeated = validBatch();
    repeated.items[0]!.example.text = "Come, come with me.";
    repeated.items[0]!.exercise.text = "___, come with me.";
    expect(() => validateWordContentBatch(repeated, knownWordIds)).toThrow(
      "The target word must appear exactly once",
    );
  });

  it("does not publish an item with an uncertain independent review", () => {
    const batch = validBatch() as any;
    batch.reviewStatus = "published";
    batch.items[0]!.example.reviewStatus = "published";
    batch.items[0]!.review = passingReview();

    expect(validateWordContentBatch(batch, knownWordIds).reviewStatus).toBe("published");

    batch.items[0]!.review.checks.targetUse = "uncertain";
    batch.items[0]!.review.issues = ["Target use needs another check."];

    expect(() => validateWordContentBatch(batch, knownWordIds)).toThrow(
      "Published word content requires a published example and passing review",
    );
  });
});
