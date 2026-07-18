import { existsSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

describe("PWA assets", () => {
  it("ships a manifest and service worker for the static app shell", () => {
    expect(existsSync("public/manifest.webmanifest")).toBe(true);
    expect(existsSync("public/sw.js")).toBe(true);
    expect(readFileSync("public/sw.js", "utf8")).toContain("cacheShell");
  });
});
