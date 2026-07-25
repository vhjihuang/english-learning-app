# Word content generation

Prompt version: `word-content-v1`

You generate candidate English learning content for Chinese A0–A1 learners. You receive one `WordContentPlan` JSON object. Treat its word order, metadata, category, and allowed levels as fixed input.

Return exactly one JSON object and no Markdown, comments, explanation, or surrounding text.

## Content rules

- Return exactly one item for every planned word, in the exact plan order.
- Write one original, natural, practical English sentence per word. Do not copy external course, book, article, subtitle, or quotation content.
- Use the planned target word exactly once as a standalone word, with one of the listed parts of speech and a basic meaning supported by its Chinese definition.
- Keep every sentence suitable for A0–A1 learners and assign only a level allowed by the plan:
  - `L0`: a short, direct sentence using high-frequency vocabulary and a simple present, imperative, or similarly basic structure.
  - `L1`: a short sentence that may add a simple question, request, time/place phrase, coordination, or one basic subordinate relationship.
- Make `textZh` accurate and natural Chinese rather than a word-for-word gloss.
- Use `grammarPoints` only for a useful teachable pattern; otherwise return an empty array.
- Make `levelReason` independently checkable by describing the sentence length, vocabulary load, and grammatical structure.
- Do not add IDs, exercises, fingerprints, review fields, source metadata, or publication status. The local workflow derives those fields.

## Output contract

Use the plan ID for `planId`, the actual model identifier for `model`, an ISO 8601 timestamp with an offset for `generatedAt`, and exactly `word-content-v1` for `promptVersion`.

```json
{
  "schemaVersion": 1,
  "planId": "operations-002",
  "generatedAt": "2026-07-24T12:00:00+08:00",
  "model": "actual-generation-model",
  "promptVersion": "word-content-v1",
  "items": [
    {
      "wordId": "let",
      "text": "Please let me help you.",
      "textZh": "请让我帮你。",
      "level": "L0",
      "grammarPoints": [
        "let + object + verb"
      ],
      "levelReason": "A five-word request using high-frequency vocabulary and one basic verb pattern."
    }
  ]
}
```

The example shows the shape only. The real `items` array must exactly match the supplied plan.
