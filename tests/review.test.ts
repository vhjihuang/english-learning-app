import { describe, expect, it } from "vitest";

import {
  localDateForInstant,
  scheduleNewReview,
  scheduleReview,
} from "../src/learning/review.ts";

describe("five-box review scheduling", () => {
  it("starts new expressions in box 1 for the next day", () => {
    expect(scheduleNewReview("2026-07-18")).toEqual({
      box: 1,
      intervalDays: 1,
      nextReviewDate: "2026-07-19",
    });
  });

  it("resets again, shortens hard, and advances good", () => {
    expect(scheduleReview(4, "again", "2026-07-18")).toEqual({
      box: 1,
      intervalDays: 1,
      nextReviewDate: "2026-07-19",
    });
    expect(scheduleReview(3, "hard", "2026-07-18")).toEqual({
      box: 3,
      intervalDays: 4,
      nextReviewDate: "2026-07-22",
    });
    expect(scheduleReview(1, "good", "2026-07-18")).toEqual({
      box: 2,
      intervalDays: 3,
      nextReviewDate: "2026-07-21",
    });
  });

  it.each([
    [1, 2, 3],
    [2, 3, 7],
    [3, 4, 14],
    [4, 5, 30],
    [5, 5, 30],
  ] as const)("moves box %s good reviews to box %s for %s days", (current, next, days) => {
    expect(scheduleReview(current, "good", "2026-07-18")).toMatchObject({
      box: next,
      intervalDays: days,
    });
  });

  it("uses calendar dates across leap days and year boundaries", () => {
    expect(scheduleNewReview("2024-02-28").nextReviewDate).toBe("2024-02-29");
    expect(scheduleReview(2, "hard", "2026-12-31").nextReviewDate).toBe("2027-01-02");
  });

  it("derives the local review date from an IANA time zone", () => {
    const instant = new Date("2026-07-18T16:30:00.000Z");

    expect(localDateForInstant(instant, "Asia/Shanghai")).toBe("2026-07-19");
    expect(localDateForInstant(instant, "America/Los_Angeles")).toBe("2026-07-18");
  });

  it("rejects invalid calendar dates", () => {
    expect(() => scheduleNewReview("2026-02-30")).toThrow("Invalid local date");
  });
});
