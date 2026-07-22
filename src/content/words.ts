import { z } from "zod";

export const EXPECTED_CATEGORY_COUNTS = {
  operations: 100,
  general: 400,
  picturable: 200,
  qualities: 100,
  opposites: 50,
} as const;

export const categoryIdSchema = z.enum([
  "operations",
  "general",
  "picturable",
  "qualities",
  "opposites",
]);

export const partOfSpeechSchema = z.enum([
  "adj",
  "adv",
  "art",
  "conj",
  "int",
  "n",
  "ord",
  "prep",
  "pron",
  "v",
]);

const rawWordSchema = z.object({
  word: z.string().regex(/^[A-Za-z]+$/),
  pos: z.string().min(1),
  phonetic_us: z.string().min(1),
  phonetic_uk: z.string().min(1),
  cn: z.string().min(1),
});

export const rawWordLibrarySchema = z.object({
  meta: z.object({
    name: z.string().min(1),
    creator: z.string().min(1),
    year: z.number().int(),
    description: z.string().min(1),
    source: z.string().url(),
    translator: z.string().min(1),
    total: z.number().int().positive(),
  }),
  categories: z.array(
    z.object({
      id: categoryIdSchema,
      name: z.string().min(1),
      name_cn: z.string().min(1),
      count: z.number().int().positive(),
      description: z.string().min(1),
      words: z.array(rawWordSchema),
    }),
  ),
});

export const wordSchema = z.object({
  id: z.string().regex(/^[a-z]+$/),
  word: z.string().regex(/^[A-Za-z]+$/),
  pos: z.array(partOfSpeechSchema).min(1),
  phonetic_us: z.string().min(1),
  phonetic_uk: z.string().min(1),
  cn: z.string().min(1),
  category: categoryIdSchema,
});

