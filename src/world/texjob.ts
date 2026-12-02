// The texture worker, startable before the 3D code has loaded. The first live frame uses small textures (FIRST_TEX):
// the die and its layout are under the closed lid, so it looks the same, and the full-size ones follow (World.tsx).
// main.tsx starts that small job with the page; textures.ts takes its result.
import type { Maps } from "./texgen";

export const FIRST_TEX = 512;
export type RawTextures = { die: Maps; ceramic: { size: number; data: Uint8Array }; shadow: { size: number; data: Uint8Array }; layers: { size: number; data: Uint8Array } };

let early: Promise<RawTextures> | null = null;
const run = (size: number) =>
  new Promise<RawTextures>((resolve, reject) => {
    const w = new Worker(new URL("./texture.worker.ts", import.meta.url), { type: "module" });
    w.onerror = (e) => reject(e);
    w.onmessage = (e: MessageEvent<RawTextures>) => (w.terminate(), resolve(e.data));
    w.postMessage({ die: size, layers: size });
  });

export function warmTextures() {
  early = run(FIRST_TEX);
  early.catch(() => undefined);
}

export function rawTextures(size: number) {
  if (size !== FIRST_TEX || !early) return run(size);
  const job = early;
  early = null;
  return job;
}
