import cityDayData from "../../data/readings/city-day.json" with { type: "json" };

import type { Reading } from "./reading.ts";

export const publishedReadings = [cityDayData] as unknown as Reading[];

export function readingById(id: string | null): Reading | undefined {
  return publishedReadings.find((reading) => reading.id === id);
}
