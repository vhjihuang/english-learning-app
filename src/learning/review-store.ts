import { z } from "zod";

import {
  openDatabase,
  requestResult,
  REVIEW_CARDS_STORE,
  REVIEW_DATE_INDEX,
  transactionComplete,
} from "./database.ts";
import { localDateForInstant, scheduleNewReview, type ReviewBox } from "./review.ts";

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

type InitialReviewCardsInput = {
  scenarioId: string;
  contentVersion: string;
  expressionIds: string[];
  completedAt: string;
};

export function createInitialReviewCards(input: InitialReviewCardsInput): ReviewCard[] {
  const completedAt = z.string().datetime({ offset: true }).parse(input.completedAt);
  const reviewedOn = localDateForInstant(new Date(completedAt));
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
