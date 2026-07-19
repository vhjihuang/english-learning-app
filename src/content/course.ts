import { z } from "zod";

export const BLANK_MARKER = "___";

export const idSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const nonEmptyTextSchema = z.string().trim().min(1);
const wordIdSchema = z.string().regex(/^[a-z]+$/);
const fingerprintSchema = z.string().regex(/^[a-f0-9]{64}$/);

export function uniqueWordIdsSchema(minimum: number, maximum?: number) {
  let schema = z.array(wordIdSchema).min(minimum);
  if (maximum !== undefined) schema = schema.max(maximum);

  return schema.superRefine((wordIds, context) => {
    const seen = new Set<string>();
    wordIds.forEach((wordId, index) => {
      if (seen.has(wordId)) {
        context.addIssue({
          code: "custom",
          message: `Duplicate target word: ${wordId}`,
          path: [index],
        });
      }
      seen.add(wordId);
    });
  });
}

export const levelSchema = z.enum(["L0", "L1"]);
export const reviewStatusSchema = z.enum([
  "draft",
  "ai_reviewed",
  "published",
  "rejected",
]);
export const reviewVerdictSchema = z.enum(["pass", "uncertain", "fail"]);

export const reviewResultSchema = z.object({
  reviewModel: nonEmptyTextSchema,
  promptVersion: nonEmptyTextSchema,
  checks: z.object({
    grammar: reviewVerdictSchema,
    naturalness: reviewVerdictSchema,
    translation: reviewVerdictSchema,
    difficulty: reviewVerdictSchema,
    scenarioMatch: reviewVerdictSchema,
    answerUniqueness: reviewVerdictSchema,
  }),
  issues: z.array(nonEmptyTextSchema),
});

export type ReviewResult = z.infer<typeof reviewResultSchema>;

export function reviewPassed(review: ReviewResult): boolean {
  return Object.values(review.checks).every((verdict) => verdict === "pass");
}

export const expressionSchema = z
  .object({
    id: idSchema,
    text: nonEmptyTextSchema,
    textZh: nonEmptyTextSchema,
    level: levelSchema,
    targetWords: uniqueWordIdsSchema(0),
    grammarPoints: z.array(nonEmptyTextSchema),
    levelReason: nonEmptyTextSchema,
    sourceType: z.enum(["curated", "user_pdf", "ai_candidate"]),
    sourceRef: nonEmptyTextSchema.optional(),
    generation: z
      .object({
        model: nonEmptyTextSchema,
        promptVersion: nonEmptyTextSchema,
      })
      .optional(),
    rightsStatus: z.enum(["verified", "user_provided", "unknown"]),
    reviewStatus: reviewStatusSchema,
    reviewMethod: z.enum(["multi_pass_ai", "rules_and_ai"]),
  })
  .superRefine((expression, context) => {
    if (expression.targetWords.length === 0 && expression.grammarPoints.length === 0) {
      context.addIssue({
        code: "custom",
        message: "An expression needs at least one target word or grammar point",
        path: ["targetWords"],
      });
    }
    if (expression.sourceType === "ai_candidate" && !expression.generation) {
      context.addIssue({
        code: "custom",
        message: "AI candidates must record the generation model and prompt version",
        path: ["generation"],
      });
    }
    if (
      expression.rightsStatus === "unknown" &&
      ["ai_reviewed", "published"].includes(expression.reviewStatus)
    ) {
      context.addIssue({
        code: "custom",
        message: "Content with unknown rights cannot be marked as reviewed",
        path: ["rightsStatus"],
      });
    }
  });

const exerciseBaseShape = {
  id: idSchema,
  fingerprint: fingerprintSchema,
  prompt: nonEmptyTextSchema,
  promptZh: nonEmptyTextSchema,
  targetWords: uniqueWordIdsSchema(1),
};

export const multipleChoiceExerciseSchema = z
  .object({
    ...exerciseBaseShape,
    type: z.literal("multiple_choice"),
    options: z.array(nonEmptyTextSchema).min(2),
    correctAnswer: nonEmptyTextSchema,
  })
  .superRefine((exercise, context) => {
    if (new Set(exercise.options).size !== exercise.options.length) {
      context.addIssue({
        code: "custom",
        message: "Multiple-choice options must be unique",
        path: ["options"],
      });
    }
    if (!exercise.options.includes(exercise.correctAnswer)) {
      context.addIssue({
        code: "custom",
        message: "The correct answer must be one of the options",
        path: ["correctAnswer"],
      });
    }
  });

export const fillBlankExerciseSchema = z
  .object({
    ...exerciseBaseShape,
    type: z.literal("fill_blank"),
    text: nonEmptyTextSchema,
    correctAnswer: nonEmptyTextSchema,
  })
  .superRefine((exercise, context) => {
    const blankCount = exercise.text.split(BLANK_MARKER).length - 1;
    if (blankCount !== 1) {
      context.addIssue({
        code: "custom",
        message: `A fill-blank exercise must contain exactly one ${BLANK_MARKER} marker`,
        path: ["text"],
      });
    }
  });

export const outputExerciseSchema = z.object({
  ...exerciseBaseShape,
  type: z.literal("output"),
  mode: z.enum(["read_aloud", "situational_response", "retell"]),
  sampleAnswer: nonEmptyTextSchema,
});

export const exerciseSchema = z.discriminatedUnion("type", [
  multipleChoiceExerciseSchema,
  fillBlankExerciseSchema,
  outputExerciseSchema,
]);

