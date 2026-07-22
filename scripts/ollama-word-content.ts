import { z } from "zod";

import {
  validateWordContentGenerationResult,
  validateWordContentReviewResult,
  wordContentGenerationResultSchema,
  wordContentReviewResultSchema,
  type WordContentBatch,
  type WordContentGenerationResult,
  type WordContentPlan,
  type WordContentReviewResult,
} from "../src/content/word-content.ts";
import type { WordLibrary } from "../src/content/words.ts";
import { materializeWordContentCandidate } from "./word-content-workflow.ts";

const ollamaResponseSchema = z.object({
  message: z.object({ content: z.string().trim().min(1) }),
});

type OllamaRequest = typeof fetch;

function chunks<T>(items: T[], size: number): T[][] {
  if (!Number.isInteger(size) || size < 1 || size > 25) {
    throw new Error("Model chunk size must be an integer from 1 to 25");
  }
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size),
  );
}

function localOllamaUrl(input: string): URL {
  const url = new URL(input);
  if (url.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) {
    throw new Error("Ollama URL must use local HTTP on localhost or a loopback address");
  }
  return url;
}

async function requestStructuredOutput<T>(input: {
  baseUrl: string;
  model: string;
  prompt: string;
  schema: z.ZodType<T>;
  timeoutMs: number;
  request?: OllamaRequest;
}): Promise<T> {
  const endpoint = new URL("/api/chat", localOllamaUrl(input.baseUrl));
  let response: Response;
  try {
    response = await (input.request ?? fetch)(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: input.model,
        stream: false,
        format: z.toJSONSchema(input.schema),
        messages: [{ role: "user", content: input.prompt }],
        options: { temperature: 0 },
      }),
      signal: AbortSignal.timeout(input.timeoutMs),
    });
  } catch (error) {
    throw new Error(
      `Ollama request failed: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
  if (!response.ok) throw new Error(`Ollama request failed with HTTP ${response.status}`);

  const envelope = ollamaResponseSchema.parse(await response.json());
  let output: unknown;
  try {
    output = JSON.parse(envelope.message.content);
  } catch (error) {
    throw new Error("Ollama returned invalid JSON content", { cause: error });
  }
  return input.schema.parse(output);
}

export async function generateWordContentWithOllama(input: {
  plan: WordContentPlan;
  model: string;
  generatedAt: string;
  baseUrl?: string;
  timeoutMs?: number;
  chunkSize?: number;
  request?: OllamaRequest;
}): Promise<WordContentGenerationResult> {
  const languageOutputSchema = wordContentGenerationResultSchema.pick({ items: true });
  const generatedItems = [];
  for (const words of chunks(input.plan.words, input.chunkSize ?? 5)) {
    const basePrompt = [
      "Create one original Basic English example for every planned word.",
      "Return only the requested JSON object; fixed metadata is added by local code.",
      "Rules:",
      "- Keep the exact input order and wordId values.",
      "- Use the target word exactly once as a standalone English word.",
      "- Use its listed part of speech and a basic meaning from cn.",
      "- Write one natural A0-A1 sentence, normally 3-10 words.",
      "- Write an accurate, natural Chinese translation.",
      "- Choose only a level allowed by the plan.",
      "- grammarPoints may be empty; levelReason must cite sentence length and structure.",
      "- Do not inflect, pluralize, or otherwise change the target word spelling.",
      JSON.stringify({ levels: input.plan.scope.levels, words }),
    ].join("\n");
    let accepted: z.infer<typeof languageOutputSchema> | undefined;
    for (let attempt = 0; attempt < 2 && !accepted; attempt += 1) {
      const output = await requestStructuredOutput({
        baseUrl: input.baseUrl ?? "http://127.0.0.1:11434",
        model: input.model,
        timeoutMs: input.timeoutMs ?? 300_000,
        request: input.request,
        schema: languageOutputSchema,
        prompt: attempt === 0
          ? basePrompt
          : `${basePrompt}\nThe previous response failed local validation. Correct the word order and exact target spelling.`,
      });
      const expectedIds = words.map(({ wordId }) => wordId);
      const actualIds = output.items.map(({ wordId }) => wordId);
      const invalidTarget = output.items.find(({ wordId, text }) => (
        (text.match(new RegExp(`\\b${wordId}\\b`, "gi")) ?? []).length !== 1
      ));
      if (JSON.stringify(actualIds) === JSON.stringify(expectedIds) && !invalidTarget) {
        accepted = output;
      } else if (attempt === 1) {
        throw new Error(
          invalidTarget
            ? `Generated example must contain ${invalidTarget.wordId} exactly once`
            : "Generation result words must exactly match the plan order",
        );
      }
    }
    if (!accepted) throw new Error("Ollama generation produced no accepted items");
    generatedItems.push(...accepted.items);
  }
  const result = validateWordContentGenerationResult({
    schemaVersion: 1,
    planId: input.plan.id,
    generatedAt: input.generatedAt,
    model: input.model,
    promptVersion: input.plan.generationPromptVersion,
    items: generatedItems,
  }, input.plan);
  materializeWordContentCandidate(input.plan, result);
  return result;
}

export async function reviewWordContentWithOllama(input: {
  batch: WordContentBatch;
  library: WordLibrary;
  model: string;
  reviewedAt: string;
  promptVersion?: string;
  baseUrl?: string;
  timeoutMs?: number;
  chunkSize?: number;
  request?: OllamaRequest;
}): Promise<WordContentReviewResult> {
  const wordById = new Map(input.library.words.map((word) => [word.id, word] as const));
  const reviewItems = input.batch.items.map((item) => {
    const word = wordById.get(item.wordId);
    if (!word) throw new Error(`Unknown review word: ${item.wordId}`);
    return { word, example: item.example, exercise: item.exercise };
  });
  const languageOutputSchema = z.object({ items: wordContentReviewResultSchema.shape.items });
  const reviewedItems = [];
  for (const items of chunks(reviewItems, input.chunkSize ?? 5)) {
    const output = await requestStructuredOutput({
      baseUrl: input.baseUrl ?? "http://127.0.0.1:11434",
      model: input.model,
      timeoutMs: input.timeoutMs ?? 300_000,
      request: input.request,
      schema: languageOutputSchema,
      prompt: [
        "Independently audit every generated Basic English item.",
        "Return only the requested JSON object in the exact input order.",
        "For each check use only pass, uncertain, or fail. Any uncertain or fail must be explained in issues.",
        "Check grammar, naturalness, Chinese translation, A0-A1 difficulty, target word meaning/part of speech, and fill-blank answer uniqueness.",
        "Do not rewrite, defend, publish, or silently correct the candidate.",
        JSON.stringify(items),
      ].join("\n"),
    });
    reviewedItems.push(...output.items);
  }
  return validateWordContentReviewResult({
    schemaVersion: 1,
    batchId: input.batch.id,
    reviewedAt: input.reviewedAt,
    reviewModel: input.model,
    promptVersion: input.promptVersion ?? "word-review-v1",
    items: reviewedItems,
  }, input.batch);
}
