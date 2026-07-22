import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";

function requireFile(path: string): string {
  if (!existsSync(path)) throw new Error(`Missing PWA build artifact: ${path}`);
  return readFileSync(path, "utf8");
}

function listFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? listFiles(path) : [path];
  });
}

const manifest = JSON.parse(requireFile("dist/manifest.webmanifest")) as Record<string, unknown>;
if (manifest.start_url !== "." || manifest.scope !== "." || manifest.display !== "standalone") {
  throw new Error("PWA manifest must support standalone subdirectory deployment");
}

const worker = requireFile("dist/sw.js");
const cachedBuildAssets = listFiles("dist")
  .filter((path) => /\.(?:css|html|js|mp3|svg|webmanifest)$/.test(path))
  .filter((path) => !path.endsWith("sw.js"))
  .map((path) => relative("dist", path).split(sep).join("/"));
for (const required of [
  "CACHE_NAME",
  "caches.delete(name)",
  "SKIP_WAITING",
  ...cachedBuildAssets,
]) {
  if (!worker.includes(required)) throw new Error(`Service worker does not precache: ${required}`);
}

console.log("Validated generated manifest, update cleanup, app shell, and static audio cache.");
