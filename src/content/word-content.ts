import { z } from "zod";

import {
  BLANK_MARKER,
  expressionSchema,
  fillBlankExerciseSchema,
  idSchema,
  nonEmptyTextSchema,
  reviewStatusSchema,
  reviewVerdictSchema,
} from "./course.ts";
import { categoryIdSchema, wordSchema, type WordLibrary } from "./words.ts";

const plannedWordSchema = z.object({
  wordId: wordSchema.shape.id,
  word: wordSchema.shape.word,
  pos: wordSchema.shape.pos,
  cn: wordSchema.shape.cn,
  category: wordSchema.shape.category,
});

export const wordContentPlanSchema = z.object({
  schemaVersion: z.literal(1),
  id: idSchema,
  plannedAt: z.string().datetime({ offset: true }),
  wordLibraryVersion: z.literal("basic-english-850-v1"),
  generationPromptVersion: nonEmptyTextSchema,
  scope: z.object({
    category: categoryIdSchema,
    levels: z.array(z.enum(["L0", "L1"])).min(1),
  }),
  words: z.array(plannedWordSchema).min(1).max(25),
}).superRefine((plan, context) => {
  const seen = new Set<string>();
  plan.words.forEach((word, index) => {
    if (seen.has(word.wordId)) {
      context.addIssue({
        code: "custom",
        message: `Duplicate planned word: ${word.wordId}`,
        path: ["words", index, "wordId"],
      });
    }
    seen.add(word.wordId);
    if (word.category !== plan.scope.category) {
      context.addIssue({
        code: "custom",
        message: `Planned word ${word.wordId} is outside category ${plan.scope.category}`,
        path: ["words", index, "category"],
      });
    }
  });
  if (new Set(plan.scope.levels).size !== plan.scope.levels.length) {
    context.addIssue({
      code: "custom",
      message: "Planned levels must be unique",
      path: ["scope", "levels"],
    });
  }
});

export type WordContentPlan = z.infer<typeof wordContentPlanSchema>;

export function validateWordContentPlan(
  input: unknown,
  library: WordLibrary,
): WordContentPlan {
  const plan = wordContentPlanSchema.parse(input);
  const wordById = new Map(library.words.map((word) => [word.id, word] as const));
  for (const plannedWord of plan.words) {
    const word = wordById.get(plannedWord.wordId);
    if (!word) throw new Error(`Unknown planned word: ${plannedWord.wordId}`);
    const expected = {
      wordId: word.id,
      word: word.word,
      pos: word.pos,
      cn: word.cn,
      category: word.category,
    };
    if (JSON.stringify(plannedWord) !== JSON.stringify(expected)) {
      throw new Error(`Planned word metadata is out of date: ${plannedWord.wordId}`);
    }
  }
  return plan;
}

export function createWordContentPlan(input: {
  id: string;
  plannedAt: string;
  generationPromptVersion: string;
  category: WordContentPlan["scope"]["category"];
  levels: WordContentPlan["scope"]["levels"];
  limit: number;
  words: WordLibrary["words"];
  excludedWordIds: ReadonlySet<string>;
}): WordContentPlan {
  if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 25) {
    throw new Error("Word content plan limit must be an integer from 1 to 25");
  }
  const words = input.words
    .filter(({ id, category }) => (
      category === input.category && !input.excludedWordIds.has(id)
    ))
    .slice(0, input.limit)
    .map(({ id, word, pos, cn, category }) => ({ wordId: id, word, pos, cn, category }));
  if (words.length === 0) throw new Error(`No unplanned words remain in ${input.category}`);

  return wordContentPlanSchema.parse({
    schemaVersion: 1,
    id: input.id,
    plannedAt: input.plannedAt,
    wordLibraryVersion: "basic-english-850-v1",
    generationPromptVersion: input.generationPromptVersion,
    scope: { category: input.category, levels: input.levels },
    words,
  });
}

const wordContentGenerationItemSchema = z.object({
  wordId: wordSchema.shape.id,
  text: nonEmptyTextSchema,
  textZh: nonEmptyTextSchema,
  level: z.enum(["L0", "L1"]),
  grammarPoints: z.array(nonEmptyTextSchema),
  levelReason: nonEmptyTextSchema,
});

export const wordContentGenerationResultSchema = z.object({
  schemaVersion: z.literal(1),
  planId: idSchema,
  generatedAt: z.string().datetime({ offset: true }),
  model: nonEmptyTextSchema,
  promptVersion: nonEmptyTextSchema,
  items: z.array(wordContentGenerationItemSchema).min(1).max(25),
});

export type WordContentGenerationResult = z.infer<typeof wordContentGenerationResultSchema>;

