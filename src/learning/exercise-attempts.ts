import { z } from "zod";

import { idSchema } from "../content/course.ts";
import {
  EXERCISE_ATTEMPTS_STORE,
  openDatabase,
  requestResult,
  transactionComplete,
} from "./database.ts";

const attemptTargetSchema = z.object({
  collectionType: z.enum(["scenario", "reading"]),
  collectionId: idSchema,
  contentVersion: idSchema,
  exerciseId: idSchema,
});

export const exerciseAttemptSchema = attemptTargetSchema.extend({
  schemaVersion: z.literal(1),
  id: z.string().trim().min(1),
  exerciseType: z.enum(["multiple_choice", "listening_choice", "fill_blank"]),
  correct: z.boolean(),
  attemptedAt: z.string().datetime({ offset: true }),
}).superRefine((attempt, context) => {
  if (attempt.id !== exerciseAttemptId(attempt)) {
    context.addIssue({
      code: "custom",
      message: "Exercise attempt ID does not match its target and time",
      path: ["id"],
    });
  }
});

export type ExerciseAttempt = z.infer<typeof exerciseAttemptSchema>;
type AttemptTarget = z.infer<typeof attemptTargetSchema>;
type NewExerciseAttempt = Omit<ExerciseAttempt, "schemaVersion" | "id">;

export function exerciseAttemptId(target: AttemptTarget & { attemptedAt: string }): string {
  const value = attemptTargetSchema.extend({
    attemptedAt: z.string().datetime({ offset: true }),
  }).parse(target);
  return [
    value.collectionType,
    value.collectionId,
    value.contentVersion,
    value.exerciseId,
    value.attemptedAt,
  ].join(":");
}

export async function recordExerciseAttempt(input: NewExerciseAttempt): Promise<ExerciseAttempt> {
  const validated = exerciseAttemptSchema.parse({
    ...input,
    schemaVersion: 1,
    id: exerciseAttemptId(input),
  });
  const database = await openDatabase();
  const transaction = database.transaction(EXERCISE_ATTEMPTS_STORE, "readwrite");
  transaction.objectStore(EXERCISE_ATTEMPTS_STORE).put(validated);
  await transactionComplete(transaction);
  return validated;
}

export async function listExerciseAttempts(): Promise<ExerciseAttempt[]> {
  const database = await openDatabase();
  const stored = await requestResult<unknown[]>(
    database
      .transaction(EXERCISE_ATTEMPTS_STORE, "readonly")
      .objectStore(EXERCISE_ATTEMPTS_STORE)
      .getAll(),
  );
  return z.array(exerciseAttemptSchema).parse(stored).sort((a, b) =>
    b.attemptedAt.localeCompare(a.attemptedAt),
  );
}
