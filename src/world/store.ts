// Shared state between the DOM (home page, HUD, preloader) and the WebGL world. No React state: read per frame.
import type { TrailerState } from "./trailerTypes";
/** The teaser's sources are not part of this site: here ?trailer stays off (an empty glob). */
const HAS_TRAILER = Object.keys(import.meta.glob("../../trailer/timeline.ts")).length > 0;
export type Live = { mag: number; fovMm: number; barMm: number };
export type Rect = { left: number; top: number; width: number; height: number; bottom: number };

const params = typeof location === "undefined" ? new URLSearchParams() : new URLSearchParams(location.search);

export const world = {
  /** Story progress (0..0.12 covers Chapter 1 and the dolly to ×10). Pure input to render(). */
  t: 0,
  /** ?rec only (window.__render's second argument): ≥ 1e5 renders the lid already gone (the lid-off still, the finale
   *  and trailer renders); otherwise the lid follows t, as it does live. */
  introMs: -1,
  /** ?rec: deterministic stepping via window.__render */
  rec: params.has("rec"),
  hud: params.get("hud") !== "0",
  /** ?nograin: render without film grain (stills add it back as a light overlay, so they compress well) */
  noGrain: params.has("nograin"),
  /** ?finale: the logo finale alone, full frame, no page UI */
  finaleOnly: params.has("finale"),
  /** ?trailer: the teaser at trailer second trailerT, no page UI */
  trailer: HAS_TRAILER && params.has("trailer"),
  /** ?trailer&push: the phone cut's push-in on the chamfer for the cut beat */
  trailerPush: params.has("push"),
  trailerT: 0,
  /** the trailer's state at trailerT (World sets it, so the timeline stays out of the page bundles) */
  tr: null as TrailerState | null,
  tOverride: params.has("t") ? Number(params.get("t")) : null,
  qOverride: params.has("q") ? Number(params.get("q")) : null,
  pointer: { x: 0, y: 0, dx: 0, dy: 0, inside: false, probing: false },
  /** true once the live scene has presented a frame */
  ready: false,
  lost: false,
  onDie: false,
  live: null as Live | null,
  /** drag-to-rotate input (radians of target yaw/pitch while the pointer is down) */
  drag: { active: false, yaw: 0, pitch: 0 },
  /** press-and-hold on the die: look one level deeper */
  deep: false,
  /** projected screen positions of the three cluster labels (client px), visibility 0..1 */
  clusters: [] as { x: number; y: number; px: number; py: number; v: number }[],
  /** scroll the film to a story time (set by the home page) */
  scrollToT: null as null | ((t: number) => void),
  /** live HUD status labels from the film (night clock, failing count, reruns); null = chapter defaults */
  extra: null as string[] | null,
  /** film geometry in client px, published by the home page from its scroll handler (before it writes styles),
   *  so the render loop never forces a layout */
  geo: null as null | { pin: Rect; stage: Rect },
  /** detect-gpu's reading (for ?fps / ?bench) */
  gpu: "",
  /** ?fps overlay · ?bench runs the film at every tier and prints frame times */
  fps: params.has("fps") || params.has("bench"),
  bench: params.has("bench"),
  /** while ?bench measures: every frame's duration (ms) */
  frameLog: null as number[] | null,
};

/** WebGL2 support without creating a context (a throwaway context blocks the main thread for ~250 ms on some
 *  GPUs). If the real context later fails, the world reports "lost" and the stills take over. */
export const hasWebGL2 = () => typeof window !== "undefined" && "WebGL2RenderingContext" in window;

type Fn = () => void;
const subs = new Set<Fn>();
export const subscribe = (fn: Fn) => {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
};
export const emit = () => subs.forEach((f) => f());

export { T_FILM as T_END } from "./film";
export const PROBE_OFF_T = 0.08;

/** Bar label snaps to 1-2-5 steps; bar length stays fixed. */
export function snap125(mm: number) {
  const p = Math.pow(10, Math.floor(Math.log10(mm)));
  const n = mm / p;
  return (n >= 5 ? 5 : n >= 2 ? 2 : 1) * p;
}
export function fmtLen(mm: number) {
  if (mm >= 1) return `${mm >= 10 ? mm.toFixed(1) : mm.toFixed(mm < 2 ? 2 : 1)} mm`;
  if (mm >= 1e-3) return `${(mm * 1e3).toFixed(0)} µm`;
  return `${(mm * 1e6).toFixed(0)} nm`;
}
export function fmtMag(m: number) {
  return `×${m < 10 ? m.toFixed(1).replace(/\.0$/, "") : Math.round(m).toLocaleString("en-US")}`;
}