export const dialogueTurnSchema = z.object({
  id: idSchema,
  speaker: z.enum(["learner", "partner"]),
  expressionId: idSchema,
});

export const scenarioSchema = z
  .object({
    schemaVersion: z.literal(1),
    contentVersion: idSchema,
    generatedAt: z.string().datetime({ offset: true }),
    changeNote: nonEmptyTextSchema,
    id: idSchema,
    title: nonEmptyTextSchema,
    titleZh: nonEmptyTextSchema,
    realTask: nonEmptyTextSchema,
    realTaskZh: nonEmptyTextSchema,
    targetWords: uniqueWordIdsSchema(8, 12),
    corePattern: z.object({
      pattern: nonEmptyTextSchema,
      explanationZh: nonEmptyTextSchema,
    }),
    reviewStatus: reviewStatusSchema,
    review: reviewResultSchema.optional(),
    expressions: z.array(expressionSchema).length(8),
    dialogue: z.array(dialogueTurnSchema).min(2).max(8),
    exercises: z.array(exerciseSchema).min(4),
  })
  .superRefine((scenario, context) => {
    const allItems = [
      ...scenario.expressions.map(({ id }) => ({ id, collection: "expressions" })),
      ...scenario.dialogue.map(({ id }) => ({ id, collection: "dialogue" })),
      ...scenario.exercises.map(({ id }) => ({ id, collection: "exercises" })),
    ];
    const seenIds = new Set<string>();
    for (const item of allItems) {
      if (seenIds.has(item.id)) {
        context.addIssue({
          code: "custom",
          message: `Content IDs must be unique: ${item.id}`,
          path: [item.collection],
        });
      }
      seenIds.add(item.id);
    }

    const seenFingerprints = new Set<string>();
    scenario.exercises.forEach((exercise, index) => {
      if (seenFingerprints.has(exercise.fingerprint)) {
        context.addIssue({
          code: "custom",
          message: `Exercise fingerprints must be unique: ${exercise.fingerprint}`,
          path: ["exercises", index, "fingerprint"],
        });
      }
      seenFingerprints.add(exercise.fingerprint);
    });

    const expressionIds = new Set(scenario.expressions.map(({ id }) => id));
    scenario.dialogue.forEach((turn, index) => {
      if (!expressionIds.has(turn.expressionId)) {
        context.addIssue({
          code: "custom",
          message: `Unknown dialogue expression: ${turn.expressionId}`,
          path: ["dialogue", index, "expressionId"],
        });
      }
    });

    const scenarioWordIds = new Set(scenario.targetWords);
    const referencedWordIds = new Set<string>();
    const wordOwners = [...scenario.expressions, ...scenario.exercises];
    wordOwners.forEach((owner, ownerIndex) => {
      owner.targetWords.forEach((wordId) => {
        referencedWordIds.add(wordId);
        if (!scenarioWordIds.has(wordId)) {
          context.addIssue({
            code: "custom",
            message: `Target word ${wordId} is not declared by the scenario`,
            path: [ownerIndex < scenario.expressions.length ? "expressions" : "exercises"],
          });
        }
      });
    });
    scenario.targetWords.forEach((wordId, index) => {
      if (!referencedWordIds.has(wordId)) {
        context.addIssue({
          code: "custom",
          message: `Scenario target word is unused: ${wordId}`,
          path: ["targetWords", index],
        });
      }
    });

    const hasMultipleChoice = scenario.exercises.some(
      ({ type }) => type === "multiple_choice",
    );
    const hasFillBlank = scenario.exercises.some(({ type }) => type === "fill_blank");
    const outputModes = new Set(
      scenario.exercises.flatMap((exercise) =>
        exercise.type === "output" ? [exercise.mode] : [],
      ),
    );
    if (
      !hasMultipleChoice ||
      !hasFillBlank ||
      !outputModes.has("read_aloud") ||
      !outputModes.has("situational_response")
    ) {
      context.addIssue({
        code: "custom",
        message:
          "An Alpha scenario needs multiple-choice, fill-blank, read-aloud, and situational-response exercises",
        path: ["exercises"],
      });
    }

    if (scenario.reviewStatus === "published") {
      if (!scenario.review || !reviewPassed(scenario.review) || scenario.review.issues.length > 0) {
        context.addIssue({
          code: "custom",
          message: "Published content requires a complete passing review with no issues",
          path: ["review"],
        });
      }
      scenario.expressions.forEach((expression, index) => {
        if (expression.reviewStatus !== "published") {
          context.addIssue({
            code: "custom",
            message: "Every expression must be published with its scenario",
            path: ["expressions", index, "reviewStatus"],
          });
        }
      });
    }
  });

export type Expression = z.infer<typeof expressionSchema>;
export type Exercise = z.infer<typeof exerciseSchema>;
export type Scenario = z.infer<typeof scenarioSchema>;

export function validateScenario(
  input: unknown,
  knownWordIds: ReadonlySet<string>,
): Scenario {
  const scenario = scenarioSchema.parse(input);
  const unknownWordIds = new Set<string>();

  const targetWordGroups = [
    scenario.targetWords,
    ...scenario.expressions.map(({ targetWords }) => targetWords),
    ...scenario.exercises.map(({ targetWords }) => targetWords),
  ];
  targetWordGroups.forEach((wordIds) => {
    wordIds.forEach((wordId) => {
      if (!knownWordIds.has(wordId)) unknownWordIds.add(wordId);
    });
  });

  if (unknownWordIds.size > 0) {
    throw new Error(`Unknown Basic English 850 word IDs: ${[...unknownWordIds].join(", ")}`);
  }

  return scenario;
}
