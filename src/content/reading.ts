import { z } from "zod";

import {
  exerciseSchema,
  idSchema,
  levelSchema,
  nonEmptyTextSchema,
  reviewPassed,
  reviewResultSchema,
  reviewStatusSchema,
  uniqueWordIdsSchema,
} from "./course.ts";

function englishWords(text: string): string[] {
  return text.match(/[A-Za-z]+(?:['’][A-Za-z]+)*/g) ?? [];
}

function hasTargetWord(text: string, wordId: string): boolean {
  return englishWords(text).some((word) => word.toLowerCase() === wordId);
}

function exerciseText(exercise: z.infer<typeof exerciseSchema>): string {
  if (exercise.type === "multiple_choice") {
    return [exercise.prompt, ...exercise.options, exercise.correctAnswer].join(" ");
  }
  if (exercise.type === "fill_blank") {
    return [exercise.prompt, exercise.text, exercise.correctAnswer].join(" ");
  }
  return [exercise.prompt, exercise.sampleAnswer].join(" ");
}

export function countReadingWords(segments: Array<{ text: string }>): number {
  return segments.reduce((total, { text }) => total + englishWords(text).length, 0);
}

export const readingSegmentSchema = z.object({
  id: idSchema,
  text: nonEmptyTextSchema,
  textZh: nonEmptyTextSchema,
  targetWords: uniqueWordIdsSchema(0),
});

export const readingSchema = z
  .object({
    schemaVersion: z.literal(1),
    contentVersion: idSchema,
    generatedAt: z.string().datetime({ offset: true }),
    changeNote: nonEmptyTextSchema,
    id: idSchema,
    title: nonEmptyTextSchema,
    titleZh: nonEmptyTextSchema,
    linkedScenarioIds: z.array(idSchema).length(2),
    purpose: nonEmptyTextSchema,
    purposeZh: nonEmptyTextSchema,
    level: levelSchema,
    levelReason: nonEmptyTextSchema,
    targetWords: uniqueWordIdsSchema(8, 12),
    corePattern: z.object({
      pattern: nonEmptyTextSchema,
      explanationZh: nonEmptyTextSchema,
    }),
    sourceType: z.enum(["curated", "ai_candidate"]),
    sourceRef: nonEmptyTextSchema.optional(),
    generation: z
      .object({
        model: nonEmptyTextSchema,
        promptVersion: nonEmptyTextSchema,
      })
      .optional(),
    rightsStatus: z.enum(["verified", "unknown"]),
    reviewStatus: reviewStatusSchema,
    reviewMethod: z.enum(["multi_pass_ai", "rules_and_ai"]),
    review: reviewResultSchema.optional(),
    segments: z.array(readingSegmentSchema).min(5).max(8),
    exercises: z.array(exerciseSchema).length(3),
  })
  .superRefine((reading, context) => {
    if (new Set(reading.linkedScenarioIds).size !== reading.linkedScenarioIds.length) {
      context.addIssue({
        code: "custom",
        message: "Linked scenario IDs must be unique",
        path: ["linkedScenarioIds"],
      });
    }

    const wordCount = countReadingWords(reading.segments);
    if (wordCount < 60 || wordCount > 90) {
      context.addIssue({
        code: "custom",
        message: `A micro-reading needs 60-90 English words; received ${wordCount}`,
        path: ["segments"],
      });
    }

    const contentIds = [...reading.segments, ...reading.exercises].map(({ id }) => id);
    if (new Set(contentIds).size !== contentIds.length) {
      context.addIssue({
        code: "custom",
        message: "Reading segment and exercise IDs must be unique",
        path: ["segments"],
      });
    }

    const fingerprints = reading.exercises.map(({ fingerprint }) => fingerprint);
    if (new Set(fingerprints).size !== fingerprints.length) {
      context.addIssue({
        code: "custom",
        message: "Reading exercise fingerprints must be unique",
        path: ["exercises"],
      });
    }

    const readingWordIds = new Set(reading.targetWords);
    const usedReadingWordIds = new Set<string>();
    reading.segments.forEach((segment, segmentIndex) => {
      segment.targetWords.forEach((wordId) => {
        usedReadingWordIds.add(wordId);
        if (!readingWordIds.has(wordId)) {
          context.addIssue({
            code: "custom",
            message: `Target word ${wordId} is not declared by the reading`,
            path: ["segments", segmentIndex, "targetWords"],
          });
        }
        if (!hasTargetWord(segment.text, wordId)) {
          context.addIssue({
            code: "custom",
            message: `Target word ${wordId} does not appear in segment ${segment.id}`,
            path: ["segments", segmentIndex, "targetWords"],
          });
        }
      });
    });
    reading.targetWords.forEach((wordId, wordIndex) => {
      if (!usedReadingWordIds.has(wordId)) {
        context.addIssue({
          code: "custom",
          message: `Reading target word is unused in the text: ${wordId}`,
          path: ["targetWords", wordIndex],
        });
      }
    });

    reading.exercises.forEach((exercise, exerciseIndex) => {
      const visibleText = exerciseText(exercise);
      exercise.targetWords.forEach((wordId) => {
        if (!readingWordIds.has(wordId)) {
          context.addIssue({
            code: "custom",
            message: `Exercise target word ${wordId} is not declared by the reading`,
            path: ["exercises", exerciseIndex, "targetWords"],
          });
        }
        if (!hasTargetWord(visibleText, wordId)) {
          context.addIssue({
            code: "custom",
            message: `Target word ${wordId} does not appear in exercise ${exercise.id}`,
            path: ["exercises", exerciseIndex, "targetWords"],
          });
        }
      });
    });

    const hasChoice = reading.exercises.some(({ type }) => type === "multiple_choice");
    const hasBlank = reading.exercises.some(({ type }) => type === "fill_blank");
    const hasRetell = reading.exercises.some(
      (exercise) => exercise.type === "output" && exercise.mode === "retell",
    );
    if (!hasChoice || !hasBlank || !hasRetell) {
      context.addIssue({
        code: "custom",
        message: "A micro-reading needs multiple-choice, fill-blank, and retell exercises",
        path: ["exercises"],
      });
    }

    if (reading.sourceType === "ai_candidate" && !reading.generation) {
      context.addIssue({
        code: "custom",
        message: "AI reading candidates must record their generation model and prompt version",
        path: ["generation"],
      });
    }
    if (
      reading.rightsStatus === "unknown"
      && ["ai_reviewed", "published"].includes(reading.reviewStatus)
    ) {
      context.addIssue({
        code: "custom",
        message: "Reading content with unknown rights cannot be marked as reviewed",
        path: ["rightsStatus"],
      });
    }
    if (
      reading.reviewStatus === "published"
      && (!reading.review || !reviewPassed(reading.review) || reading.review.issues.length > 0)
    ) {
      context.addIssue({
        code: "custom",
        message: "Published reading content requires a complete passing review with no issues",
        path: ["review"],
      });
    }
  });

export type Reading = z.infer<typeof readingSchema>;

export function validateReading(
  input: unknown,
  knownWordIds: ReadonlySet<string>,
): Reading {
  const reading = readingSchema.parse(input);
  const usedWordIds = new Set([
    ...reading.targetWords,
    ...reading.segments.flatMap(({ targetWords }) => targetWords),
    ...reading.exercises.flatMap(({ targetWords }) => targetWords),
  ]);
  const unknownWordIds = [...usedWordIds].filter((wordId) => !knownWordIds.has(wordId));
  if (unknownWordIds.length > 0) {
    throw new Error(`Unknown Basic English 850 word IDs: ${unknownWordIds.join(", ")}`);
  }
  return reading;
}