export function validateWordContentGenerationResult(
  input: unknown,
  plan: WordContentPlan,
): WordContentGenerationResult {
  const result = wordContentGenerationResultSchema.parse(input);
  if (result.planId !== plan.id) throw new Error(`Generation result must target plan ${plan.id}`);
  if (result.promptVersion !== plan.generationPromptVersion) {
    throw new Error(`Generation prompt must be ${plan.generationPromptVersion}`);
  }
  const expectedWordIds = plan.words.map(({ wordId }) => wordId);
  const resultWordIds = result.items.map(({ wordId }) => wordId);
  if (JSON.stringify(resultWordIds) !== JSON.stringify(expectedWordIds)) {
    throw new Error("Generation result words must exactly match the plan order");
  }
  const unsupportedLevel = result.items.find(({ level }) => !plan.scope.levels.includes(level));
  if (unsupportedLevel) {
    throw new Error(`Level ${unsupportedLevel.level} is outside the plan scope`);
  }
  return result;
}

const wordContentReviewChecksSchema = z.object({
  grammar: reviewVerdictSchema,
  naturalness: reviewVerdictSchema,
  translation: reviewVerdictSchema,
  difficulty: reviewVerdictSchema,
  targetUse: reviewVerdictSchema,
  answerUniqueness: reviewVerdictSchema,
});

export const wordContentReviewSchema = z.object({
  reviewModel: nonEmptyTextSchema,
  promptVersion: nonEmptyTextSchema,
  reviewedAt: z.string().datetime({ offset: true }).optional(),
  checks: wordContentReviewChecksSchema,
  issues: z.array(nonEmptyTextSchema),
});

export const wordContentReviewResultSchema = z.object({
  schemaVersion: z.literal(1),
  batchId: idSchema,
  reviewedAt: z.string().datetime({ offset: true }),
  reviewModel: nonEmptyTextSchema,
  promptVersion: nonEmptyTextSchema,
  items: z.array(z.object({
    wordId: wordSchema.shape.id,
    checks: wordContentReviewChecksSchema,
    issues: z.array(nonEmptyTextSchema),
  })).min(1).max(25),
}).superRefine((result, context) => {
  result.items.forEach((item, index) => {
    if (Object.values(item.checks).some((verdict) => verdict !== "pass") && item.issues.length === 0) {
      context.addIssue({
        code: "custom",
        message: "Uncertain or failed review checks require a specific issue",
        path: ["items", index, "issues"],
      });
    }
  });
});

export type WordContentReviewResult = z.infer<typeof wordContentReviewResultSchema>;

const wordContentItemSchema = z.object({
  wordId: wordSchema.shape.id,
  example: expressionSchema,
  exercise: fillBlankExerciseSchema,
  review: wordContentReviewSchema.optional(),
}).superRefine((item, context) => {
  const expectedExampleId = `word-${item.wordId}-example`;
  const expectedExerciseId = `word-${item.wordId}-fill`;
  if (item.example.id !== expectedExampleId) {
    context.addIssue({
      code: "custom",
      message: `Word example ID must be ${expectedExampleId}`,
      path: ["example", "id"],
    });
  }
  if (item.exercise.id !== expectedExerciseId) {
    context.addIssue({
      code: "custom",
      message: `Word exercise ID must be ${expectedExerciseId}`,
      path: ["exercise", "id"],
    });
  }
  if (item.example.targetWords.length !== 1 || item.example.targetWords[0] !== item.wordId) {
    context.addIssue({
      code: "custom",
      message: "A word example must target only its declared word",
      path: ["example", "targetWords"],
    });
  }
  if (item.exercise.targetWords.length !== 1 || item.exercise.targetWords[0] !== item.wordId) {
    context.addIssue({
      code: "custom",
      message: "A word exercise must target only its declared word",
      path: ["exercise", "targetWords"],
    });
  }
  if (item.exercise.correctAnswer.toLowerCase() !== item.wordId) {
    context.addIssue({
      code: "custom",
      message: "The fill-blank answer must be the declared word",
      path: ["exercise", "correctAnswer"],
    });
  }

  const targetOccurrences = (item.example.text.match(/[A-Za-z]+/g) ?? [])
    .filter((word) => word.toLowerCase() === item.wordId).length;
  if (targetOccurrences !== 1) {
    context.addIssue({
      code: "custom",
      message: "The target word must appear exactly once in its example",
      path: ["example", "text"],
    });
  }

  const restored = item.exercise.text.replace(BLANK_MARKER, item.exercise.correctAnswer);
  if (restored.toLowerCase() !== item.example.text.toLowerCase()) {
    context.addIssue({
      code: "custom",
      message: "The fill-blank exercise must restore the example sentence",
      path: ["exercise", "text"],
    });
  }
});

