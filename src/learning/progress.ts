import { z } from "zod";

import {
  openDatabase,
  requestResult,
  SCENARIO_PROGRESS_STORE,
  transactionComplete,
} from "./database.ts";

export const scenarioProgressSchema = z
  .object({
    scenarioId: z.string().trim().min(1),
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
        message: "Completed exercise IDs must be unique",
        path: ["completedExerciseIds"],
      });
    }
  });

export type ScenarioProgress = z.infer<typeof scenarioProgressSchema>;

function progressKey(scenarioId: string, contentVersion: string) {
  return `${scenarioId}:${contentVersion}`;
}

export async function loadScenarioProgress(
  scenarioId: string,
  contentVersion: string,
): Promise<ScenarioProgress | undefined> {
  const database = await openDatabase();
  const request = database
    .transaction(SCENARIO_PROGRESS_STORE, "readonly")
    .objectStore(SCENARIO_PROGRESS_STORE)
    .get(progressKey(scenarioId, contentVersion));
  const stored = await requestResult<unknown>(request);
  return stored === undefined ? undefined : scenarioProgressSchema.parse(stored);
}

export async function saveScenarioProgress(progress: ScenarioProgress): Promise<void> {
  const validated = scenarioProgressSchema.parse(progress);
  const database = await openDatabase();
  const transaction = database.transaction(SCENARIO_PROGRESS_STORE, "readwrite");
  transaction.objectStore(SCENARIO_PROGRESS_STORE).put({
    ...validated,
    key: progressKey(validated.scenarioId, validated.contentVersion),
  });
  await transactionComplete(transaction);
}
