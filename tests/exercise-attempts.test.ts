import { describe, expect, it } from "vitest";

import {
  exerciseAttemptId,
  exerciseAttemptSchema,
  listExerciseAttempts,
  recordExerciseAttempt,
} from "../src/learning/exercise-attempts.ts";

const attemptedAt = "2026-07-21T01:00:00.000Z";
const target = {
  collectionType: "scenario" as const,
  collectionId: "dining",
  contentVersion: "dining-v1",
  exerciseId: "dining-choice-order",
  attemptedAt,
};

describe("exercise attempts", () => {
  it("validates a minimal answer result without storing the learner answer", () => {
    const attempt = exerciseAttemptSchema.parse({
      ...target,
      schemaVersion: 1,
      id: exerciseAttemptId(target),
      exerciseType: "multiple_choice",
      correct: false,
    });

    expect(attempt.id).toContain("dining-choice-order");
    expect(attempt).not.toHaveProperty("answer");
    expect(() => exerciseAttemptSchema.parse({ ...attempt, id: "wrong-id" })).toThrow(
      "Exercise attempt ID does not match its target and time",
    );
  });

  it("fails clearly when IndexedDB is unavailable", async () => {
    const attempt = exerciseAttemptSchema.parse({
      ...target,
      schemaVersion: 1,
      id: exerciseAttemptId(target),
      exerciseType: "multiple_choice",
      correct: true,
    });

    await expect(recordExerciseAttempt({
      collectionType: attempt.collectionType,
      collectionId: attempt.collectionId,
      contentVersion: attempt.contentVersion,
      exerciseId: attempt.exerciseId,
      exerciseType: attempt.exerciseType,
      correct: attempt.correct,
      attemptedAt: attempt.attemptedAt,
    })).rejects.toThrow("IndexedDB is unavailable");
    await expect(listExerciseAttempts()).rejects.toThrow("IndexedDB is unavailable");
  });
});
