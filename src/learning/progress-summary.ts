import type { ReadingProgress } from "./reading-progress.ts";
import type { ScenarioProgress } from "./progress.ts";
import type { DailySession } from "./daily-session.ts";
import type { ExerciseAttempt } from "./exercise-attempts.ts";
import type { ReviewCard, ReviewLog } from "./review-store.ts";

type ContentVersion = { id: string; contentVersion: string };

export type LearningSummary = {
  completedDays: number;
  currentStreak: number;
  completedScenarios: number;
  completedReadings: number;
  dueReviewCount: number;
  reviewCardCount: number;
  exerciseAttemptCount: number;
  reviewRatingCount: number;
  weaknessAreas: Array<{
    kind: "comprehension" | "listening" | "fill_blank" | "review_recall";
    label: string;
    issueCount: number;
    attemptCount: number;
    latestAt: string;
  }>;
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
  exerciseAttempts: ExerciseAttempt[];
  reviewLogs: ReviewLog[];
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
  const weaknessByKind = new Map<LearningSummary["weaknessAreas"][number]["kind"], {
    label: string;
    issueCount: number;
    attemptCount: number;
    latestAt: string;
  }>();
  const addEvidence = (
    kind: LearningSummary["weaknessAreas"][number]["kind"],
    label: string,
    issue: boolean,
    occurredAt: string,
  ) => {
    const current = weaknessByKind.get(kind) ?? {
      label,
      issueCount: 0,
      attemptCount: 0,
      latestAt: occurredAt,
    };
    current.attemptCount += 1;
    if (issue) current.issueCount += 1;
    if (occurredAt > current.latestAt) current.latestAt = occurredAt;
    weaknessByKind.set(kind, current);
  };
  for (const attempt of input.exerciseAttempts) {
    const exerciseArea = attempt.exerciseType === "listening_choice"
      ? ["listening", "听辨选择"] as const
      : attempt.exerciseType === "fill_blank"
        ? ["fill_blank", "填空回忆"] as const
        : ["comprehension", "理解选择"] as const;
    addEvidence(
      exerciseArea[0],
      exerciseArea[1],
      !attempt.correct,
      attempt.attemptedAt,
    );
  }
  const visibleReviewCardIds = new Set(input.reviewCards.map(({ id }) => id));
  const visibleReviewLogs = input.reviewLogs.filter(({ reviewCardId }) =>
    visibleReviewCardIds.has(reviewCardId),
  );
  for (const log of visibleReviewLogs) {
    addEvidence(
      "review_recall",
      "表达复习",
      log.grade !== "good",
      log.reviewedAt,
    );
  }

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
    exerciseAttemptCount: input.exerciseAttempts.length,
    reviewRatingCount: visibleReviewLogs.length,
    weaknessAreas: [...weaknessByKind.entries()]
      .flatMap(([kind, area]) => area.issueCount > 0 ? [{ kind, ...area }] : [])
      .sort((a, b) =>
        b.issueCount - a.issueCount
        || b.latestAt.localeCompare(a.latestAt)
        || a.kind.localeCompare(b.kind),
      ),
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
