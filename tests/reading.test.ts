import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { countReadingWords, validateReading } from "../src/content/reading.ts";
import { publishedReadings, readingById } from "../src/content/readings.ts";

const knownWordIds = new Set(["be", "from", "good", "hello", "i", "name", "what", "you"]);

function validReading() {
  const targetWords = [...knownWordIds];
  const segmentText = Array.from(
    { length: 12 },
    (_, index) => targetWords[index % targetWords.length],
  ).join(" ");

  return {
    schemaVersion: 1,
    contentVersion: "city-day-v1",
    generatedAt: "2026-07-19T17:30:00+08:00",
    changeNote: "Initial reading candidate.",
    id: "city-day",
    title: "A day in the city",
    titleZh: "城市里的一天",
    linkedScenarioIds: ["greeting", "directions"],
    purpose: "Understand a short story about meeting someone and finding a place.",
    purposeZh: "理解一段关于认识朋友和寻找地点的短文。",
    level: "L1",
    levelReason: "Five short segments use concrete people, actions, and places.",
    targetWords,
    corePattern: {
      pattern: "I am from + place.",
      explanationZh: "用来说明来自哪里。",
    },
    sourceType: "ai_candidate",
    sourceRef: "mvp-reading-pilot-v1",
    generation: { model: "generation-model", promptVersion: "reading-v1" },
    rightsStatus: "verified",
    reviewStatus: "draft",
    reviewMethod: "rules_and_ai",
    segments: Array.from({ length: 5 }, (_, index) => ({
      id: `city-day-segment-${index + 1}`,
      text: segmentText,
      textZh: "测试用中文段落。",
      targetWords: [...targetWords],
    })),
    exercises: [
      {
        id: "city-day-choice",
        fingerprint: "0".repeat(64),
        type: "multiple_choice",
        prompt: "Which hello is good?",
        promptZh: "哪一句问候合适？",
        targetWords: ["hello", "good"],
        options: ["Hello.", "Good."],
        correctAnswer: "Hello.",
      },
      {
        id: "city-day-blank",
        fingerprint: "1".repeat(64),
        type: "fill_blank",
        prompt: "Use name.",
        promptZh: "使用 name。",
        targetWords: ["name"],
        text: "My ___ is Lin.",
        correctAnswer: "name",
      },
      {
        id: "city-day-retell",
        fingerprint: "2".repeat(64),
        type: "output",
        mode: "retell",
        prompt: "Retell the good day.",
        promptZh: "复述这一天。",
        targetWords: ["good"],
        sampleAnswer: "It is a good day.",
      },
    ],
  };
}

describe("micro-reading schema", () => {
  it("registers the published micro-readings", () => {
    expect(publishedReadings.map(({ id }) => id)).toEqual([
      "city-day",
      "blue-shirt",
      "dinner-tomorrow",
      "late-train-room",
      "morning-meeting",
      "help-at-station",
    ]);
    expect(readingById("city-day")?.reviewStatus).toBe("published");
    expect(readingById("unknown")).toBeUndefined();
  });

  it("accepts a complete 60-word reading candidate", () => {
    const reading = validateReading(validReading(), knownWordIds);

    expect(countReadingWords(reading.segments)).toBe(60);
    expect(reading.exercises).toHaveLength(3);
  });

  it("rejects a reading outside the 60-90 word range", () => {
    const reading = validReading();
    reading.segments[0]!.text = reading.segments[0]!.text.split(" ").slice(1).join(" ");

    expect(() => validateReading(reading, knownWordIds)).toThrow(
      "A micro-reading needs 60-90 English words; received 59",
    );
  });

  it("rejects a segment target word that is absent from its English text", () => {
    const reading = validReading();
    reading.segments[0]!.text = reading.segments[0]!.text.replaceAll("hello", "good");

    expect(() => validateReading(reading, knownWordIds)).toThrow(
      "Target word hello does not appear in segment city-day-segment-1",
    );
  });

  it("rejects unknown Basic English target words", () => {
    const reading = validReading();
    reading.targetWords.push("mystery");
    reading.segments[0]!.targetWords.push("mystery");
    reading.segments[0]!.text += " mystery";

    expect(() => validateReading(reading, knownWordIds)).toThrow(
      "Unknown Basic English 850 word IDs: mystery",
    );
  });

  it("requires a passing independent review before publication", () => {
    const reading = validReading();
    reading.reviewStatus = "published";

    expect(() => validateReading(reading, knownWordIds)).toThrow(
      "Published reading content requires a complete passing review with no issues",
    );
  });

  it("validates the independently reviewed micro-readings", () => {
    const wordLibrary = JSON.parse(
      readFileSync("data/words/basic-english-850.json", "utf8"),
    ) as { words: Array<{ id: string }> };
    const readings = publishedReadings.map((reading) =>
      validateReading(reading, new Set(wordLibrary.words.map(({ id }) => id))),
    );

    expect(readings.map(({ reviewStatus }) => reviewStatus)).toEqual(
      Array.from({ length: 6 }, () => "published"),
    );
    expect(readings.map(({ review }) => review?.issues)).toEqual(
      Array.from({ length: 6 }, () => []),
    );
    expect(readings.map(({ segments }) => countReadingWords(segments))).toEqual([
      85, 89, 89, 90, 88, 79,
    ]);
  });
});
