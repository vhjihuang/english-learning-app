import "fake-indexeddb/auto";

import { describe, expect, it } from "vitest";

import {
  buildDailySession,
  completeDailySessionItems,
  getOrCreateDailySession,
  loadDailySession,
} from "../src/learning/daily-session.ts";
import {
  exportLocalLearningSnapshot,
  importLocalLearningSnapshot,
} from "../src/learning/local-data.ts";
import { loadScenarioProgress, saveScenarioProgress } from "../src/learning/progress.ts";
import {
  createInitialReviewCards,
  ensureReviewCards,
  listReviewCards,
  listReviewLogs,
  recordReview,
} from "../src/learning/review-store.ts";

describe("IndexedDB learning repositories", () => {
  it("persists progress and keeps an existing daily session stable", async () => {
    await saveScenarioProgress({
      scenarioId: "dining",
      contentVersion: "dining-v1",
      position: 2,
      completedExerciseIds: ["choice"],
      updatedAt: "2026-07-23T01:00:00.000Z",
    });

    expect(await loadScenarioProgress("dining", "dining-v1")).toMatchObject({
      position: 2,
      completedExerciseIds: ["choice"],
    });

    const session = buildDailySession({
      localDate: "2026-07-23",
      timeZone: "Asia/Shanghai",
      createdAt: "2026-07-23T01:00:00.000Z",
      dueCards: [],
      newItems: [{
        id: "new:dining-order",
        kind: "new",
        scenarioId: "dining",
        expressionId: "dining-order",
        contentVersion: "dining-v1",
      }],
    });
    await getOrCreateDailySession(session);

    const replacement = buildDailySession({
      localDate: "2026-07-23",
      timeZone: "Asia/Shanghai",
      createdAt: "2026-07-23T02:00:00.000Z",
      dueCards: [],
      newItems: [],
    });
    expect(await getOrCreateDailySession(replacement)).toEqual(session);

    await completeDailySessionItems(
      session.localDate,
      ["new:dining-order"],
      "2026-07-23T03:00:00.000Z",
    );
    expect(await loadDailySession(session.localDate)).toMatchObject({
      completedAt: "2026-07-23T03:00:00.000Z",
      items: [{ completedAt: "2026-07-23T03:00:00.000Z" }],
    });
  });

  it("updates a review card and log in one repository transaction", async () => {
    const [card] = createInitialReviewCards({
      scenarioId: "dining",
      contentVersion: "dining-v1",
      expressionIds: ["dining-order"],
      completedAt: "2026-07-23T01:00:00.000Z",
      timeZone: "Asia/Shanghai",
    });
    await ensureReviewCards([card]);
    await recordReview(
      card.id,
      "good",
      "2026-07-24T01:00:00.000Z",
      "Asia/Shanghai",
    );

    expect(await listReviewCards()).toEqual([
      expect.objectContaining({ id: card.id, box: 2, nextReviewDate: "2026-07-27" }),
    ]);
    expect(await listReviewLogs()).toEqual([
      expect.objectContaining({ reviewCardId: card.id, grade: "good", nextBox: 2 }),
    ]);
  });

  it("rejects an invalid snapshot before changing stored data", async () => {
    const exportedAt = new Date("2026-07-24T04:00:00.000Z");
    const before = await exportLocalLearningSnapshot(exportedAt);

    await expect(importLocalLearningSnapshot({
      ...before,
      data: {
        ...before.data,
        scenarioProgress: [{ scenarioId: "broken" }],
      },
    })).rejects.toThrow();

    expect(await exportLocalLearningSnapshot(exportedAt)).toEqual(before);
  });
});
