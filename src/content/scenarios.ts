import diningData from "../../data/scenarios/dining.json" with { type: "json" };
import greetingData from "../../data/scenarios/greeting.json" with { type: "json" };
import helpData from "../../data/scenarios/help.json" with { type: "json" };
import timeData from "../../data/scenarios/time.json" with { type: "json" };

import type { Scenario } from "./course.ts";

export const publishedScenarios = [diningData, greetingData, timeData, helpData] as unknown as Scenario[];
export const defaultScenario = publishedScenarios[0];
export function scenarioById(id: string | null): Scenario {
  return publishedScenarios.find((scenario) => scenario.id === id) ?? defaultScenario;
}
export const publishedExpressionById = new Map(
  publishedScenarios.flatMap(({ expressions }) =>
    expressions.map((expression) => [expression.id, expression] as const),
  ),
);
