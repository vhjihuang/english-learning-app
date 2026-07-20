import { describe, expect, it } from "vitest";

import {
  defaultLearningPreferences,
  learningPreferencesSchema,
  loadLearningPreferences,
  newExpressionLimit,
  preferredScenarioId,
  saveLearningPreferences,
} from "../src/learning/preferences.ts";

describe("learning preferences", () => {
  it("creates a valid default and rejects unknown time zones", () => {
    const preferences = defaultLearningPreferences(new Date("2026-07-20T01:00:00.000Z"));

    expect(preferences).toMatchObject({
      goal: "basic_communication_and_reading",
      dailyMinutes: 15,
      interest: "daily_life",
    });
    expect(learningPreferencesSchema.safeParse({
      ...preferences,
      timeZone: "Moon/Base-One",
    }).success).toBe(false);
  });

  it("maps preferences to the current course behavior", () => {
    expect(preferredScenarioId("daily_life")).toBe("dining");
    expect(preferredScenarioId("travel")).toBe("travel");
    expect(preferredScenarioId("work")).toBe("work");
    expect(newExpressionLimit(10)).toBe(2);
    expect(newExpressionLimit(15)).toBe(4);
    expect(newExpressionLimit(20)).toBe(4);
  });

  it("fails clearly when browser preferences storage is unavailable", () => {
    expect(loadLearningPreferences()).toBeUndefined();
    expect(() => saveLearningPreferences(defaultLearningPreferences())).toThrow(
      "LocalStorage is unavailable",
    );
  });
});
