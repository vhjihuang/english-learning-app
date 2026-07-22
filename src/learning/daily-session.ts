import { z } from "zod";

import {
  DAILY_SESSIONS_STORE,
  openDatabase,
  requestResult,
  transactionComplete,
} from "./database.ts";
import type { Scenario } from "../content/course.ts";
import type { Reading } from "../content/reading.ts";
import type { ReadingProgress } from "./reading-progress.ts";
import type { ScenarioProgress } from "./progress.ts";
import type { ReviewCard, ReviewLog } from "./review-store.ts";

const localDateSchema = z.iso.date();
const completedAtSchema = z.string().datetime({ offset: true }).optional();
const expressionItemSchema = z.object({
  id: z.string().trim().min(1),
  kind: z.enum(["review", "new"]),
  scenarioId: z.string().trim().min(1),
  expressionId: z.string().trim().min(1),
  contentVersion: z.string().trim().min(1),
  completedAt: completedAtSchema,
});
const readingItemSchema = z.object({
  id: z.string().trim().min(1),
  kind: z.literal("reading"),
  readingId: z.string().trim().min(1),
  contentVersion: z.string().trim().min(1),
  completedAt: completedAtSchema,
});
const itemSchema = z.discriminatedUnion("kind", [
  expressionItemSchema,
  readingItemSchema,
]);

export const dailySessionSchema = z.object({
  localDate: localDateSchema,
  timeZone: z.string().trim().min(1),
  createdAt: z.string().datetime({ offset: true }),
  items: z.array(itemSchema).max(9),
  completedAt: completedAtSchema,
}).superRefine(({ items, completedAt }, context) => {
  if (new Set(items.map(({ id }) => id)).size !== items.length) {
    context.addIssue({
      code: "custom",
      message: "Daily session item IDs must be unique",
      path: ["items"],
    });
  }
  if (completedAt && (items.length === 0 || items.some((item) => !item.completedAt))) {
    context.addIssue({
      code: "custom",
      message: "A completed daily session requires every assigned item to be complete",
      path: ["completedAt"],
    });
  }
});

export type DailySession = z.infer<typeof dailySessionSchema>;
export type DailySessionItem = z.infer<typeof itemSchema>;
export type DailyReadingSessionItem = z.infer<typeof readingItemSchema>;
type NewSessionScenario = Pick<Scenario, "id" | "contentVersion"> & {
  expressions: Array<Pick<Scenario["expressions"][number], "id">>;
};
type SessionScenario = Pick<Scenario, "id" | "contentVersion">;
type SessionReading = Pick<Reading, "id" | "contentVersion" | "linkedScenarioIds">;

export function prioritizeDueReviewCards(
  cards: ReviewCard[],
  logs: ReviewLog[],
): ReviewCard[] {
  const difficultyByCard = new Map<string, { count: number; latestAt: string }>();
  const latestGoodByCard = new Map<string, string>();

  for (const log of logs) {
    if (log.grade !== "good") continue;
    const latest = latestGoodByCard.get(log.reviewCardId) ?? "";
    if (log.reviewedAt > latest) latestGoodByCard.set(log.reviewCardId, log.reviewedAt);
  }
  for (const log of logs) {
    if (log.grade === "good" || log.reviewedAt <= (latestGoodByCard.get(log.reviewCardId) ?? "")) {
      continue;
    }
    const current = difficultyByCard.get(log.reviewCardId) ?? { count: 0, latestAt: "" };
    difficultyByCard.set(log.reviewCardId, {
      count: current.count + 1,
      latestAt: log.reviewedAt > current.latestAt ? log.reviewedAt : current.latestAt,
    });
  }

  return [...cards].sort((a, b) => {
    const aDifficulty = difficultyByCard.get(a.id) ?? { count: 0, latestAt: "" };
    const bDifficulty = difficultyByCard.get(b.id) ?? { count: 0, latestAt: "" };
    return bDifficulty.count - aDifficulty.count
      || bDifficulty.latestAt.localeCompare(aDifficulty.latestAt)
      || a.nextReviewDate.localeCompare(b.nextReviewDate)
      || a.id.localeCompare(b.id);
  });
}

export function buildDailySession(input: {
  localDate: string;
  timeZone: string;
  createdAt: string;
  dueCards: ReviewCard[];
  newItems: DailySessionItem[];
  newItemLimit?: number;
  readingItem?: DailyReadingSessionItem;
}): DailySession {
  const reviews = input.dueCards.slice(0, 5).map((card) => ({
    id: `review:${card.id}`,
    kind: "review" as const,
    scenarioId: card.scenarioId,
    expressionId: card.expressionId,
    contentVersion: card.contentVersion,
  }));
  const newLimit = Math.min(4, Math.max(0, input.newItemLimit ?? 4), 5 - reviews.length);
  const learningItems = input.readingItem && newLimit > 0
    ? [input.readingItem]
    : input.newItems.slice(0, newLimit);
  return dailySessionSchema.parse({
    localDate: input.localDate,
    timeZone: input.timeZone,
    createdAt: input.createdAt,
    items: [...reviews, ...learningItems],
  });
}