export const wordLibrarySchema = z.object({
  schemaVersion: z.literal(1),
  contentVersion: z.literal("basic-english-850-v1"),
  source: z.object({
    name: z.string().min(1),
    creator: z.string().min(1),
    year: z.number().int(),
    description: z.string().min(1),
    url: z.string().url(),
    translator: z.string().min(1),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  categories: z.array(
    z.object({
      id: categoryIdSchema,
      name: z.string().min(1),
      name_cn: z.string().min(1),
      description: z.string().min(1),
      count: z.number().int().positive(),
    }),
  ),
  words: z.array(wordSchema).length(850),
});

const coverageSectionSchema = z.object({
  covered: z.number().int().nonnegative(),
  missing: z.number().int().nonnegative(),
  missingWordIds: z.array(z.string()),
});

export const coverageReportSchema = z.object({
  schemaVersion: z.literal(1),
  contentVersion: z.literal("basic-english-850-v1"),
  sourceSha256: z.string().regex(/^[a-f0-9]{64}$/),
  wordCount: z.literal(850),
  categoryCounts: z.record(categoryIdSchema, z.number().int()),
  dataQuality: z.object({
    duplicateWords: z.array(z.string()),
    cleanedDefinitions: z.array(
      z.object({
        wordId: z.string(),
        before: z.string(),
        after: z.string(),
      }),
    ),
  }),
  learningCoverage: z.object({
    examples: coverageSectionSchema,
    exercises: coverageSectionSchema,
  }),
  status: z.enum(["incomplete", "complete"]),
});

export type WordLibrary = z.infer<typeof wordLibrarySchema>;
export type CoverageReport = z.infer<typeof coverageReportSchema>;
export type LearningCoverageInput = {
  exampleWordIds?: Iterable<string>;
  exerciseWordIds?: Iterable<string>;
};

function cleanDefinitions(value: string) {
  const parts = value.split("；").map((part) => part.trim());
  return [...new Set(parts)].join("；");
}

export function buildWordData(
  rawInput: unknown,
  sourceSha256: string,
  learningCoverage: LearningCoverageInput = {},
): {
  library: WordLibrary;
  report: CoverageReport;
} {
  const raw = rawWordLibrarySchema.parse(rawInput);
  const categoryIds = raw.categories.map(({ id }) => id);

  if (new Set(categoryIds).size !== Object.keys(EXPECTED_CATEGORY_COUNTS).length) {
    throw new Error("Categories must contain each expected category exactly once");
  }

  const words = raw.categories.flatMap((category) => {
    const expectedCount = EXPECTED_CATEGORY_COUNTS[category.id];
    if (category.count !== expectedCount || category.words.length !== expectedCount) {
      throw new Error(
        `Category ${category.id} must contain ${expectedCount} words, got metadata=${category.count}, actual=${category.words.length}`,
      );
    }

    return category.words.map((rawWord) => ({
      id: rawWord.word.toLowerCase(),
      word: rawWord.word,
      pos: rawWord.pos.split(",").map((pos) => partOfSpeechSchema.parse(pos.trim())),
      phonetic_us: rawWord.phonetic_us,
      phonetic_uk: rawWord.phonetic_uk,
      cn: cleanDefinitions(rawWord.cn),
      category: category.id,
    }));
  });

  if (raw.meta.total !== 850 || words.length !== 850) {
    throw new Error(`Word library must contain 850 words, got metadata=${raw.meta.total}, actual=${words.length}`);
  }

  const seen = new Set<string>();
  const duplicateWords = words.flatMap(({ id }) => {
    if (seen.has(id)) return [id];
    seen.add(id);
    return [];
  });
  if (duplicateWords.length > 0) {
    throw new Error(`Duplicate words: ${duplicateWords.join(", ")}`);
  }

  const library = wordLibrarySchema.parse({
    schemaVersion: 1,
    contentVersion: "basic-english-850-v1",
    source: {
      name: raw.meta.name,
      creator: raw.meta.creator,
      year: raw.meta.year,
      description: raw.meta.description,
      url: raw.meta.source,
      translator: raw.meta.translator,
      sha256: sourceSha256,
    },
    categories: raw.categories.map(({ id, name, name_cn, description, words }) => ({
      id,
      name,
      name_cn,
      description,
      count: words.length,
    })),
    words,
  });

  const knownWordIds = new Set(library.words.map(({ id }) => id));
  const coverageSection = (coveredInput: Iterable<string> = []) => {
    const coveredWordIds = new Set(coveredInput);
    const unknownWordIds = [...coveredWordIds].filter((wordId) => !knownWordIds.has(wordId));
    if (unknownWordIds.length > 0) {
      throw new Error(`Coverage contains unknown word IDs: ${unknownWordIds.join(", ")}`);
    }
    const missingWordIds = library.words
      .map(({ id }) => id)
      .filter((wordId) => !coveredWordIds.has(wordId));
    return {
      covered: library.words.length - missingWordIds.length,
      missing: missingWordIds.length,
      missingWordIds,
    };
  };
  const examples = coverageSection(learningCoverage.exampleWordIds);
  const exercises = coverageSection(learningCoverage.exerciseWordIds);
  const report = coverageReportSchema.parse({
    schemaVersion: 1,
    contentVersion: library.contentVersion,
    sourceSha256,
    wordCount: library.words.length,
    categoryCounts: Object.fromEntries(
      library.categories.map(({ id, count }) => [id, count]),
    ),
    dataQuality: {
      duplicateWords,
      cleanedDefinitions: raw.categories.flatMap((category) =>
        category.words.flatMap((word) => {
          const cleaned = cleanDefinitions(word.cn);
          return cleaned === word.cn
            ? []
            : [{ wordId: word.word.toLowerCase(), before: word.cn, after: cleaned }];
        }),
      ),
    },
    learningCoverage: {
      examples,
      exercises,
    },
    status: examples.missing === 0 && exercises.missing === 0 ? "complete" : "incomplete",
  });

  return { library, report };
}
