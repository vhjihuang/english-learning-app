import blueShirtData from "../../data/readings/blue-shirt.json" with { type: "json" };
import cityDayData from "../../data/readings/city-day.json" with { type: "json" };
import dinnerTomorrowData from "../../data/readings/dinner-tomorrow.json" with { type: "json" };
import lateTrainRoomData from "../../data/readings/late-train-room.json" with { type: "json" };

import type { Reading } from "./reading.ts";

export const publishedReadings = [
  cityDayData,
  blueShirtData,
  dinnerTomorrowData,
  lateTrainRoomData,
] as unknown as Reading[];

export function readingById(id: string | null): Reading | undefined {
  return publishedReadings.find((reading) => reading.id === id);
}
