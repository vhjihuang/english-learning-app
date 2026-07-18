import { z } from "zod";

import {
  DAILY_SESSIONS_STORE,
  openDatabase,
  requestResult,
  transactionComplete,
} from "./database.ts";
import type { Scenario } from "../content/course.ts";
import type { ScenarioProgress } from "./progress.ts";
import type { ReviewCard } from "./review-store.ts";

const localDateSchema = z.iso.date();
const itemSchema = z.object({
  id: z.string().trim().min(1),
  kind: z.enum(["review", "new"]),
  scenarioId: z.string().trim().min(1),
  expressionId: z.string().trim().min(1),
  contentVersion: z.string().trim().min(1),
});

export const dailySessionSchema = z.object({
  localDate: localDateSchema,
  timeZone: z.string().trim().min(1),
  createdAt: z.string().datetime({ offset: true }),
  items: z.array(itemSchema).max(9),
}).superRefine(({ items }, context) => {
  if (new Set(items.map(({ id }) => id)).size !== items.length) {
    context.addIssue({
      code: "custom",
      message: "Daily session item IDs must be unique",
      path: ["items"],
    });
  }
});

export type DailySession = z.infer<typeof dailySessionSchema>;
export type DailySessionItem = z.infer<typeof itemSchema>;
type NewSessionScenario = Pick<Scenario, "id" | "contentVersion"> & {
  expressions: Array<Pick<Scenario["expressions"][number], "id">>;
};

export function buildDailySession(input: {
  localDate: string;
  timeZone: string;
  createdAt: string;
  dueCards: ReviewCard[];
  newItems: DailySessionItem[];
}): DailySession {
  const reviews = input.dueCards.slice(0, 5).map((card) => ({
    id: `review:${card.id}`,
    kind: "review" as const,
    scenarioId: card.scenarioId,
    expressionId: card.expressionId,
    contentVersion: card.contentVersion,
  }));
  const newLimit = Math.min(4, Math.max(0, 5 - reviews.length));
  return dailySessionSchema.parse({
    localDate: input.localDate,
    timeZone: input.timeZone,
    createdAt: input.createdAt,
    items: [...reviews, ...input.newItems.slice(0, newLimit)],
  });
}

export function selectNewSessionItems(input: {
  scenarios: NewSessionScenario[];
  progress: ScenarioProgress[];
  currentScenarioId: string;
  dueCards: ReviewCard[];
}): DailySessionItem[] {
  const progressByScenario = new Map(
    input.progress.map((item) => [`${item.scenarioId}:${item.contentVersion}`, item]),
  );
  const dueExpressionKeys = new Set(
    input.dueCards.map((card) => `${card.scenarioId}:${card.expressionId}`),
  );
  const currentScenario = input.scenarios.find(({ id }) => id === input.currentScenarioId);
  const nextUnstartedScenarios = input.scenarios.filter((scenario) =>
    scenario.id !== input.currentScenarioId
    && !progressByScenario.has(`${scenario.id}:${scenario.contentVersion}`),
  );
  const candidates = [currentScenario, ...nextUnstartedScenarios].filter(
    (scenario): scenario is NewSessionScenario => Boolean(scenario),
  );

  return candidates.flatMap((scenario) => {
    const progress = progressByScenario.get(`${scenario.id}:${scenario.contentVersion}`);
    if (progress?.completedAt) return [];

    return scenario.expressions
      .filter(({ id }) => !dueExpressionKeys.has(`${scenario.id}:${id}`))
      .map(({ id }) => ({
        id: `new:${id}`,
        kind: "new" as const,
        scenarioId: scenario.id,
        expressionId: id,
        contentVersion: scenario.contentVersion,
      }));
  });
}

function sessionKey(localDate: string) {
  return localDateSchema.parse(localDate);
}

export async function loadDailySession(localDate: string): Promise<DailySession | undefined> {
  const database = await openDatabase();
  const stored = await requestResult<unknown>(
    database.transaction(DAILY_SESSIONS_STORE, "readonly").objectStore(DAILY_SESSIONS_STORE).get(sessionKey(localDate)),
  );
  return stored === undefined ? undefined : dailySessionSchema.parse(stored);
}

export async function saveDailySession(session: DailySession): Promise<void> {
  const validated = dailySessionSchema.parse(session);
  const database = await openDatabase();
  const transaction = database.transaction(DAILY_SESSIONS_STORE, "readwrite");
  transaction.objectStore(DAILY_SESSIONS_STORE).put({ ...validated, key: sessionKey(validated.localDate) });
  await transactionComplete(transaction);
}

export async function getOrCreateDailySession(session: DailySession): Promise<DailySession> {
  const validated = dailySessionSchema.parse(session);
  const key = sessionKey(validated.localDate);
  const database = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(DAILY_SESSIONS_STORE, "readwrite");
    const store = transaction.objectStore(DAILY_SESSIONS_STORE);
    const request = store.get(key);
    let result: DailySession | undefined;
    let failure: unknown;

    request.onsuccess = () => {
      try {
        if (request.result === undefined) {
          store.add({ ...validated, key });
          result = validated;
        } else {
          result = dailySessionSchema.parse(request.result);
        }
      } catch (error) {
        failure = error;
        transaction.abort();
      }
    };
    request.onerror = () => {
      failure = request.error ?? new Error("Could not load daily session");
      transaction.abort();
    };
    transaction.oncomplete = () => result
      ? resolve(result)
      : reject(new Error("Could not create daily session"));
    transaction.onerror = () =>
      reject(failure ?? transaction.error ?? new Error("Could not save daily session"));
    transaction.onabort = () =>
      reject(failure ?? transaction.error ?? new Error("Daily session save was aborted"));
  });
}
