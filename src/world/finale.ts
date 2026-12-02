// Chapter 6 · Lore: the logo finale as one reusable, frame-steppable timeline in seconds (also the trailer).
// Everything that moves (the 3D rings, cuts and camera; the 2D hand-off, slide, wordmark mask, tagline, red → copper,
// the HUD's open-bug count) reads its state from finaleAt(s), a pure function, so any second renders identically
// whether it is reached by scroll, by stepping in ?rec, or played on its own (?finale).
//
//  0.0–1.0   black; the light comes up
//  1.0–5.6   the three rings rise and lock into the D, innermost first, each faster than the last (one resolved bug each)
//  5.6–7.0   hold; the camera keeps its slow orbit
//  7.0–7.6   a blade of light cuts the pin-1 chamfer · 7.6–8.8 the corner falls away · 8.8–9.8 hold
//  9.8–10.6  a red blade cuts the debug path · 10.6–11.8 the cut blocks fall away · 11.8–12.6 hold on the red line
// 12.6–13.6  the camera settles face-on (long lens) · 13.6–14.2 hand-off to the exact master SVG
// 14.4–17.0  the D slides left and the wordmark reveals behind a mask
// 17.2–18.6  "Every failure leaves knowledge." · 18.0–19.0 the red at the cut turns copper · 19.0–20.0 hold
export const FINALE_S = 20;
/** Film time window of the finale in the home film (t → s is linear inside it). */
export const FINALE_T0 = 0.745, FINALE_T1 = 0.975;
/** Linear: the whole 20 s timeline on t (frame-stepped recordings: ?rec). */
export const sAt = (t: number) => Math.min(FINALE_S, Math.max(0, ((t - FINALE_T0) / (FINALE_T1 - FINALE_T0)) * FINALE_S));

// The site plays the logo by itself: scroll scrubs the light coming up (0–1 s) and the ending after the name (17–20 s),
// but from the moment the inner ring starts to rise to the full wordmark (AUTO_S0 → AUTO_S1) a playhead runs on its own
// at a moderate pace (~8 s, siteRate) and the page scrolls along with it. Scroll is never locked: scrolling down
// runs the playhead faster (up to CHASE × its pace, every frame in order), scrolling up rewinds it with the scroll, and
// it carries on forward once the scroll rests. The driver lives in Home (useFilm); the timeline itself is unchanged.
export const AUTO_S0 = 1.4, AUTO_S1 = 17.0, CHASE = 3;
/** Film time where the site's formation starts: the end of the zoom-out, while it is still fading (no black between).
 *  Its first frame is already AUTO_S0: lit, the inner ring in view. */
export const SITE_T0 = 0.73;
/** Site playback pace (timeline seconds per second): the motion at 1.8×, the holds between beats at twice that. */
const HOLDS: [number, number][] = [[5.6, 7.0], [8.8, 9.8], [11.8, 12.6], [14.2, 14.4]];
export const siteRate = (s: number) => (HOLDS.some(([a, b]) => s >= a && s < b) ? 3.6 : 1.8);
/** The site's scroll → finale second map (piecewise linear from SITE_T0): the self-playing span (the page moves through
 *  it as it plays), then a long scroll for the tagline and copper. Before SITE_T0 there is nothing (0). */
