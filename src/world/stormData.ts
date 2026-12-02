// The 842 failing tests of the synthetic nightly regression (illustrative). Shared by the 3D storm (World chunk)
// and the HUD/DOM (main bundle), so the on-screen counters always match the particles exactly.
// One trail = one failing test. Cluster sizes: 412 / 273 / 157.

export const N_TRAILS = 842;
export const CLUSTER_SIZES = [412, 273, 157] as const;
export const CLUSTERS = [
  { sig: "ASSERT fifo_overflow", tests: 412, module: "u_fifo" },
  { sig: "scoreboard mismatch · axi_rdata", tests: 273, module: "u_axi_bridge" },
  { sig: "X-prop on axi_rready", tests: 157, module: "u_axi_bridge" },
] as const;
/** Cluster centres in die millimetres (x, z), over the floorplan block each signature implicates. */
export const CLUSTER_POS: [number, number][] = [
  [-1.1, -1.25], // SRAM A — the FIFO storage
  [1.15, -1.05], // analog / bridge region
  [-1.15, 1.2], // macro
];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

export type Trail = { x: number; z: number; tf: number; cluster: number; ph: number };

export const TRAILS: Trail[] = (() => {
  const r = rng(842);
  const out: Trail[] = [];
  for (let i = 0; i < N_TRAILS; i++) {
    const cluster = i < 412 ? 0 : i < 685 ? 1 : 2;
    out.push({ x: r() * 5.4 - 2.7, z: r() * 5.4 - 2.7, tf: Math.pow(r(), 0.85), cluster, ph: r() });
  }
  return out;
})();

const sortedTf = TRAILS.map((t) => t.tf).sort((a, b) => a - b);

/** Night progress (0 → 1 = 02:14 → 07:58) as a function of story t. */
export const NIGHT_T0 = 0.12;
export const NIGHT_T1 = 0.22;
export const night = (t: number) => Math.min(1, Math.max(0, (t - NIGHT_T0) / (NIGHT_T1 - NIGHT_T0)));

export function failingAt(f: number) {
  let lo = 0, hi = sortedTf.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (sortedTf[m] <= f) lo = m + 1;
    else hi = m;
  }
  return lo;
}

export function clockAt(f: number) {
  const a = 2 * 60 + 14, b = 7 * 60 + 58;
  const m = Math.round(a + (b - a) * f);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}
