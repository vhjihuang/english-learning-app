import diningData from "../../data/scenarios/dining.json" with { type: "json" };
import greetingData from "../../data/scenarios/greeting.json" with { type: "json" };

import type { Scenario } from "./course.ts";

export const publishedScenarios = [diningData, greetingData] as unknown as Scenario[];
export const defaultScenario = publishedScenarios[0];
export const publishedExpressionById = new Map(
  publishedScenarios.flatMap(({ expressions }) =>
    expressions.map((expression) => [expression.id, expression] as const),
  ),
);
