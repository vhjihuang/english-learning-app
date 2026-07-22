import { describe, expect, it } from "vitest";

import {
  localLearningSnapshotSchema,
  MAX_LOCAL_RECORDS_PER_COLLECTION,
  MAX_LOCAL_SNAPSHOT_BYTES,
  mergeLocalLearningData,
  parseLocalLearningSnapshotFile,
  type LocalLearningData,
} from "../src/learning/local-data.ts";

const emptyData = (): LocalLearningData => ({
  scenarioProgress: [],
  readingProgress: [],
  reviewCards: [],
  reviewLogs: [],
  dailySessions: [],
  contentFeedback: [],
  exerciseAttempts: [],
});

describe("local learning data transfer", () => {
  it("accepts a versioned snapshot and rejects unknown versions or invalid records", () => {
    const snapshot = {
      schemaVersion: 1,
      exportedAt: "2026-07-22T03:00:00.000Z",
      data: emptyData(),
    };

    expect(localLearningSnapshotSchema.parse(snapshot)).toEqual(snapshot);
    expect(localLearningSnapshotSchema.safeParse({ ...snapshot, schemaVersion: 2 }).success)
      .toBe(false);
    expect(localLearningSnapshotSchema.safeParse({
      ...snapshot,
      data: {
        ...snapshot.data,
        scenarioProgress: [{ scenarioId: "dining" }],
      },
    }).success).toBe(false);
  });

  it("rejects oversized files before reading and oversized record collections", async () => {
    let read = false;
    await expect(parseLocalLearningSnapshotFile({
      size: MAX_LOCAL_SNAPSHOT_BYTES + 1,
      text: async () => {
        read = true;
        return "{}";
      },
    })).rejects.toThrow("exceeds 5 MB");
    expect(read).toBe(false);

    const snapshot = {
      schemaVersion: 1,
      exportedAt: "2026-07-22T03:00:00.000Z",
      data: {
        ...emptyData(),
        reviewLogs: Array.from({ length: MAX_LOCAL_RECORDS_PER_COLLECTION + 1 }, (_, index) => ({
          id: `log-${index}`,
          reviewCardId: "dining:one",
          grade: "good",
          reviewedAt: "2026-07-22T02:00:00.000Z",
          previousBox: 1,
          nextBox: 2,
          previousNextReviewDate: "2026-07-22",
          nextReviewDate: "2026-07-25",
        })),
      },
    };

    expect(localLearningSnapshotSchema.safeParse(snapshot).success).toBe(false);
  });

  it("merges progress without losing completion and keeps the conservative review state", () => {
    const current = emptyData();
    current.scenarioProgress.push({
      scenarioId: "dining",
      contentVersion: "dining-v1",
      position: 3,
      completedExerciseIds: ["choice"],
      updatedAt: "2026-07-22T03:00:00.000Z",
    });
    current.reviewCards.push({
      id: "dining:order",
      scenarioId: "dining",
      expressionId: "order",
      contentVersion: "dining-v1",
      box: 4,
      nextReviewDate: "2026-08-05",
      lastReviewedAt: "2026-07-22T03:00:00.000Z",
      createdAt: "2026-07-18T03:00:00.000Z",
    });

    const imported = emptyData();
    imported.scenarioProgress.push({
      scenarioId: "dining",
      contentVersion: "dining-v1",
      position: 2,
      completedExerciseIds: ["fill"],
      completedAt: "2026-07-22T02:00:00.000Z",
      updatedAt: "2026-07-22T02:00:00.000Z",
    });
    imported.reviewCards.push({
      ...current.reviewCards[0]!,
      box: 2,
      nextReviewDate: "2026-07-25",
    });

    const merged = mergeLocalLearningData(current, imported);

    expect(merged.scenarioProgress[0]).toMatchObject({
      position: 3,
      completedExerciseIds: ["choice", "fill"],
      completedAt: "2026-07-22T02:00:00.000Z",
      updatedAt: "2026-07-22T03:00:00.000Z",
    });
    expect(merged.reviewCards[0]).toMatchObject({ box: 2, nextReviewDate: "2026-07-25" });
  });

  it("combines daily item completion and keeps append-only events idempotent", () => {
    const current = emptyData();
    current.dailySessions.push({
      localDate: "2026-07-22",
      timeZone: "Asia/Shanghai",
      createdAt: "2026-07-22T01:00:00.000Z",
      items: [
        {
          id: "new:one",
          kind: "new",
          scenarioId: "dining",
          expressionId: "one",
          contentVersion: "dining-v1",
          completedAt: "2026-07-22T02:00:00.000Z",
        },
        {
          id: "new:two",
          kind: "new",
          scenarioId: "dining",
          expressionId: "two",
          contentVersion: "dining-v1",
        },
      ],
    });
    current.reviewLogs.push({
      id: "log-1",
      reviewCardId: "dining:one",
      grade: "good",
      reviewedAt: "2026-07-22T02:00:00.000Z",
      previousBox: 1,
      nextBox: 2,
      previousNextReviewDate: "2026-07-22",
      nextReviewDate: "2026-07-25",
    });

    const imported = structuredClone(current);
    imported.dailySessions[0]!.items[0]!.completedAt = undefined;
    imported.dailySessions[0]!.items[1]!.completedAt = "2026-07-22T03:00:00.000Z";

    const merged = mergeLocalLearningData(current, imported);

    expect(merged.dailySessions[0]?.items.map(({ completedAt }) => completedAt)).toEqual([
      "2026-07-22T02:00:00.000Z",
      "2026-07-22T03:00:00.000Z",
    ]);
    expect(merged.dailySessions[0]?.completedAt).toBe("2026-07-22T03:00:00.000Z");
    expect(merged.reviewLogs).toHaveLength(1);
  });
});
