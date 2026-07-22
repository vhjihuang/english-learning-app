import { describe, expect, it } from "vitest";

import { buildLearningSummary } from "../src/learning/progress-summary.ts";

const completedSession = (localDate: string) => ({
  localDate,
  timeZone: "Asia/Shanghai",
  createdAt: `${localDate}T01:00:00.000Z`,
  completedAt: `${localDate}T02:00:00.000Z`,
  items: [{
    id: `new:${localDate}`,
    kind: "new" as const,
    scenarioId: "greeting",
    expressionId: `greeting-${localDate}`,
    contentVersion: "greeting-v1",
    completedAt: `${localDate}T02:00:00.000Z`,
  }],
});

const card = (id: string, box: 1 | 2 | 3, nextReviewDate: string) => ({
  id,
  scenarioId: "greeting",
  expressionId: id,
  contentVersion: "greeting-v1",
  box,
  nextReviewDate,
  lastReviewedAt: "2026-07-18T01:00:00.000Z",
  createdAt: "2026-07-18T01:00:00.000Z",
});

describe("learning progress summary", () => {
  it("counts current content, due reviews, and a streak through yesterday", () => {
    const summary = buildLearningSummary({
      today: "2026-08-01",
      sessions: [
        completedSession("2026-07-30"),
        completedSession("2026-07-31"),
      ],
      scenarios: [
        { id: "greeting", contentVersion: "greeting-v2" },
        { id: "dining", contentVersion: "dining-v1" },
      ],
      scenarioProgress: [
        {
          scenarioId: "greeting",
          contentVersion: "greeting-v1",
          position: 6,
          completedExerciseIds: [],
          completedAt: "2026-07-20T01:00:00.000Z",
          updatedAt: "2026-07-20T01:00:00.000Z",
        },
        {
          scenarioId: "dining",
          contentVersion: "dining-v1",
          position: 6,
          completedExerciseIds: [],
          completedAt: "2026-07-20T01:00:00.000Z",
          updatedAt: "2026-07-20T01:00:00.000Z",
        },
      ],
      readings: [{ id: "city-day", contentVersion: "city-day-v1" }],
      readingProgress: [{
        readingId: "city-day",
        contentVersion: "city-day-v1",
        position: 4,
        completedExerciseIds: [],
        completedAt: "2026-07-20T01:00:00.000Z",
        updatedAt: "2026-07-20T01:00:00.000Z",
      }],
      reviewCards: [
        card("later", 2, "2026-08-02"),
        card("first", 1, "2026-08-01"),
        card("steady", 3, "2026-07-31"),
      ],
      exerciseAttempts: [
        {
          schemaVersion: 1,
          id: "scenario:dining:dining-v1:dining-choice:2026-07-20T01:00:00.000Z",
          collectionType: "scenario",
          collectionId: "dining",
          contentVersion: "dining-v1",
          exerciseId: "dining-choice",
          exerciseType: "multiple_choice",
          correct: false,
          attemptedAt: "2026-07-20T01:00:00.000Z",
        },
        {
          schemaVersion: 1,
          id: "reading:city-day:city-day-v1:city-fill:2026-07-21T01:00:00.000Z",
          collectionType: "reading",
          collectionId: "city-day",
          contentVersion: "city-day-v1",
          exerciseId: "city-fill",
          exerciseType: "fill_blank",
          correct: true,
          attemptedAt: "2026-07-21T01:00:00.000Z",
        },
        {
          schemaVersion: 1,
          id: "scenario:dining:dining-v1:dining-listening-choice:2026-07-21T02:00:00.000Z",
          collectionType: "scenario",
          collectionId: "dining",
          contentVersion: "dining-v1",
          exerciseId: "dining-listening-choice",
          exerciseType: "listening_choice",
          correct: false,
          attemptedAt: "2026-07-21T02:00:00.000Z",
        },
      ],
      reviewLogs: [
        {
          id: "first:2026-07-22T01:00:00.000Z",
          reviewCardId: "first",
          grade: "hard",
          reviewedAt: "2026-07-22T01:00:00.000Z",
          previousBox: 1,
          nextBox: 1,
          previousNextReviewDate: "2026-07-21",
          nextReviewDate: "2026-07-23",
        },
        {
          id: "hidden:2026-07-22T01:00:00.000Z",
          reviewCardId: "hidden",
          grade: "again",
          reviewedAt: "2026-07-22T01:00:00.000Z",
          previousBox: 1,
          nextBox: 1,
          previousNextReviewDate: "2026-07-21",
          nextReviewDate: "2026-07-23",
        },
      ],
    });

    expect(summary).toMatchObject({
      completedDays: 2,
      currentStreak: 2,
      completedScenarios: 1,
      completedReadings: 1,
      dueReviewCount: 2,
      reviewCardCount: 3,
      exerciseAttemptCount: 3,
      reviewRatingCount: 1,
    });
    expect(summary.weaknessAreas.map(({ kind, issueCount, attemptCount }) => ({
      kind,
      issueCount,
      attemptCount,
    }))).toEqual([
      { kind: "review_recall", issueCount: 1, attemptCount: 1 },
      { kind: "listening", issueCount: 1, attemptCount: 1 },
      { kind: "comprehension", issueCount: 1, attemptCount: 1 },
    ]);
    expect(summary.reinforcementCards.map(({ id }) => id)).toEqual(["first", "later"]);
  });

  it("returns a zero streak when neither today nor yesterday is complete", () => {
    const summary = buildLearningSummary({
      today: "2026-08-03",
      sessions: [completedSession("2026-08-01")],
      scenarios: [],
      scenarioProgress: [],
      readings: [],
      readingProgress: [],
      reviewCards: Array.from({ length: 6 }, (_, index) =>
        card(`card-${index}`, 1, "2026-08-04"),
      ),
      exerciseAttempts: [],
      reviewLogs: [],
    });

    expect(summary.currentStreak).toBe(0);
    expect(summary.reinforcementCards).toHaveLength(5);
  });
});
