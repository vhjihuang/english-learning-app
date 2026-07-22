import { createHash } from "node:crypto";

import { BLANK_MARKER } from "../src/content/course.ts";
import {
  validateWordContentGenerationResult,
  validateWordContentReviewResult,
  wordContentBatchSchema,
  type WordContentBatch,
  type WordContentGenerationResult,
  type WordContentPlan,
  type WordContentReviewResult,
} from "../src/content/word-content.ts";

function fillBlankFingerprint(text: string, correctAnswer: string): string {
  return createHash("sha256").update(JSON.stringify({
    type: "fill_blank",
    text,
    correctAnswer,
    targetWords: [correctAnswer.toLowerCase()],
  })).digest("hex");
}

export function materializeWordContentCandidate(
  plan: WordContentPlan,
  input: unknown,
): WordContentBatch {
  const result: WordContentGenerationResult = validateWordContentGenerationResult(input, plan);
  const plannedWordById = new Map(plan.words.map((word) => [word.wordId, word] as const));
  return wordContentBatchSchema.parse({
    schemaVersion: 1,
    contentVersion: `${plan.id}-v1`,
    generatedAt: result.generatedAt,
    changeNote: `Generated from the ${plan.id} content plan.`,
    id: plan.id,
    wordLibraryVersion: plan.wordLibraryVersion,
    generation: { model: result.model, promptVersion: result.promptVersion },
    reviewStatus: "draft",
    items: result.items.map((item) => {
      const plannedWord = plannedWordById.get(item.wordId)!;
      const matches = item.text.match(new RegExp(`\\b${item.wordId}\\b`, "gi")) ?? [];
      if (matches.length !== 1) {
        throw new Error(`Generated example must contain ${item.wordId} exactly once`);
      }
      const exerciseText = item.text.replace(
        new RegExp(`\\b${item.wordId}\\b`, "i"),
        BLANK_MARKER,
      );
      return {
        wordId: item.wordId,
        example: {
          id: `word-${item.wordId}-example`,
          text: item.text,
          textZh: item.textZh,
          level: item.level,
          targetWords: [item.wordId],
          grammarPoints: item.grammarPoints,
          levelReason: item.levelReason,
          sourceType: "ai_candidate",
          sourceRef: plan.id,
          generation: { model: result.model, promptVersion: result.promptVersion },
          rightsStatus: "verified",
          reviewStatus: "draft",
          reviewMethod: "rules_and_ai",
        },
        exercise: {
          id: `word-${item.wordId}-fill`,
          fingerprint: fillBlankFingerprint(exerciseText, plannedWord.word),
          type: "fill_blank",
          prompt: `Complete the sentence with '${plannedWord.word}'.`,
          promptZh: `使用 ${plannedWord.word} 补全句子。`,
          targetWords: [item.wordId],
          text: exerciseText,
          correctAnswer: plannedWord.word,
        },
      };
    }),
  });
}

export function applyWordContentReview(
  batch: WordContentBatch,
  input: unknown,
): WordContentBatch {
  if (batch.reviewStatus !== "draft") throw new Error("Only draft batches can be reviewed");
  const result: WordContentReviewResult = validateWordContentReviewResult(input, batch);
  const reviewByWordId = new Map(result.items.map((item) => [item.wordId, item] as const));
  return wordContentBatchSchema.parse({
    ...batch,
    reviewStatus: "ai_reviewed",
    items: batch.items.map((item) => ({
      ...item,
      example: { ...item.example, reviewStatus: "ai_reviewed" },
      review: {
        reviewModel: result.reviewModel,
        promptVersion: result.promptVersion,
        reviewedAt: result.reviewedAt,
        checks: reviewByWordId.get(item.wordId)!.checks,
        issues: reviewByWordId.get(item.wordId)!.issues,
      },
    })),
  });
}
