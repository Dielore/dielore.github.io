// Quality tiers. Start from detect-gpu (benchmarks self-hosted under /benchmarks); laptops and unknown GPUs start at
// q2 (the light default), phones at most q3, only a clearly strong GPU gets q1. Override with ?q=0..4 (pinned: no
// adaptation); ?rec forces q0. Adapt down only.
import { world } from "./store";

export type Tier = {
  q: number;
  dpr: number;
  /** MSAA samples on the scene target (0 = none) */
  aa: number;
  /** depth-of-field gather taps (0 = off) */
  dof: number;
  /** storm particles per failing test (842 tests) */
  perTrail: number;
  /** water-drop fluid sim / dye resolution (0 = static lens mask) */
  sim: number;
  dye: number;
  iridescence: number;
  /** anisotropic gratings on the die (one more shader path) */
  aniso: boolean;
  grain: boolean;
  /** die texture size */
  tex: number;
};
export const TIERS: Tier[] = [
  { q: 0, dpr: 2.0, aa: 4, dof: 16, perTrail: 311, sim: 256, dye: 1024, iridescence: 1, aniso: true, grain: true, tex: 2048 },
  { q: 1, dpr: 1.5, aa: 4, dof: 16, perTrail: 175, sim: 128, dye: 512, iridescence: 1, aniso: true, grain: true, tex: 2048 },
  { q: 2, dpr: 1.0, aa: 2, dof: 8, perTrail: 31, sim: 64, dye: 256, iridescence: 0.8, aniso: false, grain: true, tex: 2048 },
  { q: 3, dpr: 1.0, aa: 0, dof: 0, perTrail: 19, sim: 64, dye: 256, iridescence: 0.6, aniso: false, grain: true, tex: 1024 },
  { q: 4, dpr: 1.0, aa: 0, dof: 0, perTrail: 1, sim: 0, dye: 0, iridescence: 0, aniso: false, grain: false, tex: 1024 },
];

/** Phones start at q3 but keep a sharper DPR: their canvas is small, and DPR 1 on a 3× screen looks soft. */
const PHONE_Q3: Tier = { ...TIERS[3], dpr: 1.5 };

export async function pickTier(glContext: WebGL2RenderingContext): Promise<Tier> {
  const dbg = glContext.getExtension("WEBGL_debug_renderer_info");
  world.gpu = dbg ? String(glContext.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : "";
  if (world.qOverride !== null && TIERS[world.qOverride]) return TIERS[world.qOverride];
  if (world.rec) return TIERS[0];
  if (world.bench) return TIERS[1]; // ?bench starts at the top and steps down through q4
  try {
    const { getGPUTier } = await import("detect-gpu");
    const g = await getGPUTier({ benchmarksURL: "/benchmarks", glContext });
    // q1 only when the benchmark says this GPU has a lot of headroom; most laptops (integrated graphics) land on q2
    let q = g.tier >= 3 && (g.fps ?? 0) >= 120 ? 1 : g.tier >= 2 ? 2 : g.tier === 1 ? 3 : 2;
    if (g.type === "BLOCKLISTED" || g.type === "WEBGL_UNSUPPORTED") q = 4;
    world.gpu += ` · detect-gpu tier ${g.tier}${g.fps ? ` (~${g.fps} fps)` : ""}`;
    if (g.isMobile) return q === 4 ? TIERS[4] : PHONE_Q3;
    return TIERS[q];
  } catch {
    return TIERS[2];
  }
}
