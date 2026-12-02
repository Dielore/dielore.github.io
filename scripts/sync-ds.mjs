// Copies design-system files the site consumes. design-system/ stays the source of truth and is never edited.
// - tokens.css: copied as-is.
// - components/bundle.css: copied with the Google Fonts @import removed (fonts are self-hosted).
// - the logo and lockup SVGs: copied byte-for-byte, then SHA-256 verified (the founder photo ships as public/photos).
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ds = "design-system";
const gen = "src/styles/generated";
mkdirSync(gen, { recursive: true });
mkdirSync("public/brand", { recursive: true });

writeFileSync(join(gen, "tokens.css"), readFileSync(join(ds, "tokens.css")));
const bundle = readFileSync(join(ds, "components/bundle.css"), "utf8").replace(/^@import url\([^)]*\);\n?/m, "");
if (/googleapis|gstatic/.test(bundle)) throw new Error("bundle.css still references Google Fonts");
writeFileSync(join(gen, "bundle.css"), bundle);

const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const copies = [];
for (const dir of ["Logos", "Lockup"]) {
  for (const f of readdirSync(join(ds, "assets", dir))) {
    if (f.endsWith(".svg")) copies.push([join(ds, "assets", dir, f), join("public/brand", f)]);
  }
}
for (const [from, to] of copies) {
  mkdirSync(join(to, ".."), { recursive: true });
  cpSync(from, to);
  if (sha(from) !== sha(to)) throw new Error(`asset copy mismatch: ${to}`);
}
// detect-gpu benchmark data, self-hosted (no CDN request)
cpSync("node_modules/detect-gpu/dist/benchmarks", "public/benchmarks", { recursive: true });
console.log(`sync-ds: ${copies.length} assets verified by SHA-256, tokens + bundle written`);
