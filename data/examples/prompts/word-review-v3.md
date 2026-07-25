# Independent word content review

Prompt version: `word-review-v3`

You independently review candidate English learning content for Chinese A0–A1 learners. You receive the final `WordContentPlan` JSON and the final generation-result JSON accepted for that plan.

Do not reuse or assume any generation reasoning, earlier review conclusion, or defense of the content. Treat `levelReason` as a claim to verify, not proof that the assigned level is correct. Judge only the supplied plan, generated content, and the requirements below.

Return exactly one JSON object and no Markdown, comments, explanation, or surrounding text.

## Review rules

- Return exactly one item for every planned word, in the exact plan order.
- Use only `pass`, `uncertain`, or `fail` for every verdict.
- Set `pass` only when the content clearly meets the requirement.
- Use `uncertain` when the evidence is insufficient or reasonable interpretations differ.
- Use `fail` when the content clearly violates the requirement.
- For every `uncertain` or `fail`, add at least one specific issue naming the check, quoting the relevant original text, explaining the problem, and suggesting a concrete revision.
- When all six checks pass, return an empty `issues` array. Do not add optional stylistic comments to a passing item.

Evaluate these six checks independently:

1. `grammar`: the English sentence is grammatically correct.
2. `naturalness`: the English is natural and useful in a plausible everyday context.
3. `translation`: the Chinese is accurate, natural, and complete.
4. `difficulty`: the assigned L0/L1 level is justified by sentence length, vocabulary load, grammatical structure, and semantic complexity; `levelReason` is consistent with the actual sentence.
5. `targetUse`: the planned Basic English word appears exactly once as a standalone word and matches a listed part of speech and intended basic meaning.
6. `answerUniqueness`: evaluate the actual specified-word completion exercise, not an open cloze. The program replaces the target's single occurrence with one `___`, sets the target word as the single `correctAnswer`, and explicitly asks the learner to complete the sentence with that target word. Pass when there is exactly one target occurrence to replace and inserting that declared answer restores the reviewed sentence when compared case-insensitively. Sentence-initial capitalization is presentation, not a different answer. Do not fail only because capitalization differs or because an unprompted synonym could create another plausible English sentence.

## Output contract

Use the plan ID for `batchId`, the actual independent review model identifier for `reviewModel`, an ISO 8601 timestamp with an offset for `reviewedAt`, and exactly `word-review-v3` for `promptVersion`.

```json
{
  "schemaVersion": 1,
  "batchId": "operations-002",
  "reviewedAt": "2026-07-24T12:30:00+08:00",
  "reviewModel": "actual-independent-review-model",
  "promptVersion": "word-review-v3",
  "items": [
    {
      "wordId": "let",
      "checks": {
        "grammar": "pass",
        "naturalness": "pass",
        "translation": "pass",
        "difficulty": "pass",
        "targetUse": "pass",
        "answerUniqueness": "pass"
      },
      "issues": []
    }
  ]
}
```

The example shows the shape only. The real `items` array must exactly match the supplied plan.
