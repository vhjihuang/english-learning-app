import { describe, expect, it } from "vitest";

import {
  applyReviewGrade,
  createInitialReviewCards,
  listDueReviewCards,
  listReviewLogs,
  reviewCardSchema,
} from "../src/learning/review-store.ts";

describe("review card storage model", () => {
  it("creates one next-day box-one card per expression", () => {
    const cards = createInitialReviewCards({
      scenarioId: "greeting",
      contentVersion: "greeting-v2",
      expressionIds: ["hello", "nice-to-meet-you"],
      completedAt: "2026-07-18T05:00:00.000Z",
      timeZone: "Asia/Shanghai",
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
      timeZone: "Asia/Shanghai",
    });

    expect(() => reviewCardSchema.parse({ ...card, nextReviewDate: "2026-02-30" })).toThrow();
    expect(() => reviewCardSchema.parse({ ...card, box: 6 })).toThrow();
  });

  it("updates the card and creates an auditable review log", () => {
    const [card] = createInitialReviewCards({
      scenarioId: "greeting",
      contentVersion: "greeting-v2",
      expressionIds: ["hello"],
      completedAt: "2026-07-18T05:00:00.000Z",
      timeZone: "Asia/Shanghai",
    });
    const review = applyReviewGrade(card, "good", "2026-07-19T05:00:00.000Z", "Asia/Shanghai");

    expect(review.card).toMatchObject({
      box: 2,
      nextReviewDate: "2026-07-22",
      lastReviewedAt: "2026-07-19T05:00:00.000Z",
    });
    expect(review.log).toMatchObject({
      reviewCardId: "greeting:hello",
      grade: "good",
      previousBox: 1,
      nextBox: 2,
      previousNextReviewDate: "2026-07-19",
      nextReviewDate: "2026-07-22",
    });
  });

  it("rejects a review older than the saved card state", () => {
    const [card] = createInitialReviewCards({
      scenarioId: "greeting",
      contentVersion: "greeting-v2",
      expressionIds: ["hello"],
      completedAt: "2026-07-18T05:00:00.000Z",
      timeZone: "Asia/Shanghai",
    });

    expect(() => applyReviewGrade(card, "good", card.lastReviewedAt, "Asia/Shanghai")).toThrow(
      "Review time must be newer",
    );
  });

  it("schedules from the learner's local date", () => {
    const input = {
      scenarioId: "greeting",
      contentVersion: "greeting-v2",
      expressionIds: ["hello"],
      completedAt: "2026-07-19T00:30:00.000Z",
    };

    expect(createInitialReviewCards({ ...input, timeZone: "Asia/Shanghai" })[0].nextReviewDate)
      .toBe("2026-07-20");
    expect(createInitialReviewCards({ ...input, timeZone: "America/Los_Angeles" })[0].nextReviewDate)
      .toBe("2026-07-19");
  });

  it("fails clearly when IndexedDB is unavailable", async () => {
    await expect(listDueReviewCards("2026-07-19")).rejects.toThrow(
      "IndexedDB is unavailable",
    );
    await expect(listReviewLogs()).rejects.toThrow("IndexedDB is unavailable");
  });
});
