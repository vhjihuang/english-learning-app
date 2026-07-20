import { describe, expect, it } from "vitest";

import {
  contentFeedbackKey,
  contentFeedbackSchema,
  deleteContentFeedback,
  listContentFeedback,
  loadContentFeedback,
  saveContentFeedback,
} from "../src/learning/content-feedback.ts";

const target = {
  collectionType: "scenario" as const,
  collectionId: "dining",
  contentVersion: "dining-v1",
  contentType: "exercise" as const,
  contentId: "dining-choice-order",
};

describe("content feedback", () => {
  it("creates a stable versioned target key and validates feedback", () => {
    const id = contentFeedbackKey(target);
    const feedback = contentFeedbackSchema.parse({
      ...target,
      schemaVersion: 1,
      id,
      category: "answer",
      note: "两个选项都像正确答案。",
      status: "pending",
      createdAt: "2026-07-20T01:00:00.000Z",
      updatedAt: "2026-07-20T01:00:00.000Z",
    });

    expect(id).toBe("scenario:dining:dining-v1:exercise:dining-choice-order");
    expect(feedback.category).toBe("answer");
    expect(() => contentFeedbackSchema.parse({ ...feedback, note: "x".repeat(301) })).toThrow();
    expect(() => contentFeedbackSchema.parse({ ...feedback, id: "wrong-id" })).toThrow(
      "Content feedback ID does not match its target",
    );
  });

  it("fails clearly when IndexedDB is unavailable", async () => {
    const feedback = contentFeedbackSchema.parse({
      ...target,
      schemaVersion: 1,
      id: contentFeedbackKey(target),
      category: "answer",
      status: "pending",
      createdAt: "2026-07-20T01:00:00.000Z",
      updatedAt: "2026-07-20T01:00:00.000Z",
    });

    await expect(loadContentFeedback(target)).rejects.toThrow("IndexedDB is unavailable");
    await expect(listContentFeedback()).rejects.toThrow("IndexedDB is unavailable");
    await expect(saveContentFeedback(feedback)).rejects.toThrow("IndexedDB is unavailable");
    await expect(deleteContentFeedback(target)).rejects.toThrow("IndexedDB is unavailable");
  });
});
