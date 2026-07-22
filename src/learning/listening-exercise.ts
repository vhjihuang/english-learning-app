import type { Exercise, Scenario } from "../content/course.ts";

export type ListeningChoiceExercise = Pick<
  Exercise,
  "id" | "prompt" | "promptZh" | "targetWords"
> & {
  type: "listening_choice";
  text: string;
  audioName: string;
  options: string[];
  correctAnswer: string;
};

export function deriveListeningChoiceExercise(scenario: Scenario): ListeningChoiceExercise {
  const eligible = scenario.expressions.filter(({ targetWords }) => targetWords.length > 0);
  const seed = [...scenario.id].reduce((sum, character) => sum + character.charCodeAt(0), 0);
  const expression = eligible[seed % eligible.length];
  if (!expression) throw new Error(`Scenario ${scenario.id} has no target expression`);

  const distractors = [...new Set(
    scenario.expressions
      .filter(({ id }) => id !== expression.id)
      .map(({ textZh }) => textZh),
  )].filter((textZh) => textZh !== expression.textZh).slice(0, 2);
  if (distractors.length < 2) {
    throw new Error(`Scenario ${scenario.id} needs three unique listening options`);
  }

  const options = distractors;
  options.splice(seed % 3, 0, expression.textZh);

  return {
    id: `${scenario.id}-listening-choice`,
    type: "listening_choice",
    prompt: "Listen and choose the matching meaning.",
    promptZh: "听英文，选择对应的中文意思",
    targetWords: expression.targetWords,
    text: expression.text,
    audioName: expression.id,
    options,
    correctAnswer: expression.textZh,
  };
}
