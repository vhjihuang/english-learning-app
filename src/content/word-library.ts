import publishedWordContentData from "../../data/examples/published-word-content.json" with { type: "json" };
import wordLibraryData from "../../data/words/basic-english-850.json" with { type: "json" };

import type { WordContentItem } from "./word-content.ts";
import type { WordLibrary } from "./words.ts";

export type WordRecord = WordLibrary["words"][number];

const wordLibrary = wordLibraryData as unknown as WordLibrary;
const publishedWordContent = publishedWordContentData as unknown as {
  schemaVersion: 1;
  wordLibraryVersion: WordLibrary["contentVersion"];
  items: WordContentItem[];
};

export const words = wordLibrary.words;
export const wordCategories = wordLibrary.categories;
export const publishedWordContentById = new Map(
  publishedWordContent.items.map((item) => [item.wordId, item] as const),
);

export function wordById(id: string | null): WordRecord | undefined {
  return words.find((word) => word.id === id);
}
