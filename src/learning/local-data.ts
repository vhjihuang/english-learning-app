import { z } from "zod";

import { contentFeedbackSchema } from "./content-feedback.ts";
import { dailySessionSchema, type DailySession } from "./daily-session.ts";
import {
  CONTENT_FEEDBACK_STORE,
  DAILY_SESSIONS_STORE,
  EXERCISE_ATTEMPTS_STORE,
  openDatabase,
  READING_PROGRESS_STORE,
  requestResult,
  REVIEW_CARDS_STORE,
  REVIEW_LOGS_STORE,
  SCENARIO_PROGRESS_STORE,
  transactionComplete,
} from "./database.ts";
import { exerciseAttemptSchema } from "./exercise-attempts.ts";
import {
  learningPreferencesSchema,
  loadLearningPreferences,
  saveLearningPreferences,
} from "./preferences.ts";
import { readingProgressSchema, type ReadingProgress } from "./reading-progress.ts";
import { scenarioProgressSchema, type ScenarioProgress } from "./progress.ts";
import { reviewCardSchema, reviewLogSchema } from "./review-store.ts";

export const MAX_LOCAL_SNAPSHOT_BYTES = 5 * 1024 * 1024;
export const MAX_LOCAL_RECORDS_PER_COLLECTION = 10_000;

const localLearningDataSchema = z.object({
  scenarioProgress: z.array(scenarioProgressSchema).max(MAX_LOCAL_RECORDS_PER_COLLECTION),
  readingProgress: z.array(readingProgressSchema).max(MAX_LOCAL_RECORDS_PER_COLLECTION),
  reviewCards: z.array(reviewCardSchema).max(MAX_LOCAL_RECORDS_PER_COLLECTION),
  reviewLogs: z.array(reviewLogSchema).max(MAX_LOCAL_RECORDS_PER_COLLECTION),
  dailySessions: z.array(dailySessionSchema).max(MAX_LOCAL_RECORDS_PER_COLLECTION),
  contentFeedback: z.array(contentFeedbackSchema).max(MAX_LOCAL_RECORDS_PER_COLLECTION),
  exerciseAttempts: z.array(exerciseAttemptSchema).max(MAX_LOCAL_RECORDS_PER_COLLECTION),
});

export const localLearningSnapshotSchema = z.object({
  schemaVersion: z.literal(1),
  exportedAt: z.string().datetime({ offset: true }),
  preferences: learningPreferencesSchema.optional(),
  data: localLearningDataSchema,
});

export type LocalLearningData = z.infer<typeof localLearningDataSchema>;
export type LocalLearningSnapshot = z.infer<typeof localLearningSnapshotSchema>;

export async function parseLocalLearningSnapshotFile(
  file: Pick<File, "size" | "text">,
): Promise<LocalLearningSnapshot> {
  if (file.size > MAX_LOCAL_SNAPSHOT_BYTES) {
    throw new Error("Learning data file exceeds 5 MB");
  }
  return localLearningSnapshotSchema.parse(JSON.parse(await file.text()));
}

function later<T>(first: T, second: T, date: (value: T) => string): T {
  return Date.parse(date(second)) > Date.parse(date(first)) ? second : first;
}

function firstDate(first?: string, second?: string): string | undefined {
  if (!first) return second;
  if (!second) return first;
  return Date.parse(first) <= Date.parse(second) ? first : second;
}

function lastDate(values: string[]): string | undefined {
  return values.reduce<string | undefined>((latest, value) =>
    !latest || Date.parse(value) > Date.parse(latest) ? value : latest, undefined);
}

function mergeProgress<T extends ScenarioProgress | ReadingProgress>(first: T, second: T): T {
  return {
    ...later(first, second, ({ updatedAt }) => updatedAt),
    position: Math.max(first.position, second.position),
    completedExerciseIds: [...new Set([
      ...first.completedExerciseIds,
      ...second.completedExerciseIds,
    ])],
    completedAt: firstDate(first.completedAt, second.completedAt),
    updatedAt: later(first, second, ({ updatedAt }) => updatedAt).updatedAt,
  } as T;
}

function mergeDailySession(first: DailySession, second: DailySession): DailySession {
  const completedCount = (session: DailySession) =>
    session.items.filter(({ completedAt }) => completedAt).length;
  const primary = completedCount(second) > completedCount(first) ? second : first;
  const other = primary === first ? second : first;
  const items = primary.items.map((item) => {
    const matching = other.items.find(({ id }) => id === item.id);
    return {
      ...item,
      completedAt: firstDate(item.completedAt, matching?.completedAt),
    };
  });
  const allComplete = items.length > 0 && items.every(({ completedAt }) => completedAt);

  return dailySessionSchema.parse({
    ...primary,
    items,
    completedAt: allComplete
      ? firstDate(first.completedAt, second.completedAt)
        ?? lastDate(items.map(({ completedAt }) => completedAt!))
      : undefined,
  });
}

function mergeById<T>(
  current: T[],
  imported: T[],
  id: (value: T) => string,
  merge: (first: T, second: T) => T = (first) => first,
): T[] {
  const values = new Map(current.map((value) => [id(value), value]));
  for (const value of imported) {
    const stored = values.get(id(value));
    values.set(id(value), stored ? merge(stored, value) : value);
  }
  return [...values.values()];
}

