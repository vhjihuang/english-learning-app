import { describe, expect, it } from "vitest";

import {
  publishedWordContentById,
  wordById,
  words,
} from "../src/content/word-library.ts";

describe("local word library", () => {
  it("exposes all 850 words and the 30 published learning items", () => {
    expect(words).toHaveLength(850);
    expect([...publishedWordContentById.keys()]).toEqual([
      "come",
      "get",
      "give",
      "go",
      "keep",
      "let",
      "make",
      "put",
      "seem",
      "take",
      "be",
      "do",
      "have",
      "say",
      "see",
      "send",
      "may",
      "will",
      "about",
      "across",
      "after",
      "against",
      "among",
      "at",
      "before",
      "between",
      "by",
      "down",
      "from",
      "in",
    ]);
    expect([...publishedWordContentById.values()].every(
      ({ example, review }) => example.reviewStatus === "published"
        && review?.issues.length === 0
        && Object.values(review?.checks ?? {}).every((verdict) => verdict === "pass"),
    )).toBe(true);
  });

  it("finds known words and returns undefined for unknown IDs", () => {
    expect(wordById("come")?.word).toBe("come");
    expect(wordById("i")?.word).toBe("I");
    expect(wordById("mystery")).toBeUndefined();
    expect(wordById(null)).toBeUndefined();
  });
});
