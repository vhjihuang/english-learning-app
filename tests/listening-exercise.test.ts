import { describe, expect, it } from "vitest";

import { publishedScenarios } from "../src/content/scenarios.ts";
import { deriveListeningChoiceExercise } from "../src/learning/listening-exercise.ts";

describe("listening choice exercises", () => {
  it("stably derives one unambiguous exercise from every published scenario", () => {
    for (const scenario of publishedScenarios) {
      const exercise = deriveListeningChoiceExercise(scenario);
      const source = scenario.expressions.find(({ id }) => id === exercise.audioName);

      expect(source).toBeDefined();
      expect(exercise.text).toBe(source?.text);
      expect(exercise.correctAnswer).toBe(source?.textZh);
      expect(exercise.targetWords).toEqual(source?.targetWords);
      expect(exercise.options).toHaveLength(3);
      expect(new Set(exercise.options)).toHaveLength(3);
      expect(exercise.options.filter((option) => option === exercise.correctAnswer)).toHaveLength(1);
      expect(deriveListeningChoiceExercise(scenario)).toEqual(exercise);
    }
  });
});
