import { z } from "zod";

const DATABASE_NAME = "english-learning-app";
const DATABASE_VERSION = 1;
const STORE_NAME = "scenario-progress";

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

let databasePromise: Promise<IDBDatabase> | undefined;

function progressKey(scenarioId: string, contentVersion: string) {
  return `${scenarioId}:${contentVersion}`;
}

function openDatabase(): Promise<IDBDatabase> {
  if (!("indexedDB" in globalThis)) {
    return Promise.reject(new Error("IndexedDB is unavailable"));
  }

  databasePromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME, { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open IndexedDB"));
    request.onblocked = () => reject(new Error("IndexedDB upgrade is blocked"));
  });

  return databasePromise;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

export async function loadScenarioProgress(
  scenarioId: string,
  contentVersion: string,
): Promise<ScenarioProgress | undefined> {
  const database = await openDatabase();
  const request = database
    .transaction(STORE_NAME, "readonly")
    .objectStore(STORE_NAME)
    .get(progressKey(scenarioId, contentVersion));
  const stored = await requestResult<unknown>(request);
  return stored === undefined ? undefined : scenarioProgressSchema.parse(stored);
}

export async function saveScenarioProgress(progress: ScenarioProgress): Promise<void> {
  const validated = scenarioProgressSchema.parse(progress);
  const database = await openDatabase();

  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put({
      ...validated,
      key: progressKey(validated.scenarioId, validated.contentVersion),
    });
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error("Could not save learning progress"));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error("Learning progress save was aborted"));
  });
}
