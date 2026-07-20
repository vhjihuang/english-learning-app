import { z } from "zod";

import { DEFAULT_TIME_ZONE } from "./review.ts";

export const learningPreferencesSchema = z.object({
  schemaVersion: z.literal(1),
  goal: z.literal("basic_communication_and_reading"),
  dailyMinutes: z.union([z.literal(10), z.literal(15), z.literal(20)]),
  interest: z.enum(["daily_life", "travel", "work"]),
  timeZone: z.string().trim().min(1).refine((value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value }).format();
      return true;
    } catch {
      return false;
    }
  }, "Invalid IANA time zone"),
  completedAt: z.string().datetime({ offset: true }),
});

export type LearningPreferences = z.infer<typeof learningPreferencesSchema>;

const STORAGE_KEY = "english-learning-app:preferences";

export function defaultLearningPreferences(now = new Date()): LearningPreferences {
  const systemTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_TIME_ZONE;
  return learningPreferencesSchema.parse({
    schemaVersion: 1,
    goal: "basic_communication_and_reading",
    dailyMinutes: 15,
    interest: "daily_life",
    timeZone: systemTimeZone,
    completedAt: now.toISOString(),
  });
}

export function loadLearningPreferences(): LearningPreferences | undefined {
  if (!("localStorage" in globalThis)) return undefined;
  try {
    const stored = globalThis.localStorage.getItem(STORAGE_KEY);
    return stored ? learningPreferencesSchema.parse(JSON.parse(stored)) : undefined;
  } catch {
    return undefined;
  }
}

export function saveLearningPreferences(preferences: LearningPreferences): void {
  if (!("localStorage" in globalThis)) throw new Error("LocalStorage is unavailable");
  globalThis.localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(learningPreferencesSchema.parse(preferences)),
  );
}

export function preferredScenarioId(interest: LearningPreferences["interest"]): string {
  return {
    daily_life: "dining",
    travel: "travel",
    work: "work",
  }[interest];
}

export function newExpressionLimit(dailyMinutes: LearningPreferences["dailyMinutes"]): number {
  return dailyMinutes === 10 ? 2 : 4;
}
