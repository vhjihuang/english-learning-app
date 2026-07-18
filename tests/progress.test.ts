import { describe, expect, it } from "vitest";

import {
  loadScenarioProgress,
  scenarioProgressSchema,
} from "../src/learning/progress.ts";

const validProgress = {
  scenarioId: "greeting",
  contentVersion: "greeting-v2",
  position: 3,
  completedExerciseIds: ["greeting-comprehension-first-day"],
  updatedAt: "2026-07-18T05:00:00.000Z",
};

describe("scenario progress schema", () => {
  it("accepts resumable local progress", () => {
    expect(scenarioProgressSchema.parse(validProgress)).toEqual(validProgress);
  });

  it("rejects invalid positions and duplicate completed exercises", () => {
    expect(() => scenarioProgressSchema.parse({ ...validProgress, position: -1 })).toThrow();
    expect(() =>
      scenarioProgressSchema.parse({
        ...validProgress,
        completedExerciseIds: ["exercise-1", "exercise-1"],
      }),
    ).toThrow("Completed exercise IDs must be unique");
  });

  it("fails clearly when IndexedDB is unavailable", async () => {
    await expect(loadScenarioProgress("greeting", "greeting-v2")).rejects.toThrow(
      "IndexedDB is unavailable",
    );
  });
});
