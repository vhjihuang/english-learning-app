import { existsSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { validateScenario } from "../src/content/course.ts";
import {
  defaultScenario,
  publishedExpressionById,
  publishedScenarios,
  scenarioById,
} from "../src/content/scenarios.ts";

const knownWordIds = new Set([
  "be",
  "from",
  "good",
  "hello",
  "i",
  "name",
  "what",
  "you",
]);

function validScenario() {
  const words = [...knownWordIds];
  const expressions = words.map((word, index) => ({
    id: `expression-${index + 1}`,
    text: `Example with ${word}.`,
    textZh: `包含 ${word} 的示例。`,
    level: "L0",
    targetWords: [word],
    grammarPoints: [],
    levelReason: "One short sentence with a direct meaning.",
    sourceType: "ai_candidate",
    sourceRef: "alpha-generation-001",
    generation: {
      model: "generation-model",
      promptVersion: "generation-v1",
    },
    rightsStatus: "verified",
    reviewStatus: "published",
    reviewMethod: "rules_and_ai",
  }));

  return {
    schemaVersion: 1,
    contentVersion: "greeting-v1",
    generatedAt: "2026-07-17T00:00:00+08:00",
    changeNote: "Initial Alpha candidate.",
    id: "greeting",
    title: "Greetings and introductions",
    titleZh: "问候与自我介绍",
    realTask: "Greet someone and introduce yourself.",
    realTaskZh: "打招呼并介绍自己。",
    targetWords: words,
    corePattern: {
      pattern: "My name is ...",
      explanationZh: "用来介绍自己的名字。",
    },
    reviewStatus: "published",
    review: {
      reviewModel: "independent-review-model",
      promptVersion: "review-v1",
      checks: {
        grammar: "pass",
        naturalness: "pass",
        translation: "pass",
        difficulty: "pass",
        scenarioMatch: "pass",
        answerUniqueness: "pass",
      },
      issues: [],
    },
    expressions,
    dialogue: expressions.map((expression, index) => ({
      id: `turn-${index + 1}`,
      speaker: index % 2 === 0 ? "learner" : "partner",
      expressionId: expression.id,
    })),
    exercises: [
      {
        id: "exercise-choice",
        fingerprint: "0".repeat(64),
        type: "multiple_choice",
        prompt: "Which word introduces a person's identity?",
        promptZh: "哪个词用于介绍一个人的身份？",
        targetWords: ["name"],
        options: ["name", "good", "from"],
        correctAnswer: "name",
      },
      {
        id: "exercise-blank",
        fingerprint: "1".repeat(64),
        type: "fill_blank",
        prompt: "Complete the introduction.",
        promptZh: "补全自我介绍。",
        targetWords: ["name"],
        text: "My ___ is Lin.",
        correctAnswer: "name",
      },
      {
        id: "exercise-read",
        fingerprint: "2".repeat(64),
        type: "output",
        mode: "read_aloud",
        prompt: "Read the sentence aloud.",
        promptZh: "大声朗读这个句子。",
        targetWords: ["hello"],
        sampleAnswer: "Hello.",
      },
      {
        id: "exercise-response",
        fingerprint: "3".repeat(64),
        type: "output",
        mode: "situational_response",
        prompt: "Tell a new friend your name.",
        promptZh: "告诉新朋友你的名字。",
        targetWords: ["i", "be"],
        sampleAnswer: "I am Lin.",
      },
    ],
  };
}

describe("Alpha course schemas", () => {
  it("registers the published Alpha content", () => {
    expect(publishedScenarios.map(({ id }) => id)).toEqual([
      "dining",
      "directions",
      "greeting",
      "time",
      "price",
      "shopping",
      "travel",
      "lodging",
      "help",
      "health",
      "work",
      "social",
    ]);
    expect(publishedScenarios.every(({ reviewStatus }) => reviewStatus === "published")).toBe(true);
    expect(defaultScenario.id).toBe("dining");
    expect(publishedExpressionById.size).toBe(96);
  });

  it("selects a published scenario by ID and falls back to the default", () => {
    expect(scenarioById("greeting").id).toBe("greeting");
    expect(scenarioById("directions").id).toBe("directions");
    expect(scenarioById("time").id).toBe("time");
    expect(scenarioById("price").id).toBe("price");
    expect(scenarioById("shopping").id).toBe("shopping");
    expect(scenarioById("travel").id).toBe("travel");
    expect(scenarioById("lodging").id).toBe("lodging");
    expect(scenarioById("help").id).toBe("help");
    expect(scenarioById("health").id).toBe("health");
    expect(scenarioById("work").id).toBe("work");
    expect(scenarioById("social").id).toBe("social");
    expect(scenarioById("unknown")).toBe(defaultScenario);
  });

  it("accepts a complete reviewed scenario", () => {
    const scenario = validateScenario(validScenario(), knownWordIds);

    expect(scenario.id).toBe("greeting");
    expect(scenario.expressions).toHaveLength(8);
    expect(scenario.dialogue).toHaveLength(8);
  });

  it("rejects target words outside the Basic English 850 set", () => {
    const scenario = validScenario();
    scenario.expressions[1].targetWords = ["mystery"];
    scenario.targetWords[1] = "mystery";

    expect(() => validateScenario(scenario, knownWordIds)).toThrow(
      "Unknown Basic English 850 word IDs: mystery",
    );
  });

  it("rejects duplicate target words and content IDs", () => {
    const duplicateWord = validScenario();
    duplicateWord.expressions[0].targetWords = ["be", "be"];
    expect(() => validateScenario(duplicateWord, knownWordIds)).toThrow(
      "Duplicate target word: be",
    );

    const duplicateId = validScenario();
    duplicateId.exercises[0].id = duplicateId.dialogue[0].id;
    expect(() => validateScenario(duplicateId, knownWordIds)).toThrow(
      "Content IDs must be unique",
    );
  });

  it("rejects duplicate exercise fingerprints", () => {
    const scenario = validScenario();
    scenario.exercises[1].fingerprint = scenario.exercises[0].fingerprint;

    expect(() => validateScenario(scenario, knownWordIds)).toThrow(
      "Exercise fingerprints must be unique",
    );
  });

  it("requires exactly one marker in every fill-blank exercise", () => {
    const noBlank = validScenario();
    noBlank.exercises[1].text = "My name is Lin.";
    expect(() => validateScenario(noBlank, knownWordIds)).toThrow(
      "must contain exactly one ___ marker",
    );

    const twoBlanks = validScenario();
    twoBlanks.exercises[1].text = "___ name is ___.";
    expect(() => validateScenario(twoBlanks, knownWordIds)).toThrow(
      "must contain exactly one ___ marker",
    );
  });

  it("requires unique choices and an answer contained in the choices", () => {
    const duplicateOptions = validScenario();
    duplicateOptions.exercises[0].options = ["name", "name"];
    expect(() => validateScenario(duplicateOptions, knownWordIds)).toThrow(
      "Multiple-choice options must be unique",
    );

    const missingAnswer = validScenario();
    missingAnswer.exercises[0].correctAnswer = "you";
    expect(() => validateScenario(missingAnswer, knownWordIds)).toThrow(
      "The correct answer must be one of the options",
    );
  });

  it("requires the complete Alpha exercise mix", () => {
    const scenario = validScenario();
    scenario.exercises[3].mode = "read_aloud";

    expect(() => validateScenario(scenario, knownWordIds)).toThrow(
      "An Alpha scenario needs multiple-choice, fill-blank, read-aloud, and situational-response exercises",
    );
  });

  it.each(["uncertain", "fail"] as const)(
    "does not publish content when a review is %s",
    (verdict) => {
      const scenario = validScenario();
      scenario.review.checks.naturalness = verdict;

      expect(() => validateScenario(scenario, knownWordIds)).toThrow(
        "Published content requires a complete passing review",
      );
    },
  );

  it("validates the greeting candidate against the normalized word library", () => {
    const wordLibrary = JSON.parse(
      readFileSync("data/words/basic-english-850.json", "utf8"),
    ) as { words: Array<{ id: string }> };
    const candidate = JSON.parse(
      readFileSync("data/scenarios/greeting.json", "utf8"),
    ) as unknown;

    const scenario = validateScenario(
      candidate,
      new Set(wordLibrary.words.map(({ id }) => id)),
    );

    expect(scenario.contentVersion).toBe("greeting-v2");
    expect(scenario.reviewStatus).toBe("published");
    expect(
      Object.values(scenario.review?.checks ?? {}).every((verdict) => verdict === "pass"),
    ).toBe(true);
    expect(scenario.review?.issues).toEqual([]);
    expect(scenario.expressions.every(({ reviewStatus }) => reviewStatus === "published")).toBe(
      true,
    );
  });

  it("validates the independently reviewed price content", () => {
    const wordLibrary = JSON.parse(
      readFileSync("data/words/basic-english-850.json", "utf8"),
    ) as { words: Array<{ id: string }> };
    const candidate = JSON.parse(
      readFileSync("data/scenarios/price.json", "utf8"),
    ) as unknown;

    const scenario = validateScenario(
      candidate,
      new Set(wordLibrary.words.map(({ id }) => id)),
    );

    expect(scenario.contentVersion).toBe("price-v1");
    expect(scenario.reviewStatus).toBe("published");
    expect(
      Object.values(scenario.review?.checks ?? {}).every((verdict) => verdict === "pass"),
    ).toBe(true);
    expect(scenario.review?.issues).toEqual([]);
    expect(scenario.expressions.every(({ reviewStatus }) => reviewStatus === "published")).toBe(
      true,
    );
    expect(publishedScenarios.map(({ id }) => id)).toContain("price");
  });

  it("validates the independently reviewed shopping content", () => {
    const wordLibrary = JSON.parse(
      readFileSync("data/words/basic-english-850.json", "utf8"),
    ) as { words: Array<{ id: string }> };
    const candidate = JSON.parse(
      readFileSync("data/scenarios/shopping.json", "utf8"),
    ) as unknown;

    const scenario = validateScenario(
      candidate,
      new Set(wordLibrary.words.map(({ id }) => id)),
    );

    expect(scenario.contentVersion).toBe("shopping-v1");
    expect(scenario.reviewStatus).toBe("published");
    expect(
      Object.values(scenario.review?.checks ?? {}).every((verdict) => verdict === "pass"),
    ).toBe(true);
    expect(scenario.review?.issues).toEqual([]);
    expect(scenario.expressions.every(({ reviewStatus }) => reviewStatus === "published")).toBe(
      true,
    );
    expect(publishedScenarios.map(({ id }) => id)).toContain("shopping");
  });

  it("validates the independently reviewed directions content", () => {
    const wordLibrary = JSON.parse(readFileSync("data/words/basic-english-850.json", "utf8")) as { words: Array<{ id: string }> };
    const candidate = JSON.parse(readFileSync("data/scenarios/directions.json", "utf8")) as unknown;
    const scenario = validateScenario(candidate, new Set(wordLibrary.words.map(({ id }) => id)));

    expect(scenario.contentVersion).toBe("directions-v1");
    expect(scenario.reviewStatus).toBe("published");
    expect(scenario.review?.issues).toEqual([]);
    expect(publishedScenarios.map(({ id }) => id)).toContain("directions");
  });

  it("validates the independently reviewed travel content", () => {
    const wordLibrary = JSON.parse(
      readFileSync("data/words/basic-english-850.json", "utf8"),
    ) as { words: Array<{ id: string }> };
    const candidate = JSON.parse(
      readFileSync("data/scenarios/travel.json", "utf8"),
    ) as unknown;
    const scenario = validateScenario(
      candidate,
      new Set(wordLibrary.words.map(({ id }) => id)),
    );

    expect(scenario.contentVersion).toBe("travel-v1");
    expect(scenario.reviewStatus).toBe("published");
    expect(scenario.review?.issues).toEqual([]);
    expect(publishedScenarios.map(({ id }) => id)).toContain("travel");
  });

  it("validates the independently reviewed lodging content", () => {
    const wordLibrary = JSON.parse(
      readFileSync("data/words/basic-english-850.json", "utf8"),
    ) as { words: Array<{ id: string }> };
    const candidate = JSON.parse(
      readFileSync("data/scenarios/lodging.json", "utf8"),
    ) as unknown;
    const scenario = validateScenario(
      candidate,
      new Set(wordLibrary.words.map(({ id }) => id)),
    );

    expect(scenario.contentVersion).toBe("lodging-v1");
    expect(scenario.reviewStatus).toBe("published");
    expect(scenario.review?.issues).toEqual([]);
    expect(publishedScenarios.map(({ id }) => id)).toContain("lodging");
  });

  it("validates the independently reviewed health content", () => {
    const wordLibrary = JSON.parse(
      readFileSync("data/words/basic-english-850.json", "utf8"),
    ) as { words: Array<{ id: string }> };
    const candidate = JSON.parse(
      readFileSync("data/scenarios/health.json", "utf8"),
    ) as unknown;
    const scenario = validateScenario(
      candidate,
      new Set(wordLibrary.words.map(({ id }) => id)),
    );

    expect(scenario.contentVersion).toBe("health-v1");
    expect(scenario.reviewStatus).toBe("published");
    expect(scenario.review?.issues).toEqual([]);
    expect(publishedScenarios.map(({ id }) => id)).toContain("health");
  });

  it("validates the independently reviewed work content", () => {
    const wordLibrary = JSON.parse(
      readFileSync("data/words/basic-english-850.json", "utf8"),
    ) as { words: Array<{ id: string }> };
    const candidate = JSON.parse(
      readFileSync("data/scenarios/work.json", "utf8"),
    ) as unknown;
    const scenario = validateScenario(
      candidate,
      new Set(wordLibrary.words.map(({ id }) => id)),
    );

    expect(scenario.contentVersion).toBe("work-v1");
    expect(scenario.reviewStatus).toBe("published");
    expect(scenario.review?.issues).toEqual([]);
    expect(publishedScenarios.map(({ id }) => id)).toContain("work");
  });

  it("validates the independently reviewed social content", () => {
    const wordLibrary = JSON.parse(
      readFileSync("data/words/basic-english-850.json", "utf8"),
    ) as { words: Array<{ id: string }> };
    const candidate = JSON.parse(
      readFileSync("data/scenarios/social.json", "utf8"),
    ) as unknown;
    const scenario = validateScenario(
      candidate,
      new Set(wordLibrary.words.map(({ id }) => id)),
    );

    expect(scenario.contentVersion).toBe("social-v1");
    expect(scenario.reviewStatus).toBe("published");
    expect(scenario.review?.issues).toEqual([]);
    expect(publishedScenarios.map(({ id }) => id)).toContain("social");
  });

  it("validates the independently reviewed dining content", () => {
    const wordLibrary = JSON.parse(
      readFileSync("data/words/basic-english-850.json", "utf8"),
    ) as { words: Array<{ id: string }> };
    const candidate = JSON.parse(
      readFileSync("data/scenarios/dining.json", "utf8"),
    ) as unknown;

    const scenario = validateScenario(
      candidate,
      new Set(wordLibrary.words.map(({ id }) => id)),
    );

    expect(scenario.contentVersion).toBe("dining-v1");
    expect(scenario.reviewStatus).toBe("published");
    expect(
      Object.values(scenario.review?.checks ?? {}).every((verdict) => verdict === "pass"),
    ).toBe(true);
    expect(scenario.review?.issues).toEqual([]);
    expect(scenario.expressions.every(({ reviewStatus }) => reviewStatus === "published")).toBe(
      true,
    );
    expect(publishedScenarios.map(({ id }) => id)).toContain("dining");
  });

  it("validates the independently reviewed help content", () => {
    const wordLibrary = JSON.parse(
      readFileSync("data/words/basic-english-850.json", "utf8"),
    ) as { words: Array<{ id: string }> };
    const candidate = JSON.parse(
      readFileSync("data/scenarios/help.json", "utf8"),
    ) as unknown;

    const scenario = validateScenario(
      candidate,
      new Set(wordLibrary.words.map(({ id }) => id)),
    );

    expect(scenario.contentVersion).toBe("help-v1");
    expect(scenario.reviewStatus).toBe("published");
    expect(
      Object.values(scenario.review?.checks ?? {}).every((verdict) => verdict === "pass"),
    ).toBe(true);
    expect(scenario.review?.issues).toEqual([]);
    expect(scenario.expressions.every(({ reviewStatus }) => reviewStatus === "published")).toBe(
      true,
    );
    expect(publishedScenarios.map(({ id }) => id)).toContain("help");
  });

  it("validates the independently reviewed time content", () => {
    const wordLibrary = JSON.parse(
      readFileSync("data/words/basic-english-850.json", "utf8"),
    ) as { words: Array<{ id: string }> };
    const candidate = JSON.parse(
      readFileSync("data/scenarios/time.json", "utf8"),
    ) as unknown;

    const scenario = validateScenario(
      candidate,
      new Set(wordLibrary.words.map(({ id }) => id)),
    );

    expect(scenario.contentVersion).toBe("time-v1");
    expect(scenario.reviewStatus).toBe("published");
    expect(
      Object.values(scenario.review?.checks ?? {}).every((verdict) => verdict === "pass"),
    ).toBe(true);
    expect(scenario.review?.issues).toEqual([]);
    expect(scenario.expressions.every(({ reviewStatus }) => reviewStatus === "published")).toBe(
      true,
    );
    expect(publishedScenarios.map(({ id }) => id)).toContain("time");
  });

  it("ships static audio for every greeting expression and read-aloud sample", () => {
    const candidate = JSON.parse(
      readFileSync("data/scenarios/greeting.json", "utf8"),
    ) as { expressions: Array<{ id: string }> };
    const audioNames = [
      ...candidate.expressions.map(({ id }) => id),
      "greeting-read-introduction",
    ];

    expect(
      audioNames.every((name) => existsSync(`public/audio/greeting/${name}.mp3`)),
    ).toBe(true);
  });
});
