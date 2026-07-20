import type { ReadingProgress } from "./reading-progress.ts";
import type { ScenarioProgress } from "./progress.ts";
import type { DailySession } from "./daily-session.ts";
import type { ReviewCard } from "./review-store.ts";

type ContentVersion = { id: string; contentVersion: string };

export type LearningSummary = {
  completedDays: number;
  currentStreak: number;
  completedScenarios: number;
  completedReadings: number;
  dueReviewCount: number;
  reviewCardCount: number;
  reinforcementCards: ReviewCard[];
};

function previousLocalDate(localDate: string): string {
  const [year, month, day] = localDate.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, day!) - 86_400_000)
    .toISOString()
    .slice(0, 10);
}

export function buildLearningSummary(input: {
  today: string;
  sessions: DailySession[];
  scenarios: ContentVersion[];
  scenarioProgress: ScenarioProgress[];
  readings: ContentVersion[];
  readingProgress: ReadingProgress[];
  reviewCards: ReviewCard[];
}): LearningSummary {
  const completedDates = new Set(
    input.sessions.filter(({ completedAt }) => completedAt).map(({ localDate }) => localDate),
  );
  let cursor = completedDates.has(input.today) ? input.today : previousLocalDate(input.today);
  let currentStreak = 0;
  while (completedDates.has(cursor)) {
    currentStreak += 1;
    cursor = previousLocalDate(cursor);
  }

  const completedScenarioVersions = new Set(
    input.scenarioProgress
      .filter(({ completedAt }) => completedAt)
      .map(({ scenarioId, contentVersion }) => `${scenarioId}:${contentVersion}`),
  );
  const completedReadingVersions = new Set(
    input.readingProgress
      .filter(({ completedAt }) => completedAt)
      .map(({ readingId, contentVersion }) => `${readingId}:${contentVersion}`),
  );

  return {
    completedDays: completedDates.size,
    currentStreak,
    completedScenarios: input.scenarios.filter(({ id, contentVersion }) =>
      completedScenarioVersions.has(`${id}:${contentVersion}`),
    ).length,
    completedReadings: input.readings.filter(({ id, contentVersion }) =>
      completedReadingVersions.has(`${id}:${contentVersion}`),
    ).length,
    dueReviewCount: input.reviewCards.filter(({ nextReviewDate }) => nextReviewDate <= input.today).length,
    reviewCardCount: input.reviewCards.length,
    reinforcementCards: input.reviewCards
      .filter(({ box }) => box <= 2)
      .sort((a, b) =>
        a.box - b.box
        || a.nextReviewDate.localeCompare(b.nextReviewDate)
        || a.id.localeCompare(b.id),
      )
      .slice(0, 5),
  };
}