export function mergeLocalLearningData(
  currentInput: LocalLearningData,
  importedInput: LocalLearningData,
): LocalLearningData {
  const current = localLearningDataSchema.parse(currentInput);
  const imported = localLearningDataSchema.parse(importedInput);

  return localLearningDataSchema.parse({
    scenarioProgress: mergeById(
      current.scenarioProgress,
      imported.scenarioProgress,
      ({ scenarioId, contentVersion }) => `${scenarioId}:${contentVersion}`,
      mergeProgress,
    ),
    readingProgress: mergeById(
      current.readingProgress,
      imported.readingProgress,
      ({ readingId, contentVersion }) => `${readingId}:${contentVersion}`,
      mergeProgress,
    ),
    reviewCards: mergeById(
      current.reviewCards,
      imported.reviewCards,
      ({ id }) => id,
      (first, second) => {
        if (first.lastReviewedAt === second.lastReviewedAt) {
          return first.box <= second.box ? first : second;
        }
        return later(first, second, ({ lastReviewedAt }) => lastReviewedAt);
      },
    ),
    reviewLogs: mergeById(current.reviewLogs, imported.reviewLogs, ({ id }) => id),
    dailySessions: mergeById(
      current.dailySessions,
      imported.dailySessions,
      ({ localDate }) => localDate,
      mergeDailySession,
    ),
    contentFeedback: mergeById(
      current.contentFeedback,
      imported.contentFeedback,
      ({ id }) => id,
      (first, second) => later(first, second, ({ updatedAt }) => updatedAt),
    ),
    exerciseAttempts: mergeById(
      current.exerciseAttempts,
      imported.exerciseAttempts,
      ({ id }) => id,
    ),
  });
}

async function readLocalLearningData(): Promise<LocalLearningData> {
  const database = await openDatabase();
  const transaction = database.transaction([
    SCENARIO_PROGRESS_STORE,
    READING_PROGRESS_STORE,
    REVIEW_CARDS_STORE,
    REVIEW_LOGS_STORE,
    DAILY_SESSIONS_STORE,
    CONTENT_FEEDBACK_STORE,
    EXERCISE_ATTEMPTS_STORE,
  ], "readonly");
  const complete = transactionComplete(transaction);
  const values = await Promise.all([
    requestResult(transaction.objectStore(SCENARIO_PROGRESS_STORE).getAll()),
    requestResult(transaction.objectStore(READING_PROGRESS_STORE).getAll()),
    requestResult(transaction.objectStore(REVIEW_CARDS_STORE).getAll()),
    requestResult(transaction.objectStore(REVIEW_LOGS_STORE).getAll()),
    requestResult(transaction.objectStore(DAILY_SESSIONS_STORE).getAll()),
    requestResult(transaction.objectStore(CONTENT_FEEDBACK_STORE).getAll()),
    requestResult(transaction.objectStore(EXERCISE_ATTEMPTS_STORE).getAll()),
  ]);
  await complete;
  return localLearningDataSchema.parse({
    scenarioProgress: values[0],
    readingProgress: values[1],
    reviewCards: values[2],
    reviewLogs: values[3],
    dailySessions: values[4],
    contentFeedback: values[5],
    exerciseAttempts: values[6],
  });
}

export async function exportLocalLearningSnapshot(
  now = new Date(),
): Promise<LocalLearningSnapshot> {
  return localLearningSnapshotSchema.parse({
    schemaVersion: 1,
    exportedAt: now.toISOString(),
    preferences: loadLearningPreferences(),
    data: await readLocalLearningData(),
  });
}

export async function importLocalLearningSnapshot(
  input: unknown,
): Promise<{ preferencesImported: boolean }> {
  const imported = localLearningSnapshotSchema.parse(input);
  const merged = mergeLocalLearningData(await readLocalLearningData(), imported.data);
  const database = await openDatabase();
  const transaction = database.transaction([
    SCENARIO_PROGRESS_STORE,
    READING_PROGRESS_STORE,
    REVIEW_CARDS_STORE,
    REVIEW_LOGS_STORE,
    DAILY_SESSIONS_STORE,
    CONTENT_FEEDBACK_STORE,
    EXERCISE_ATTEMPTS_STORE,
  ], "readwrite");

  for (const item of merged.scenarioProgress) {
    transaction.objectStore(SCENARIO_PROGRESS_STORE).put({
      ...item,
      key: `${item.scenarioId}:${item.contentVersion}`,
    });
  }
  for (const item of merged.readingProgress) {
    transaction.objectStore(READING_PROGRESS_STORE).put({
      ...item,
      key: `${item.readingId}:${item.contentVersion}`,
    });
  }
  for (const item of merged.reviewCards) {
    transaction.objectStore(REVIEW_CARDS_STORE).put(item);
  }
  for (const item of merged.reviewLogs) {
    transaction.objectStore(REVIEW_LOGS_STORE).put(item);
  }
  for (const item of merged.dailySessions) {
    transaction.objectStore(DAILY_SESSIONS_STORE).put({ ...item, key: item.localDate });
  }
  for (const item of merged.contentFeedback) {
    transaction.objectStore(CONTENT_FEEDBACK_STORE).put(item);
  }
  for (const item of merged.exerciseAttempts) {
    transaction.objectStore(EXERCISE_ATTEMPTS_STORE).put(item);
  }
  await transactionComplete(transaction);

  if (!imported.preferences) return { preferencesImported: false };
  try {
    saveLearningPreferences(imported.preferences);
    return { preferencesImported: true };
  } catch {
    return { preferencesImported: false };
  }
}
