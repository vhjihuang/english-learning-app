import { z } from "zod";

import {
  openDatabase,
  requestResult,
  REVIEW_CARDS_STORE,
  REVIEW_DATE_INDEX,
  REVIEW_LOGS_STORE,
  transactionComplete,
} from "./database.ts";
import {
  localDateForInstant,
  scheduleNewReview,
  scheduleReview,
  type ReviewBox,
  type ReviewGrade,
} from "./review.ts";

const localDateSchema = z.iso.date();

export const reviewCardSchema = z.object({
  id: z.string().trim().min(1),
  scenarioId: z.string().trim().min(1),
  expressionId: z.string().trim().min(1),
  contentVersion: z.string().trim().min(1),
  box: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  nextReviewDate: localDateSchema,
  lastReviewedAt: z.string().datetime({ offset: true }),
  createdAt: z.string().datetime({ offset: true }),
});

export type ReviewCard = z.infer<typeof reviewCardSchema> & { box: ReviewBox };

export const reviewLogSchema = z.object({
  id: z.string().trim().min(1),
  reviewCardId: z.string().trim().min(1),
  grade: z.enum(["again", "hard", "good"]),
  reviewedAt: z.string().datetime({ offset: true }),
  previousBox: reviewCardSchema.shape.box,
  nextBox: reviewCardSchema.shape.box,
  previousNextReviewDate: localDateSchema,
  nextReviewDate: localDateSchema,
});

export type ReviewLog = z.infer<typeof reviewLogSchema>;

type InitialReviewCardsInput = {
  scenarioId: string;
  contentVersion: string;
  expressionIds: string[];
  completedAt: string;
  timeZone: string;
};

export function createInitialReviewCards(input: InitialReviewCardsInput): ReviewCard[] {
  const completedAt = z.string().datetime({ offset: true }).parse(input.completedAt);
  const reviewedOn = localDateForInstant(new Date(completedAt), input.timeZone);
  const schedule = scheduleNewReview(reviewedOn);

  return input.expressionIds.map((expressionId) =>
    reviewCardSchema.parse({
      id: `${input.scenarioId}:${expressionId}`,
      scenarioId: input.scenarioId,
      expressionId,
      contentVersion: input.contentVersion,
      box: schedule.box,
      nextReviewDate: schedule.nextReviewDate,
      lastReviewedAt: completedAt,
      createdAt: completedAt,
    }),
  );
}

export function applyReviewGrade(
  storedCard: ReviewCard,
  grade: ReviewGrade,
  reviewedAt: string,
  timeZone: string,
): { card: ReviewCard; log: ReviewLog } {
  const card = reviewCardSchema.parse(storedCard);
  const validatedGrade = z.enum(["again", "hard", "good"]).parse(grade);
  const validatedReviewedAt = z.string().datetime({ offset: true }).parse(reviewedAt);
  if (Date.parse(validatedReviewedAt) <= Date.parse(card.lastReviewedAt)) {
    throw new Error("Review time must be newer than the previous review");
  }

  const schedule = scheduleReview(
    card.box,
    validatedGrade,
    localDateForInstant(new Date(validatedReviewedAt), timeZone),
  );
  const updatedCard = reviewCardSchema.parse({
    ...card,
    box: schedule.box,
    nextReviewDate: schedule.nextReviewDate,
    lastReviewedAt: validatedReviewedAt,
  });
  const log = reviewLogSchema.parse({
    id: `${card.id}:${validatedReviewedAt}`,
    reviewCardId: card.id,
    grade: validatedGrade,
    reviewedAt: validatedReviewedAt,
    previousBox: card.box,
    nextBox: updatedCard.box,
    previousNextReviewDate: card.nextReviewDate,
    nextReviewDate: updatedCard.nextReviewDate,
  });
  return { card: updatedCard, log };
}

