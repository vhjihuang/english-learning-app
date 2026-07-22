import { describe, expect, it } from "vitest";

import {
  buildDailySession,
  dailySessionSchema,
  prioritizeDueReviewCards,
  selectCompletedDailySessionItemIds,
  selectNewSessionItems,
  selectReadingSessionItem,
  withCompletedDailySessionItems,
} from "../src/learning/daily-session.ts";

const card = (id: string, scenarioId = "dining") => ({
  id,
  scenarioId,
  expressionId: id,
  contentVersion: "dining-v1",
  box: 1 as const,
  nextReviewDate: "2026-07-19",
  lastReviewedAt: "2026-07-18T05:00:00.000Z",
  createdAt: "2026-07-18T05:00:00.000Z",
});

const reviewLog = (
  reviewCardId: string,
  grade: "again" | "hard" | "good",
  reviewedAt: string,
) => ({
  id: `${reviewCardId}:${reviewedAt}`,
  reviewCardId,
  grade,
  reviewedAt,
  previousBox: 1 as const,
  nextBox: 1 as const,
  previousNextReviewDate: "2026-07-18",
  nextReviewDate: "2026-07-19",
});

describe("daily session planning", () => {
  it("prioritizes unresolved review difficulties without changing the due set", () => {
    const cards = [card("steady"), card("recent"), card("recovered")];
    const logs = [
      reviewLog("recent", "hard", "2026-07-18T03:00:00.000Z"),
      reviewLog("recent", "again", "2026-07-18T04:00:00.000Z"),
      reviewLog("recovered", "again", "2026-07-18T05:00:00.000Z"),
      reviewLog("recovered", "good", "2026-07-18T06:00:00.000Z"),
    ];

    expect(prioritizeDueReviewCards(cards, logs).map(({ id }) => id)).toEqual([
      "recent",
      "recovered",
      "steady",
    ]);
  });

  it("keeps persisted expression-only sessions compatible", () => {
    expect(dailySessionSchema.parse({
      localDate: "2026-07-19",
      timeZone: "Asia/Shanghai",
      createdAt: "2026-07-19T01:00:00.000Z",
      items: [{
        id: "new:hello",
        kind: "new",
        scenarioId: "greeting",
        expressionId: "hello",
        contentVersion: "greeting-v1",
      }],
    }).items[0]?.kind).toBe("new");
  });

  it("accepts a reading item without expression fields", () => {
    expect(dailySessionSchema.parse({
      localDate: "2026-07-19",
      timeZone: "Asia/Shanghai",
      createdAt: "2026-07-19T01:00:00.000Z",
      items: [{
        id: "reading:city-day",
        kind: "reading",
        readingId: "city-day",
        contentVersion: "city-day-v1",
      }],
    }).items[0]).toMatchObject({ kind: "reading", readingId: "city-day" });
  });

  it("marks assigned items and the session complete idempotently", () => {
    const session = dailySessionSchema.parse({
      localDate: "2026-07-19",
      timeZone: "Asia/Shanghai",
      createdAt: "2026-07-19T01:00:00.000Z",
      items: [
        {
          id: "review:dining:one",
          kind: "review",
          scenarioId: "dining",
          expressionId: "one",
          contentVersion: "dining-v1",
        },
        {
          id: "reading:city-day",
          kind: "reading",
          readingId: "city-day",
          contentVersion: "city-day-v1",
        },
      ],
    });
    const firstCompletion = "2026-07-19T02:00:00.000Z";
    const laterCompletion = "2026-07-19T03:00:00.000Z";
    const partial = withCompletedDailySessionItems(
      session,
      ["review:dining:one"],
      firstCompletion,
    );
    const complete = withCompletedDailySessionItems(
      partial,
      ["review:dining:one", "reading:city-day"],
      laterCompletion,
    );

    expect(partial.completedAt).toBeUndefined();
    expect(complete.items[0]?.completedAt).toBe(firstCompletion);
    expect(complete.items[1]?.completedAt).toBe(laterCompletion);
    expect(complete.completedAt).toBe(laterCompletion);
    expect(dailySessionSchema.safeParse({
      ...session,
      completedAt: laterCompletion,
    }).success).toBe(false);
    expect(withCompletedDailySessionItems({
      ...session,
      items: [],
    }, [], laterCompletion).completedAt).toBeUndefined();
  });

  it("reconciles review, scenario, and reading completion from existing progress", () => {
    const session = dailySessionSchema.parse({
      localDate: "2026-07-19",
      timeZone: "Asia/Shanghai",
      createdAt: "2026-07-19T01:00:00.000Z",
      items: [
        {
          id: "review:dining:old",
          kind: "review",
          scenarioId: "dining",
          expressionId: "old",
          contentVersion: "dining-v1",
        },
        {
          id: "review:dining:due",
          kind: "review",
          scenarioId: "dining",
          expressionId: "due",
          contentVersion: "dining-v1",
        },
        {
          id: "new:greeting-one",
          kind: "new",
          scenarioId: "greeting",
          expressionId: "greeting-one",
          contentVersion: "greeting-v1",
        },
        {
          id: "reading:city-day",
          kind: "reading",
          readingId: "city-day",
          contentVersion: "city-day-v1",
        },
      ],
    });
    const completedProgress = {
      position: 6,
      completedExerciseIds: [],
      completedAt: "2026-07-19T02:00:00.000Z",
      updatedAt: "2026-07-19T02:00:00.000Z",
    };

    expect(selectCompletedDailySessionItemIds({
      session,
      dueCards: [{ ...card("due"), id: "dining:due" }],
      scenarioProgress: [{
        ...completedProgress,
        scenarioId: "greeting",
        contentVersion: "greeting-v1",
      }],
      readingProgress: [{
        ...completedProgress,
        readingId: "city-day",
        contentVersion: "city-day-v1",
      }],
    })).toEqual([
      "review:dining:old",
      "new:greeting-one",
      "reading:city-day",
    ]);
  });

  it("places due reviews before a stable, capped set of new expressions", () => {
    const session = buildDailySession({
      localDate: "2026-07-19",
      timeZone: "Asia/Shanghai",
      createdAt: "2026-07-19T01:00:00.000Z",
      dueCards: [card("one"), card("two")],
      newItems: ["three", "four", "five", "six"].map((expressionId) => ({
        id: `new:${expressionId}`,
        kind: "new" as const,
        scenarioId: "help",
        expressionId,
        contentVersion: "help-v1",
      })),
    });

    expect(session.items.map(({ id }) => id)).toEqual([
      "review:one",
      "review:two",
      "new:three",
      "new:four",
      "new:five",
    ]);
  });

  it("uses the current unfinished scenario before stable unstarted scenarios", () => {
    const items = selectNewSessionItems({
      scenarios: [
        {
          id: "greeting",
          contentVersion: "greeting-v1",
          expressions: [{ id: "greeting-one" }, { id: "greeting-two" }],
        },
        {
          id: "help",
          contentVersion: "help-v1",
          expressions: [{ id: "help-one" }],
        },
      ],
      progress: [],
      currentScenarioId: "greeting",
      dueCards: [card("greeting-one", "greeting")],
    });

    expect(items.map(({ id }) => id)).toEqual(["new:greeting-two", "new:help-one"]);
  });

  it("never schedules more than four new expressions", () => {
    const session = buildDailySession({
      localDate: "2026-07-19",
      timeZone: "Asia/Shanghai",
      createdAt: "2026-07-19T01:00:00.000Z",
      dueCards: [],
      newItems: ["one", "two", "three", "four", "five"].map((expressionId) => ({
        id: `new:${expressionId}`,
        kind: "new" as const,
        scenarioId: "help",
        expressionId,
        contentVersion: "help-v1",
      })),
    });

    expect(session.items).toHaveLength(4);
  });

  it("honors a lower new-expression limit", () => {
    const session = buildDailySession({
      localDate: "2026-07-19",
      timeZone: "Asia/Shanghai",
      createdAt: "2026-07-19T01:00:00.000Z",
      dueCards: [],
      newItems: ["one", "two", "three"].map((expressionId) => ({
        id: `new:${expressionId}`,
        kind: "new" as const,
        scenarioId: "help",
        expressionId,
        contentVersion: "help-v1",
      })),
      newItemLimit: 2,
    });

    expect(session.items.map(({ id }) => id)).toEqual(["new:one", "new:two"]);
  });

  it("uses one reading instead of new expressions when capacity remains", () => {
    const readingItem = {
      id: "reading:city-day",
      kind: "reading" as const,
      readingId: "city-day",
      contentVersion: "city-day-v1",
    };
    const session = buildDailySession({
      localDate: "2026-07-19",
      timeZone: "Asia/Shanghai",
      createdAt: "2026-07-19T01:00:00.000Z",
      dueCards: [card("one"), card("two")],
      newItems: [{
        id: "new:three",
        kind: "new",
        scenarioId: "help",
        expressionId: "three",
        contentVersion: "help-v1",
      }],
      readingItem,
    });

    expect(session.items).toEqual([
      expect.objectContaining({ kind: "review", id: "review:one" }),
      expect.objectContaining({ kind: "review", id: "review:two" }),
      readingItem,
    ]);
  });

  it("does not schedule a reading when five reviews are due", () => {
    const session = buildDailySession({
      localDate: "2026-07-19",
      timeZone: "Asia/Shanghai",
      createdAt: "2026-07-19T01:00:00.000Z",
      dueCards: ["one", "two", "three", "four", "five"].map((id) => card(id)),
      newItems: [],
      readingItem: {
        id: "reading:city-day",
        kind: "reading",
        readingId: "city-day",
        contentVersion: "city-day-v1",
      },
    });

    expect(session.items).toHaveLength(5);
    expect(session.items.every(({ kind }) => kind === "review")).toBe(true);
  });

  it("selects the first unlocked unfinished reading in stable order", () => {
    const readings = [
      {
        id: "city-day",
        contentVersion: "city-day-v1",
        linkedScenarioIds: ["greeting", "directions"],
      },
      {
        id: "blue-shirt",
        contentVersion: "blue-shirt-v1",
        linkedScenarioIds: ["shopping", "price"],
      },
    ];
    const completeScenario = (scenarioId: string) => ({
      scenarioId,
      contentVersion: `${scenarioId}-v1`,
      position: 6,
      completedExerciseIds: [],
      completedAt: "2026-07-18T05:00:00.000Z",
      updatedAt: "2026-07-18T05:00:00.000Z",
    });

    expect(selectReadingSessionItem({
      readings,
      scenarios: ["greeting", "directions", "shopping", "price"].map((id) => ({
        id,
        contentVersion: `${id}-v1`,
      })),
      scenarioProgress: [
        completeScenario("greeting"),
        completeScenario("directions"),
        completeScenario("shopping"),
        completeScenario("price"),
      ],
      readingProgress: [],
    })).toMatchObject({ readingId: "city-day" });

    expect(selectReadingSessionItem({
      readings,
      scenarios: ["greeting", "directions", "shopping", "price"].map((id) => ({
        id,
        contentVersion: `${id}-v1`,
      })),
      scenarioProgress: [completeScenario("greeting")],
      readingProgress: [],
    })).toBeUndefined();

    expect(selectReadingSessionItem({
      readings,
      scenarios: [
        { id: "greeting", contentVersion: "greeting-v2" },
        { id: "directions", contentVersion: "directions-v1" },
      ],
      scenarioProgress: [
        completeScenario("greeting"),
        completeScenario("directions"),
      ],
      readingProgress: [],
    })).toBeUndefined();

    expect(selectReadingSessionItem({
      readings,
      scenarios: ["greeting", "directions", "shopping", "price"].map((id) => ({
        id,
        contentVersion: `${id}-v1`,
      })),
      scenarioProgress: [
        completeScenario("greeting"),
        completeScenario("directions"),
        completeScenario("shopping"),
        completeScenario("price"),
      ],
      readingProgress: [{
        readingId: "city-day",
        contentVersion: "city-day-v1",
        position: 5,
        completedExerciseIds: [],
        completedAt: "2026-07-18T05:00:00.000Z",
        updatedAt: "2026-07-18T05:00:00.000Z",
      }],
    })).toMatchObject({ readingId: "blue-shirt" });
  });
});
