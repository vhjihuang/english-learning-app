import { describe, expect, it, vi } from "vitest";

import wordLibraryData from "../data/words/basic-english-850.json" with { type: "json" };
import { createWordContentPlan } from "../src/content/word-content.ts";
import { wordLibrarySchema } from "../src/content/words.ts";
import {
  generateWordContentWithOllama,
  reviewWordContentWithOllama,
} from "../scripts/ollama-word-content.ts";
import { materializeWordContentCandidate } from "../scripts/word-content-workflow.ts";

const library = wordLibrarySchema.parse(wordLibraryData);
const plan = createWordContentPlan({
  id: "operations-model-test",
  plannedAt: "2026-07-22T10:00:00+08:00",
  generationPromptVersion: "word-content-v1",
  category: "operations",
  levels: ["L0", "L1"],
  limit: 2,
  words: library.words,
  excludedWordIds: new Set(["come", "get", "give", "go", "keep"]),
});
const generatedItems = [{
  wordId: "let",
  text: "Please let me help you.",
  textZh: "请让我帮你。",
  level: "L0",
  grammarPoints: ["let + object + verb"],
  levelReason: "A five-word polite request with one direct verb pattern.",
}, {
  wordId: "make",
  text: "We make dinner at home.",
  textZh: "我们在家做晚饭。",
  level: "L0",
  grammarPoints: [],
  levelReason: "A five-word present-tense sentence about a daily activity.",
}];

function ollamaResponse(content: unknown): Response {
  return new Response(JSON.stringify({
    message: { content: typeof content === "string" ? content : JSON.stringify(content) },
  }), { status: 200, headers: { "content-type": "application/json" } });
}

describe("local Ollama word content adapter", () => {
  it("requests JSON Schema output and adds trusted generation metadata locally", async () => {
    const request = vi.fn(async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      expect(body).toMatchObject({
        model: "generation-model",
        stream: false,
        format: { type: "object" },
        options: { temperature: 0 },
      });
      return ollamaResponse({ items: generatedItems });
    }) as unknown as typeof fetch;

    const result = await generateWordContentWithOllama({
      plan,
      model: "generation-model",
      generatedAt: "2026-07-22T11:00:00+08:00",
      request,
    });

    expect(result).toMatchObject({
      planId: plan.id,
      model: "generation-model",
      promptVersion: plan.generationPromptVersion,
      items: generatedItems,
    });
    expect(request).toHaveBeenCalledOnce();
  });

  it("rejects non-local endpoints and invalid model JSON", async () => {
    const request = vi.fn() as unknown as typeof fetch;
    await expect(generateWordContentWithOllama({
      plan,
      model: "generation-model",
      generatedAt: "2026-07-22T11:00:00+08:00",
      baseUrl: "https://models.example.com",
      request,
    })).rejects.toThrow("Ollama URL must use local HTTP");
    expect(request).not.toHaveBeenCalled();

    await expect(generateWordContentWithOllama({
      plan,
      model: "generation-model",
      generatedAt: "2026-07-22T11:00:00+08:00",
      request: vi.fn(async () => ollamaResponse("not-json")) as unknown as typeof fetch,
    })).rejects.toThrow("Ollama returned invalid JSON content");

    await expect(generateWordContentWithOllama({
      plan,
      model: "generation-model",
      generatedAt: "2026-07-22T11:00:00+08:00",
      request: vi.fn(async () => new Response(null, { status: 503 })) as unknown as typeof fetch,
    })).rejects.toThrow("Ollama request failed with HTTP 503");
  });

  it("splits local inference into stable small chunks", async () => {
    let index = 0;
    const request = (vi.fn(async () => ollamaResponse({
      items: [generatedItems[index++]!],
    }))) as unknown as typeof fetch;

    const result = await generateWordContentWithOllama({
      plan,
      model: "generation-model",
      generatedAt: "2026-07-22T11:00:00+08:00",
      chunkSize: 1,
      request,
    });

    expect(result.items.map(({ wordId }) => wordId)).toEqual(["let", "make"]);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("retries one locally invalid generation chunk", async () => {
    const invalidItems = generatedItems.map((item, index) => index === 0
      ? { ...item, text: "Please help me." }
      : item);
    const responses = [invalidItems, generatedItems];
    let index = 0;
    const request = (vi.fn(async () => ollamaResponse({ items: responses[index++] }))) as unknown as typeof fetch;

    const result = await generateWordContentWithOllama({
      plan,
      model: "generation-model",
      generatedAt: "2026-07-22T11:00:00+08:00",
      request,
    });

    expect(result.items).toEqual(generatedItems);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("runs review as a separate structured call with trusted metadata", async () => {
    const generation = {
      schemaVersion: 1 as const,
      planId: plan.id,
      generatedAt: "2026-07-22T11:00:00+08:00",
      model: "generation-model",
      promptVersion: plan.generationPromptVersion,
      items: generatedItems,
    };
    const batch = materializeWordContentCandidate(plan, generation);
    const passChecks = {
      grammar: "pass",
      naturalness: "pass",
      translation: "pass",
      difficulty: "pass",
      targetUse: "pass",
      answerUniqueness: "pass",
    } as const;
    const request = vi.fn(async () => ollamaResponse({
      items: batch.items.map(({ wordId }) => ({ wordId, checks: passChecks, issues: [] })),
    })) as unknown as typeof fetch;

    const result = await reviewWordContentWithOllama({
      batch,
      library,
      model: "review-model",
      reviewedAt: "2026-07-22T12:00:00+08:00",
      request,
    });

    expect(result).toMatchObject({
      batchId: batch.id,
      reviewModel: "review-model",
      promptVersion: "word-review-v1",
    });
    expect(request).toHaveBeenCalledOnce();
  });
});
