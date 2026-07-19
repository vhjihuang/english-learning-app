import { describe, expect, it } from "vitest";

import {
  loadReadingProgress,
  readingProgressSchema,
} from "../src/learning/reading-progress.ts";

const validProgress = {
  readingId: "city-day",
  contentVersion: "city-day-v1",
  position: 2,
  completedExerciseIds: ["city-day-comprehension-lin"],
  updatedAt: "2026-07-19T11:00:00.000Z",
};

describe("reading progress schema", () => {
  it("accepts resumable reading progress", () => {
    expect(readingProgressSchema.parse(validProgress)).toEqual(validProgress);
  });

  it("rejects invalid positions and duplicate completed exercises", () => {
    expect(() => readingProgressSchema.parse({ ...validProgress, position: -1 })).toThrow();
    expect(() =>
      readingProgressSchema.parse({
        ...validProgress,
        completedExerciseIds: ["exercise-1", "exercise-1"],
      }),
    ).toThrow("Completed reading exercise IDs must be unique");
  });

  it("fails clearly when IndexedDB is unavailable", async () => {
    await expect(loadReadingProgress("city-day", "city-day-v1")).rejects.toThrow(
      "IndexedDB is unavailable",
    );
  });
});
