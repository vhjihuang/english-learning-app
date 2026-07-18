import { describe, expect, it } from "vitest";

import {
  createInitialReviewCards,
  listDueReviewCards,
  reviewCardSchema,
} from "../src/learning/review-store.ts";

describe("review card storage model", () => {
  it("creates one next-day box-one card per expression", () => {
    const cards = createInitialReviewCards({
      scenarioId: "greeting",
      contentVersion: "greeting-v2",
      expressionIds: ["hello", "nice-to-meet-you"],
      completedAt: "2026-07-18T05:00:00.000Z",
    });

    expect(cards).toHaveLength(2);
    expect(cards[0]).toMatchObject({
      id: "greeting:hello",
      box: 1,
      nextReviewDate: "2026-07-19",
      lastReviewedAt: "2026-07-18T05:00:00.000Z",
    });
  });

  it("rejects malformed stored dates and boxes", () => {
    const [card] = createInitialReviewCards({
      scenarioId: "greeting",
      contentVersion: "greeting-v2",
      expressionIds: ["hello"],
      completedAt: "2026-07-18T05:00:00.000Z",
    });

    expect(() => reviewCardSchema.parse({ ...card, nextReviewDate: "2026-02-30" })).toThrow();
    expect(() => reviewCardSchema.parse({ ...card, box: 6 })).toThrow();
  });

  it("fails clearly when IndexedDB is unavailable", async () => {
    await expect(listDueReviewCards("2026-07-19")).rejects.toThrow(
      "IndexedDB is unavailable",
    );
  });
});
