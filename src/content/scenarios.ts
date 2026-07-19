import diningData from "../../data/scenarios/dining.json" with { type: "json" };
import directionsData from "../../data/scenarios/directions.json" with { type: "json" };
import greetingData from "../../data/scenarios/greeting.json" with { type: "json" };
import healthData from "../../data/scenarios/health.json" with { type: "json" };
import helpData from "../../data/scenarios/help.json" with { type: "json" };
import lodgingData from "../../data/scenarios/lodging.json" with { type: "json" };
import priceData from "../../data/scenarios/price.json" with { type: "json" };
import shoppingData from "../../data/scenarios/shopping.json" with { type: "json" };
import socialData from "../../data/scenarios/social.json" with { type: "json" };
import timeData from "../../data/scenarios/time.json" with { type: "json" };
import travelData from "../../data/scenarios/travel.json" with { type: "json" };
import workData from "../../data/scenarios/work.json" with { type: "json" };

import type { Scenario } from "./course.ts";

export const publishedScenarios = [
  diningData,
  directionsData,
  greetingData,
  timeData,
  priceData,
  shoppingData,
  travelData,
  lodgingData,
  helpData,
  healthData,
  workData,
  socialData,
] as unknown as Scenario[];
export const defaultScenario = publishedScenarios[0];
export function scenarioById(id: string | null): Scenario {
  return publishedScenarios.find((scenario) => scenario.id === id) ?? defaultScenario;
}
export const publishedExpressionById = new Map(
  publishedScenarios.flatMap(({ expressions }) =>
    expressions.map((expression) => [expression.id, expression] as const),
  ),
);
