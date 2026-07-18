import { describe, expect, it } from "vitest";

import { answersMatch } from "../src/learning/answers.ts";

describe("prototype answer checking", () => {
  it("ignores surrounding spaces and English letter case", () => {
    expect(answersMatch("  FROM ", "from")).toBe(true);
    expect(answersMatch("form", "from")).toBe(false);
  });
});
