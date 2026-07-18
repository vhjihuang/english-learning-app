import { describe, expect, it } from "vitest";

import {
  buildDailySession,
  selectNewSessionItems,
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

describe("daily session planning", () => {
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
});
