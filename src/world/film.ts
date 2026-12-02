// The home film: one pinned, scroll-scrubbed track. Scroll progress maps to story time t, and every
// chapter is a window of t. This file is the single source of the choreography (camera keyframes, chapter windows,
// text beats) shared by the scene (World chunk) and the DOM (Home, HUD). Phase 1 covers t 0 → 0.72 (Chapters 1–5).
export const T_FILM = 1;
/** Track length in frame heights: 7.2 frames of scroll for Chapters 1–5 (t 0 → 0.72), 4.6 for Lore (t 0.72 → 1;
 *  the logo plays by itself from the first ring to the name, and the page scrolls along with it). */
export const FILM_LEN = 12.8;
const P_LORE = 7.2 / (FILM_LEN - 1); // scroll progress where Lore begins
/** Scroll progress (0..1 of the track) → story time t, and back. Piecewise linear: Lore gets more scroll per t. */
export const tAtP = (p: number) => (p <= P_LORE ? (0.72 * p) / P_LORE : 0.72 + (0.28 * (p - P_LORE)) / (1 - P_LORE));
export const pAtT = (t: number) => (t <= 0.72 ? (t / 0.72) * P_LORE : P_LORE + ((t - 0.72) / 0.28) * (1 - P_LORE));

export type Beat = { id: string; in0: number; in1: number; out0: number; out1: number };
export const BEATS: Beat[] = [
  { id: "chip", in0: -1, in1: -1, out0: 0.055, out1: 0.075 },
  { id: "storm", in0: 0.128, in1: 0.17, out0: 0.222, out1: 0.242 },
  { id: "cluster", in0: 0.262, in1: 0.292, out0: 0.37, out1: 0.395 },
  { id: "via-drop", in0: 0.42, in1: 0.46, out0: 0.575, out1: 0.6 },
  { id: "prove", in0: 0.612, in1: 0.642, out0: 0.7, out1: 0.72 },
  { id: "lore", in0: 0.74, in1: 0.745, out0: 9, out1: 9 },
];
/** Where each chapter starts (for the HUD chapter ticks). */
export const CHAPTER_T = [0, 0.13, 0.265, 0.425, 0.615, 0.72];

export const sstep = (a: number, b: number, x: number) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
export const beatIn = (b: Beat, t: number) => (b.in0 < 0 ? 1 : sstep(b.in0, b.in1, t));
export const beatOut = (b: Beat, t: number) => 1 - sstep(b.out0, b.out1, t);

export function chapterAt(t: number) {
  let c = 0;
  for (let i = 0; i < CHAPTER_T.length; i++) if (t >= CHAPTER_T[i] - 0.005) c = i;
  return Math.min(c, 5);
}

const easeIO = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
function keyed(keys: [number, number][], t: number) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t0, v0] = keys[i - 1], [t1, v1] = keys[i];
    if (t <= t1) return v0 + (v1 - v0) * easeIO((t - t0) / (t1 - t0));
  }
  return keys[keys.length - 1][1];
}

/** log10 magnification. Rest ×1.4; dolly to ×10; slow push through the storm; push into cluster 1 (×30, where the
 *  procedural die texture still holds); then the via descent, ×30 → ×100,000 with peak speed mid-drop (the die is
 *  already covered by the descent's own resolution-independent layers by ×35); Prove pulls back slightly. */
export const logMagAt = (t: number) =>
  keyed([[0, 0.15], [0.08, 0.15], [0.12, 1], [0.24, 1.08], [0.32, 1.08], [0.4, 1.48], [0.6, 5], [0.66, 5], [0.72, 4.8], [0.745, 0], [1, 0]], t);
/** The lid (Chapter 1): on at rest. The first scroll lifts it 6 mm (lift 0 → 1), then it floats up and away (off 0 → 1),
 *  done well before the dolly turns the camera top-down; scrolling back lowers it again. */
export const lidLiftAt = (t: number) => sstep(0.003, 0.025, t);
export const lidOffAt = (t: number) => sstep(0.022, 0.06, t);
/** Camera elevation (deg): 29° three-quarter → top-down for the dolly → 8° off top-down through the storm. */
export const elevationAt = (t: number) => keyed([[0, 29], [0.08, 29], [0.1, 89.5], [0.12, 89.5], [0.16, 82], [0.72, 80]], t);
/** How much the frame (not the hero column) is the stage, and the horizontal centre of the subject in that frame. */
export const frameTakeAt = (t: number) => keyed([[0.08, 0], [0.11, 1]], t);
export const frameCenterXAt = (t: number) => keyed([[0.12, 0.5], [0.17, 0.64], [0.72, 0.64]], t);
/** 0 → 1 as the camera target moves from the die centre to cluster 1 (the push-in). */
export const targetToClusterAt = (t: number) => keyed([[0.32, 0], [0.4, 1]], t);

/** Chapter 4 · the via descent's metal stack (µm above the gate; placeholder until the IHP SG13G2 GDS arrives).
 *  dir: 0 = tracks run along x, 1 = along z (alternating, as routing layers do). tone: grey level. */
export const VIA_LAYERS = [
  { name: "TopMetal2", y: 11.0, thick: 3.0, pitch: 14, width: 0.6, dir: 0, tone: 0.16 },
  { name: "TopMetal1", y: 7.2, thick: 2.0, pitch: 7, width: 0.5, dir: 1, tone: 0.17 },
  { name: "Metal5", y: 4.9, thick: 0.5, pitch: 0.9, width: 0.45, dir: 0, tone: 0.18 },
  { name: "Metal4", y: 3.9, thick: 0.5, pitch: 0.9, width: 0.45, dir: 1, tone: 0.19 },
  { name: "Metal3", y: 2.9, thick: 0.5, pitch: 0.8, width: 0.45, dir: 0, tone: 0.2 },
  { name: "Metal2", y: 1.9, thick: 0.45, pitch: 0.6, width: 0.45, dir: 1, tone: 0.21 },
  { name: "Metal1", y: 0.95, thick: 0.4, pitch: 0.42, width: 0.42, dir: 0, tone: 0.23 },
  { name: "GatPoly", y: 0.2, thick: 0.16, pitch: 0.5, width: 0.26, dir: 1, tone: 0.3 },
  { name: "Activ", y: 0.0, thick: 0.1, pitch: 1.6, width: 0.5, dir: 0, tone: 0.2 },
];
const LENS_HALF = Math.tan((12 * Math.PI) / 180); // the film's 24° lens
/** Camera distance from the gate (µm) along the view ray, from the true magnification (×1 = a 40 mm field). */
export const viaDistUm = (t: number) => 40000 / Math.pow(10, logMagAt(t)) / 2 / LENS_HALF;
/** The layer the camera is about to pass (or has reached), for the HUD readout. */
export function layerAt(t: number) {
  const camY = viaDistUm(t) * Math.sin((elevationAt(t) * Math.PI) / 180);
  return (VIA_LAYERS.find((l) => l.y < camY) ?? VIA_LAYERS[VIA_LAYERS.length - 1]).name;
}
/** 0..1: how fast the camera is falling (story time, so it scrubs exactly), for the stretch along the fall axis. */
export const fallSpeedAt = (t: number) => Math.min(1, Math.max(0, (logMagAt(t + 0.002) - logMagAt(t - 0.002)) / 0.004 / 28));