export async function ensureReviewCards(cards: ReviewCard[]): Promise<void> {
  const uniqueCards = [...new Map(cards.map((card) => {
    const validated = reviewCardSchema.parse(card);
    return [validated.id, validated] as const;
  })).values()];
  if (uniqueCards.length === 0) return;

  const database = await openDatabase();
  const transaction = database.transaction(REVIEW_CARDS_STORE, "readwrite");
  const store = transaction.objectStore(REVIEW_CARDS_STORE);
  for (const card of uniqueCards) {
    const request = store.get(card.id);
    request.onsuccess = () => {
      if (request.result === undefined) store.add(card);
    };
  }
  await transactionComplete(transaction);
}

export async function listDueReviewCards(today: string, limit = 5): Promise<ReviewCard[]> {
  const validatedDate = localDateSchema.parse(today);
  const validatedLimit = z.number().int().min(1).max(100).parse(limit);
  const database = await openDatabase();
  const request = database
    .transaction(REVIEW_CARDS_STORE, "readonly")
    .objectStore(REVIEW_CARDS_STORE)
    .index(REVIEW_DATE_INDEX)
    .getAll(IDBKeyRange.upperBound(validatedDate), validatedLimit);
  return z.array(reviewCardSchema).parse(await requestResult(request));
}

export async function listReviewCards(): Promise<ReviewCard[]> {
  const database = await openDatabase();
  const request = database
    .transaction(REVIEW_CARDS_STORE, "readonly")
    .objectStore(REVIEW_CARDS_STORE)
    .getAll();
  return z.array(reviewCardSchema).parse(await requestResult(request));
}

export async function listReviewLogs(): Promise<ReviewLog[]> {
  const database = await openDatabase();
  const request = database
    .transaction(REVIEW_LOGS_STORE, "readonly")
    .objectStore(REVIEW_LOGS_STORE)
    .getAll();
  return z.array(reviewLogSchema).parse(await requestResult(request)).sort((a, b) =>
    b.reviewedAt.localeCompare(a.reviewedAt),
  );
}

export async function recordReview(
  reviewCardId: string,
  grade: ReviewGrade,
  reviewedAt: string,
  timeZone: string,
): Promise<ReviewCard> {
  const cardId = z.string().trim().min(1).parse(reviewCardId);
  const validatedGrade = z.enum(["again", "hard", "good"]).parse(grade);
  const validatedReviewedAt = z.string().datetime({ offset: true }).parse(reviewedAt);
  const logId = `${cardId}:${validatedReviewedAt}`;
  const database = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(
      [REVIEW_CARDS_STORE, REVIEW_LOGS_STORE],
      "readwrite",
    );
    const cards = transaction.objectStore(REVIEW_CARDS_STORE);
    const logs = transaction.objectStore(REVIEW_LOGS_STORE);
    const cardRequest = cards.get(cardId);
    const logRequest = logs.get(logId);
    let storedCard: unknown;
    let storedLog: unknown;
    let completedRequests = 0;
    let result: ReviewCard | undefined;
    let failure: unknown;

    const update = () => {
      completedRequests += 1;
      if (completedRequests < 2) return;
      try {
        const card = reviewCardSchema.parse(storedCard);
        if (storedLog !== undefined) {
          reviewLogSchema.parse(storedLog);
          result = card;
          return;
        }
        const review = applyReviewGrade(card, validatedGrade, validatedReviewedAt, timeZone);
        cards.put(review.card);
        logs.add(review.log);
        result = review.card;
      } catch (error) {
        failure = error;
        transaction.abort();
      }
    };

    cardRequest.onsuccess = () => {
      storedCard = cardRequest.result;
      update();
    };
    logRequest.onsuccess = () => {
      storedLog = logRequest.result;
      update();
    };
    transaction.oncomplete = () =>
      result ? resolve(result) : reject(new Error("Review card was not found"));
    transaction.onerror = () =>
      reject(transaction.error ?? new Error("Could not save review result"));
    transaction.onabort = () =>
      reject(failure ?? transaction.error ?? new Error("Review result save was aborted"));
  });
}
