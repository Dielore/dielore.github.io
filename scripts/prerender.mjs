// Renders every route to dist/<route>/index.html (and dist/404.html) with real text, titles and meta.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const dist = "dist";
const template = readFileSync(join(dist, "index.html"), "utf8");
const { render, routes } = await import(pathToFileURL(join(process.cwd(), "dist-ssr/entry-server.js")).href);
const site = JSON.parse(readFileSync("content/site.json", "utf8"));
// Route chunk per page (from the Vite manifest) → <link rel="modulepreload"> so hydration never waits on a waterfall.
const manifest = JSON.parse(readFileSync(join(dist, ".vite/manifest.json"), "utf8"));
const pageFile = { "/": "Home", "/how-it-works": "HowItWorks", "/open-source": "OpenSource", "/log": "Log", "/about": "About", "/contact": "Contact", "/404": "NotFound" };
const chunkFor = (route) => "/" + manifest[`src/pages/${pageFile[route]}.tsx`].file;

// Chapter 0 byte manifest: the first-frame bundle (entry JS, CSS, fonts, Chapter 1 still for this viewport).
const size = (p) => statSync(join(dist, p)).size;
const firstFrame = [
  ...[...template.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => ({ path: m[1] })),
  { path: chunkFor("/") },
  ...readdirSync(join(dist, "assets")).filter((f) => f.endsWith(".woff2")).map((f) => ({ path: `/assets/${f}` })),
  ...[["1440", "desktop"], ["390", "phone"]].map(([w, media]) => ({ path: `/stills/ch1-closed-${w}.avif`, media })).filter((f) => existsSync(join(dist, f.path))),
].map((f) => ({ ...f, size: size(f.path) }));
const preload = `<script>window.__BYTES=${JSON.stringify({ files: firstFrame })}</script>\n    <script>${readFileSync("src/preloader.js", "utf8")}</script>`;

const fill = (path) => {
  const { html, head } = render(path);
  return template
    .replace("<!--preload-->", path === "/" ? preload : "")
    .replace("<!--head-->", `${head}\n    <link rel="modulepreload" crossorigin href="${chunkFor(path)}">`)
    .replace("<!--app-->", html);
};

for (const route of routes) {
  const html = fill(route);
  if (route === "/") writeFileSync(join(dist, "index.html"), html);
  else if (route === "/404") writeFileSync(join(dist, "404.html"), html);
  else {
    mkdirSync(join(dist, route), { recursive: true });
    writeFileSync(join(dist, route, "index.html"), html);
  }
}

const urls = routes.filter((r) => r !== "/404").map((r) => `${site.site.origin}${r === "/" ? "/" : r + "/"}`);
writeFileSync(join(dist, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${u}</loc></url>`).join("\n")}\n</urlset>\n`);
console.log(`prerender: ${routes.length} routes, sitemap.xml`);
