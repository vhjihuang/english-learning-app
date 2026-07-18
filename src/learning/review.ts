export const DEFAULT_TIME_ZONE = "Asia/Shanghai";

export type ReviewBox = 1 | 2 | 3 | 4 | 5;
export type ReviewGrade = "again" | "hard" | "good";

export type ReviewSchedule = {
  box: ReviewBox;
  intervalDays: number;
  nextReviewDate: string;
};

const INTERVAL_DAYS: Record<ReviewBox, number> = {
  1: 1,
  2: 3,
  3: 7,
  4: 14,
  5: 30,
};

function addCalendarDays(localDate: string, days: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(localDate)) {
    throw new Error(`Invalid local date: ${localDate}`);
  }

  const date = new Date(`${localDate}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== localDate) {
    throw new Error(`Invalid local date: ${localDate}`);
  }
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function localDateForInstant(
  instant: Date,
  timeZone = DEFAULT_TIME_ZONE,
): string {
  if (Number.isNaN(instant.getTime())) throw new Error("Invalid review instant");

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    calendar: "iso8601",
    numberingSystem: "latn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function scheduleNewReview(reviewedOn: string): ReviewSchedule {
  return {
    box: 1,
    intervalDays: INTERVAL_DAYS[1],
    nextReviewDate: addCalendarDays(reviewedOn, INTERVAL_DAYS[1]),
  };
}

export function scheduleReview(
  currentBox: ReviewBox,
  grade: ReviewGrade,
  reviewedOn: string,
): ReviewSchedule {
  let box: ReviewBox;
  let intervalDays: number;

  if (grade === "again") {
    box = 1;
    intervalDays = INTERVAL_DAYS[1];
  } else if (grade === "hard") {
    box = currentBox;
    intervalDays = Math.max(1, Math.ceil(INTERVAL_DAYS[currentBox] / 2));
  } else {
    box = Math.min(5, currentBox + 1) as ReviewBox;
    intervalDays = INTERVAL_DAYS[box];
  }

  return {
    box,
    intervalDays,
    nextReviewDate: addCalendarDays(reviewedOn, intervalDays),
  };
}
