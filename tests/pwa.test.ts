import { existsSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

describe("PWA assets", () => {
  it("generates versioned offline assets instead of shipping a hand-written worker", () => {
    const builder = readFileSync("scripts/build-pwa.ts", "utf8");
    expect(existsSync("public/manifest.webmanifest")).toBe(true);
    expect(existsSync("public/sw.js")).toBe(false);
    expect(builder).toContain('createHash("sha256")');
    expect(builder).toContain('".mp3"');
    expect(builder).toContain("caches.delete(name)");
    expect(builder).toContain('event.request.mode === "navigate"');
  });

  it("exposes offline readiness and explicit update actions", () => {
    const status = readFileSync("src/components/PwaStatus.vue", "utf8");
    expect(status).toContain("offlineReady");
    expect(status).toContain("needRefresh");
    expect(status).toContain("updateServiceWorker");
    expect(status).toContain("registrationFailed");
    expect(status).toContain('postMessage({ type: "SKIP_WAITING" })');
    expect(status).toContain("import.meta.env.DEV");
    expect(status).toContain("navigator.serviceWorker.ready");
    expect(readFileSync("index.html", "utf8")).toContain('"%MODE%" === "development"');
  });
});