const KNOTS: [number, number][] = [[0, AUTO_S0], [0.65, AUTO_S1], [1, FINALE_S]];
export function siteS(t: number) {
  if (t < SITE_T0 - 1e-4) return 0; // (scroll positions are whole pixels)
  const x = Math.min(1, Math.max(0, (t - SITE_T0) / (FINALE_T1 - SITE_T0)));
  for (let i = 1; i < KNOTS.length; i++) {
    const [x0, s0] = KNOTS[i - 1], [x1, s1] = KNOTS[i];
    if (x <= x1) return s0 + ((x - x0) / (x1 - x0)) * (s1 - s0);
  }
  return FINALE_S;
}
/** …and back: the film time where the site's map reaches finale second s. */
export function siteT(s: number) {
  for (let i = 1; i < KNOTS.length; i++) {
    const [x0, s0] = KNOTS[i - 1], [x1, s1] = KNOTS[i];
    if (s <= s1) return SITE_T0 + (x0 + ((Math.max(s, s0) - s0) / (s1 - s0)) * (x1 - x0)) * (FINALE_T1 - SITE_T0);
  }
  return FINALE_T1;
}
/** The site's playhead (finale seconds), advanced by Home's driver. */
export const play = { s: 0 };
/** The finale second for film time t: frame-stepped (?rec) is linear in t; the site shows its playhead. */
export function finaleS(t: number, rec: boolean) {
  return rec ? sAt(t) : play.s;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const lin = (a: number, b: number, s: number) => clamp01((s - a) / (b - a));
const smooth = (x: number) => x * x * (3 - 2 * x);
const io = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const out = (x: number) => 1 - Math.pow(1 - x, 3);
/** Ease-out with a small overshoot (~2%) for the ring locks: the ring arrives, passes its seat a hair, and settles. */
const lock = (x: number) => { const u = clamp01(x) - 1; return 1 + 1.6 * u * u * u + 0.6 * u * u; };

/** Ring order: 0 = outer, 1 = middle, 2 = inner (as in the master SVG). Rise windows: innermost first. */
export const RING_RISE: [number, number][] = [
  [4.0, 5.6], // outer · 1.6 s
  [2.6, 4.4], // middle · 1.8 s
  [1.0, 3.0], // inner · 2.0 s
];

export type FinaleState = {
  s: number;
  light: number; // 0..1 lights up
  /** per ring: 0 = below and behind, tilted · 1 = locked in place; `click` 0..1 a brief rim pulse at the lock */
  rings: { p: number; click: number }[];
  openBugs: number;
  /** chamfer: blade progress 0..1 (draws along the cut line), then the corner piece falls (0..1) */
  chamferBlade: number;
  chamferFall: number;
  /** debug-path cut: blade progress 0..1 (right → left), the blocks fall (0..1) */
  cutBlade: number;
  cutFall: number;
  /** the red line in the gap: 0 = hidden … 1 = shown; copper 0..1 (red → copper) */
  redLine: number;
  copper: number;
  /** camera: orbit yaw/pitch (deg), 0..1 how far it has settled face-on, and the framing size (0 = formation, 1 = final) */
  yaw: number;
  pitch: number;
  faceOn: number;
  frame: number;
  /** 3D → 2D hand-off (0 = 3D, 1 = the master SVG) */
  handoff: number;
  /** the D slides left (0..1) while the wordmark reveals behind a mask (0..1) */
  slide: number;
  wordmark: number;
  /** tagline reveal 0..1 (word by word) */
  tagline: number;
};

export function finaleAt(s: number): FinaleState {
  const rings = RING_RISE.map(([a, b]) => {
    const x = lin(a, b, s);
    return { p: lock(x), click: x >= 1 ? Math.max(0, 1 - (s - b) / 0.35) : 0 };
  });
  const locked = RING_RISE.filter(([, b]) => s >= b).length;
  const face = io(lin(12.6, 13.6, s));
  return {
    s,
    light: smooth(lin(0.0, 1.4, s)),
    rings,
    openBugs: 3 - locked,
    chamferBlade: io(lin(7.0, 7.6, s)),
    chamferFall: lin(7.6, 8.8, s),
    cutBlade: io(lin(9.8, 10.6, s)),
    cutFall: lin(10.6, 11.8, s),
    redLine: smooth(lin(10.1, 10.7, s)),
    copper: smooth(lin(18.0, 19.0, s)),
    // slow orbit: from a raking three-quarter view toward face-on, then settled
    yaw: (-22 + 14 * io(lin(1.0, 12.6, s))) * (1 - face),
    pitch: (10 - 4 * io(lin(1.0, 12.6, s))) * (1 - face),
    faceOn: face,
    frame: face,
    handoff: smooth(lin(13.6, 14.2, s)),
    slide: io(lin(14.4, 17.0, s)),
    wordmark: io(lin(14.7, 17.0, s)),
    tagline: out(lin(17.2, 18.6, s)),
  };
}

/** The lockup as the master file draws it (viewBox 0 0 669 120; the symbol is 0..120, the wordmark starts at 180). */
export const LOCKUP_W = 669, SYMBOL_W = 120;

/**
 * Where the logo sits in a frame of w × h px (both the 3D camera and the 2D overlay use this, so the hand-off lines
 * up exactly). `big`: symbol height while the rings form; `size`: symbol height at hand-off and in the final lockup
 * (the whole lockup fits 56% of the width, 74% in portrait); centre of the symbol at hand-off (alone, centred), and the lockup's
 * left edge after the slide.
 */
export function finaleLayout(w: number, h: number, cyFrac = 0.42) {
  const size = Math.min(h * 0.16, (w * (w < h ? 0.74 : 0.56) * SYMBOL_W) / LOCKUP_W); // portrait frames: a wider lockup
  const big = Math.min(h * 0.56, w * 0.6);
  const cy = h * cyFrac; // the site leaves room below for its tagline; the trailer centres (0.5)
  const lockupLeft = (w - (size * LOCKUP_W) / SYMBOL_W) / 2;
  return { size, big, cx: w / 2, cy, lockupLeft, slideDx: lockupLeft + size / 2 - w / 2 };
}
