import { z } from "zod";

import {
  openDatabase,
  READING_PROGRESS_STORE,
  requestResult,
  transactionComplete,
} from "./database.ts";

export const readingProgressSchema = z
  .object({
    readingId: z.string().trim().min(1),
    contentVersion: z.string().trim().min(1),
    position: z.number().int().nonnegative(),
    completedExerciseIds: z.array(z.string().trim().min(1)),
    completedAt: z.string().datetime({ offset: true }).optional(),
    updatedAt: z.string().datetime({ offset: true }),
  })
  .superRefine(({ completedExerciseIds }, context) => {
    if (new Set(completedExerciseIds).size !== completedExerciseIds.length) {
      context.addIssue({
        code: "custom",
        message: "Completed reading exercise IDs must be unique",
        path: ["completedExerciseIds"],
      });
    }
  });

export type ReadingProgress = z.infer<typeof readingProgressSchema>;

function progressKey(readingId: string, contentVersion: string) {
  return `${readingId}:${contentVersion}`;
}

export async function loadReadingProgress(
  readingId: string,
  contentVersion: string,
): Promise<ReadingProgress | undefined> {
  const database = await openDatabase();
  const stored = await requestResult<unknown>(
    database
      .transaction(READING_PROGRESS_STORE, "readonly")
      .objectStore(READING_PROGRESS_STORE)
      .get(progressKey(readingId, contentVersion)),
  );
  return stored === undefined ? undefined : readingProgressSchema.parse(stored);
}

export async function saveReadingProgress(progress: ReadingProgress): Promise<void> {
  const validated = readingProgressSchema.parse(progress);
  const database = await openDatabase();
  const transaction = database.transaction(READING_PROGRESS_STORE, "readwrite");
  transaction.objectStore(READING_PROGRESS_STORE).put({
    ...validated,
    key: progressKey(validated.readingId, validated.contentVersion),
  });
  await transactionComplete(transaction);
}