export const wordContentBatchSchema = z.object({
  schemaVersion: z.literal(1),
  contentVersion: idSchema,
  generatedAt: z.string().datetime({ offset: true }),
  changeNote: nonEmptyTextSchema,
  id: idSchema,
  wordLibraryVersion: z.literal("basic-english-850-v1"),
  generation: z.object({
    model: nonEmptyTextSchema,
    promptVersion: nonEmptyTextSchema,
  }),
  reviewStatus: reviewStatusSchema,
  items: z.array(wordContentItemSchema).min(1).max(25),
}).superRefine((batch, context) => {
  const seenWordIds = new Set<string>();
  const seenFingerprints = new Set<string>();
  batch.items.forEach((item, index) => {
    if (seenWordIds.has(item.wordId)) {
      context.addIssue({
        code: "custom",
        message: `Duplicate word content: ${item.wordId}`,
        path: ["items", index, "wordId"],
      });
    }
    seenWordIds.add(item.wordId);

    if (seenFingerprints.has(item.exercise.fingerprint)) {
      context.addIssue({
        code: "custom",
        message: `Duplicate exercise fingerprint: ${item.exercise.fingerprint}`,
        path: ["items", index, "exercise", "fingerprint"],
      });
    }
    seenFingerprints.add(item.exercise.fingerprint);

    if (item.example.sourceRef !== batch.id) {
      context.addIssue({
        code: "custom",
        message: "A word example must reference its batch ID",
        path: ["items", index, "example", "sourceRef"],
      });
    }
    if (item.example.sourceType !== "ai_candidate") {
      context.addIssue({
        code: "custom",
        message: "Generated word examples must keep sourceType=ai_candidate",
        path: ["items", index, "example", "sourceType"],
      });
    }
    if (
      item.example.generation?.model !== batch.generation.model
      || item.example.generation?.promptVersion !== batch.generation.promptVersion
    ) {
      context.addIssue({
        code: "custom",
        message: "Example generation metadata must match its batch",
        path: ["items", index, "example", "generation"],
      });
    }

    if (["ai_reviewed", "published"].includes(batch.reviewStatus) && !item.review) {
      context.addIssue({
        code: "custom",
        message: "Reviewed batches require an independent review for every item",
        path: ["items", index, "review"],
      });
    }
    if (item.review?.promptVersion === batch.generation.promptVersion) {
      context.addIssue({
        code: "custom",
        message: "Generation and independent review must use different prompt versions",
        path: ["items", index, "review", "promptVersion"],
      });
    }
    if (batch.reviewStatus === "ai_reviewed" && item.example.reviewStatus !== "ai_reviewed") {
      context.addIssue({
        code: "custom",
        message: "AI-reviewed batches require AI-reviewed examples",
        path: ["items", index, "example", "reviewStatus"],
      });
    }
    if (batch.reviewStatus === "published") {
      const reviewPassed = item.review
        && Object.values(item.review.checks).every((verdict) => verdict === "pass")
        && item.review.issues.length === 0;
      if (item.example.reviewStatus !== "published" || !reviewPassed) {
        context.addIssue({
          code: "custom",
          message: "Published word content requires a published example and passing review",
          path: ["items", index],
        });
      }
    }
  });
});

export type WordContentBatch = z.infer<typeof wordContentBatchSchema>;
export type WordContentItem = WordContentBatch["items"][number];

export function validateWordContentReviewResult(
  input: unknown,
  batch: WordContentBatch,
): WordContentReviewResult {
  const result = wordContentReviewResultSchema.parse(input);
  if (result.batchId !== batch.id) throw new Error(`Review result must target batch ${batch.id}`);
  if (result.promptVersion === batch.generation.promptVersion) {
    throw new Error("Generation and review prompt versions must differ");
  }
  const expectedWordIds = batch.items.map(({ wordId }) => wordId);
  const resultWordIds = result.items.map(({ wordId }) => wordId);
  if (JSON.stringify(resultWordIds) !== JSON.stringify(expectedWordIds)) {
    throw new Error("Review result words must exactly match the batch order");
  }
  return result;
}

export function validateWordContentBatch(
  input: unknown,
  knownWordIds: ReadonlySet<string>,
): WordContentBatch {
  const batch = wordContentBatchSchema.parse(input);
  const unknownWordIds = batch.items
    .map(({ wordId }) => wordId)
    .filter((wordId) => !knownWordIds.has(wordId));
  if (unknownWordIds.length > 0) {
    throw new Error(`Unknown Basic English 850 word IDs: ${unknownWordIds.join(", ")}`);
  }
  return batch;
}
