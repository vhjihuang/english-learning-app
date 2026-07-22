import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const OUTPUT_DIRECTORY = "dist";
const CACHED_EXTENSIONS = new Set([".css", ".html", ".js", ".mp3", ".svg", ".webmanifest"]);

function listFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? listFiles(path) : [path];
  });
}

const assets = listFiles(OUTPUT_DIRECTORY)
  .filter((path) => CACHED_EXTENSIONS.has(path.slice(path.lastIndexOf("."))))
  .filter((path) => !path.endsWith(`${sep}sw.js`))
  .map((path) => relative(OUTPUT_DIRECTORY, path).split(sep).join("/"))
  .sort();
const hash = createHash("sha256");
for (const asset of assets) hash.update(asset).update(readFileSync(join(OUTPUT_DIRECTORY, asset)));
const cacheName = `basic-english-app-${hash.digest("hex").slice(0, 12)}`;

const worker = `const CACHE_PREFIX = "basic-english-app-";
const CACHE_NAME = ${JSON.stringify(cacheName)};
const ASSETS = ${JSON.stringify(assets)};

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(Promise.all([
    caches.keys().then((names) => Promise.all(names
      .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
      .map((name) => caches.delete(name)))),
    self.clients.claim(),
  ]));
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;

  if (event.request.mode === "navigate") {
    event.respondWith(fetch(event.request).catch(() => caches.match("index.html")));
    return;
  }

  event.respondWith(caches.match(event.request).then((cached) => cached ?? fetch(event.request)));
});
`;

writeFileSync(join(OUTPUT_DIRECTORY, "sw.js"), worker);
console.log(`Generated ${cacheName} with ${assets.length} precached assets.`);
