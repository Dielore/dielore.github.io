// Build gate (runs after every build). From the Vite manifest, the gzip size of:
// - each page's initial JS: the entry plus the page chunk and everything they import statically
//   (non-Home pages ≤ 100 KB; Home is reported, its film is the exception);
// - each lazy 3D chunk with its own imports, minus what the page already loaded (≤ 250 KB);
// - the stills (≤ 80 KB each for the formats browsers load: AVIF).
// Fails the build on any overrun.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { gzipSync } from "node:zlib";

const man = JSON.parse(readFileSync("dist/.vite/manifest.json", "utf8"));
const gz = (f) => gzipSync(readFileSync(`dist/${f}`), { level: 9 }).length;
const closure = (key, seen = new Set()) => {
  if (seen.has(key)) return seen;
  seen.add(key);
  for (const k of man[key].imports ?? []) closure(k, seen);
  return seen;
};
const kb = (b) => (b / 1024).toFixed(1);
const sum = (keys) => [...keys].filter((k) => man[k].file.endsWith(".js")).reduce((a, k) => a + gz(man[k].file), 0);
let bad = false;
const check = (label, bytes, limit) => {
  const over = limit && bytes > limit * 1024;
  if (over) bad = true;
  console.log(`size: ${label.padEnd(34)} ${kb(bytes).padStart(6)} KB gzip${limit ? ` (limit ${limit})` : ""}${over ? "  ← OVER" : ""}`);
};
const entry = closure("index.html");
for (const [key, v] of Object.entries(man)) {
  if (!key.startsWith("src/pages/") || !v.isDynamicEntry) continue;
  const page = closure(key, new Set(entry));
  const name = key.replace("src/pages/", "").replace(".tsx", "");
  check(`page ${name} (initial JS)`, sum(page), name === "Home" ? 0 : 100);
}
for (const [key, v] of Object.entries(man)) {
  if (!v.isDynamicEntry || !/^src\/(world|oss)\//.test(key)) continue;
  const lazy = closure(key);
  for (const k of entry) lazy.delete(k);
  check(`3D ${key.split("/").pop()}`, sum(lazy), 250);
}
for (const f of readdirSync("dist/stills").filter((f) => f.endsWith(".avif"))) check(`still ${f}`, statSync(`dist/stills/${f}`).size, 80);
if (bad) {
  console.error("size: over budget");
  process.exit(1);
}