export function selectReadingSessionItem(input: {
  readings: SessionReading[];
  scenarios: SessionScenario[];
  scenarioProgress: ScenarioProgress[];
  readingProgress: ReadingProgress[];
}): DailyReadingSessionItem | undefined {
  const completedScenarios = new Set(
    input.scenarioProgress
      .filter(({ completedAt }) => completedAt)
      .map(({ scenarioId, contentVersion }) => `${scenarioId}:${contentVersion}`),
  );
  const completedReadings = new Set(
    input.readingProgress
      .filter(({ completedAt }) => completedAt)
      .map(({ readingId, contentVersion }) => `${readingId}:${contentVersion}`),
  );
  const reading = input.readings.find((item) =>
    !completedReadings.has(`${item.id}:${item.contentVersion}`)
    && item.linkedScenarioIds.every((scenarioId) =>
      input.scenarios.some((scenario) =>
        scenario.id === scenarioId
        && completedScenarios.has(`${scenario.id}:${scenario.contentVersion}`),
      ),
    ),
  );

  return reading
    ? {
        id: `reading:${reading.id}`,
        kind: "reading",
        readingId: reading.id,
        contentVersion: reading.contentVersion,
      }
    : undefined;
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

export function selectCompletedDailySessionItemIds(input: {
  session: DailySession;
  dueCards: ReviewCard[];
  scenarioProgress: ScenarioProgress[];
  readingProgress: ReadingProgress[];
}): string[] {
  const dueCardIds = new Set(input.dueCards.map(({ id }) => id));
  const completedScenarios = new Set(
    input.scenarioProgress
      .filter(({ completedAt }) => completedAt)
      .map(({ scenarioId, contentVersion }) => `${scenarioId}:${contentVersion}`),
  );
  const completedReadings = new Set(
    input.readingProgress
      .filter(({ completedAt }) => completedAt)
      .map(({ readingId, contentVersion }) => `${readingId}:${contentVersion}`),
  );

  return input.session.items.flatMap((item) => {
    if (item.completedAt) return [];
    if (item.kind === "review") {
      return dueCardIds.has(item.id.slice("review:".length)) ? [] : [item.id];
    }
    if (item.kind === "new") {
      return completedScenarios.has(`${item.scenarioId}:${item.contentVersion}`)
        ? [item.id]
        : [];
    }
    if (item.kind === "reading") {
      return completedReadings.has(`${item.readingId}:${item.contentVersion}`)
        ? [item.id]
        : [];
    }
    return [];
  });
}

export function withCompletedDailySessionItems(
  session: DailySession,
  itemIds: string[],
  completedAt: string,
): DailySession {
  const validated = dailySessionSchema.parse(session);
  const ids = new Set(z.array(z.string().trim().min(1)).parse(itemIds));
  const timestamp = z.string().datetime({ offset: true }).parse(completedAt);
  const items = validated.items.map((item) =>
    ids.has(item.id) && !item.completedAt ? { ...item, completedAt: timestamp } : item,
  );

  return dailySessionSchema.parse({
    ...validated,
    items,
    completedAt:
      items.length > 0 && items.every((item) => item.completedAt)
        ? validated.completedAt ?? timestamp
        : validated.completedAt,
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

export async function listDailySessions(): Promise<DailySession[]> {
  const database = await openDatabase();
  const stored = await requestResult<unknown[]>(
    database.transaction(DAILY_SESSIONS_STORE, "readonly").objectStore(DAILY_SESSIONS_STORE).getAll(),
  );
  return z.array(dailySessionSchema).parse(stored).sort((a, b) =>
    b.localDate.localeCompare(a.localDate),
  );
}

export async function saveDailySession(session: DailySession): Promise<void> {
  const validated = dailySessionSchema.parse(session);
  const database = await openDatabase();
  const transaction = database.transaction(DAILY_SESSIONS_STORE, "readwrite");
  transaction.objectStore(DAILY_SESSIONS_STORE).put({ ...validated, key: sessionKey(validated.localDate) });
  await transactionComplete(transaction);
}

export async function completeDailySessionItems(
  localDate: string,
  itemIds: string[],
  completedAt: string,
): Promise<DailySession | undefined> {
  const key = sessionKey(localDate);
  const database = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(DAILY_SESSIONS_STORE, "readwrite");
    const store = transaction.objectStore(DAILY_SESSIONS_STORE);
    const request = store.get(key);
    let result: DailySession | undefined;
    let failure: unknown;

    request.onsuccess = () => {
      try {
        if (request.result === undefined) return;
        result = withCompletedDailySessionItems(request.result, itemIds, completedAt);
        store.put({ ...result, key });
      } catch (error) {
        failure = error;
        transaction.abort();
      }
    };
    request.onerror = () => {
      failure = request.error ?? new Error("Could not load daily session");
      transaction.abort();
    };
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () =>
      reject(failure ?? transaction.error ?? new Error("Could not save daily session completion"));
    transaction.onabort = () =>
      reject(failure ?? transaction.error ?? new Error("Daily session completion was aborted"));
  });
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
