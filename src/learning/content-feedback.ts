import { z } from "zod";

import { idSchema } from "../content/course.ts";
import {
  CONTENT_FEEDBACK_STORE,
  openDatabase,
  requestResult,
  transactionComplete,
} from "./database.ts";

export const feedbackTargetSchema = z.object({
  collectionType: z.enum(["scenario", "reading"]),
  collectionId: idSchema,
  contentVersion: idSchema,
  contentType: z.enum(["expression", "exercise", "reading_segment"]),
  contentId: idSchema,
});

export const contentFeedbackSchema = feedbackTargetSchema.extend({
  schemaVersion: z.literal(1),
  id: z.string().trim().min(1),
  category: z.enum(["english", "translation", "answer", "difficulty", "other"]),
  note: z.string().trim().max(300).optional(),
  status: z.literal("pending"),
  createdAt: z.string().datetime({ offset: true }),
  updatedAt: z.string().datetime({ offset: true }),
}).superRefine((feedback, context) => {
  const expectedId = feedbackId(feedback);
  if (feedback.id !== expectedId) {
    context.addIssue({
      code: "custom",
      message: "Content feedback ID does not match its target",
      path: ["id"],
    });
  }
});

export type FeedbackTarget = z.infer<typeof feedbackTargetSchema>;
export type ContentFeedback = z.infer<typeof contentFeedbackSchema>;
export type FeedbackCategory = ContentFeedback["category"];

function feedbackId(target: FeedbackTarget): string {
  return [
    target.collectionType,
    target.collectionId,
    target.contentVersion,
    target.contentType,
    target.contentId,
  ].join(":");
}

export function contentFeedbackKey(target: FeedbackTarget): string {
  const value = feedbackTargetSchema.parse(target);
  return feedbackId(value);
}

export async function loadContentFeedback(
  target: FeedbackTarget,
): Promise<ContentFeedback | undefined> {
  const database = await openDatabase();
  const stored = await requestResult<unknown>(
    database
      .transaction(CONTENT_FEEDBACK_STORE, "readonly")
      .objectStore(CONTENT_FEEDBACK_STORE)
      .get(contentFeedbackKey(target)),
  );
  return stored === undefined ? undefined : contentFeedbackSchema.parse(stored);
}

export async function listContentFeedback(): Promise<ContentFeedback[]> {
  const database = await openDatabase();
  const stored = await requestResult<unknown[]>(
    database
      .transaction(CONTENT_FEEDBACK_STORE, "readonly")
      .objectStore(CONTENT_FEEDBACK_STORE)
      .getAll(),
  );
  return z.array(contentFeedbackSchema).parse(stored).sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
}

export async function saveContentFeedback(feedback: ContentFeedback): Promise<void> {
  const validated = contentFeedbackSchema.parse(feedback);
  const database = await openDatabase();
  const transaction = database.transaction(CONTENT_FEEDBACK_STORE, "readwrite");
  transaction.objectStore(CONTENT_FEEDBACK_STORE).put(validated);
  await transactionComplete(transaction);
}

export async function deleteContentFeedback(target: FeedbackTarget): Promise<void> {
  const database = await openDatabase();
  const transaction = database.transaction(CONTENT_FEEDBACK_STORE, "readwrite");
  transaction.objectStore(CONTENT_FEEDBACK_STORE).delete(contentFeedbackKey(target));
  await transactionComplete(transaction);
}
