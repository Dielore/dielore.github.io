// Static server that mimics GitHub Pages: /route -> /route/ redirect, index.html per directory, 404.html (status 404) for misses.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

// The preview must run on WSL's Linux Node. Windows Node (what a bare `npm` resolves to when nvm isn't loaded) serves
// the files across the slow \\wsl$ 9P bridge and competes with WSL's localhost relay for the same port, so Chrome
// gets answers from two different servers: pages then open only some of the time.
if (process.platform === "win32") {
  console.error("serve: this is Windows Node. Run the preview from WSL with Linux Node (nvm): `source ~/.nvm/nvm.sh && npm run preview`.");
  process.exit(1);
}
const root = join(process.cwd(), "dist");
const port = Number(process.env.PORT ?? 4173);
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".xml": "application/xml", ".txt": "text/plain", ".json": "application/json", ".webp": "image/webp", ".mp4": "video/mp4", ".avif": "image/avif", ".bin": "application/octet-stream" };

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  let file = normalize(join(root, decodeURIComponent(url.pathname)));
  if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
  try {
    const s = await stat(file);
    if (s.isDirectory()) {
      if (!url.pathname.endsWith("/")) { res.writeHead(301, { Location: url.pathname + "/" + url.search }).end(); return; }
      file = join(file, "index.html");
    }
    // hashed build assets never change; everything else (HTML above all) revalidates, so a rebuild is never mixed
    // with an old page in the browser's cache
    const cache = url.pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache";
    res.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream", "Cache-Control": cache }).end(await readFile(file));
  } catch {
    res.writeHead(404, { "Content-Type": types[".html"] }).end(await readFile(join(root, "404.html")));
  }
})
  .on("error", (e) => {
    if (e.code === "EADDRINUSE") console.error(`serve: port ${port} is already in use (another preview is running?). Open http://localhost:${port}/ or stop it first.`);
    else console.error(e);
    process.exit(1);
  })
  .listen(port, () => console.log(`serving dist on http://localhost:${port}/`));
