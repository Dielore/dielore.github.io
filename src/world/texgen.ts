// Procedural texture generation (runs in a Web Worker; no DOM). Placeholders until the IHP SG13G2 GDS arrives.
// The die is described in millimetres; every pixel is classified into a region and given physical properties:
// albedo, height (→ normal map), roughness, metalness, passivation thickness (→ thin-film iridescence) and
// grating anisotropy. Pads are open metal (no passivation, so no interference colour), as on a real die.

export const DIE_MM = 6;
export const PADS_PER_SIDE = 14;

export function padPositions(): [number, number][] {
  const out: [number, number][] = [];
  const inset = DIE_MM / 2 - 0.3;
  for (let i = 0; i < PADS_PER_SIDE; i++) {
    const a = -DIE_MM / 2 + 0.8 + (i * (DIE_MM - 1.6)) / (PADS_PER_SIDE - 1);
    out.push([a, -inset], [a, inset], [-inset, a], [inset, a]);
  }
  return out;
}

function hash(x: number, y: number) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const s = (t: number) => t * t * (3 - 2 * t);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * s(fx) + (c - a) * s(fy) + (a - b - c + d) * s(fx) * s(fy);
}

type Px = { alb: number; h: number; rough: number; metal: number; thick: number; aniso: number };
type Box = [number, number, number, number]; // x0, y0, x1, y1 in mm (0..DIE_MM)
const inside = (u: number, v: number, b: Box) => u >= b[0] && u < b[2] && v >= b[1] && v < b[3];

const SRAM: Box[] = [[1.05, 1.05, 2.75, 2.45], [3.35, 3.55, 4.95, 4.95]];
const ANALOG: Box = [3.35, 1.05, 4.95, 2.85];
const MACRO: Box = [1.05, 3.4, 2.6, 4.95];

export function diePixel(u: number, v: number, pads: [number, number][]): Px {
  const e = Math.min(u, v, DIE_MM - u, DIE_MM - v);
  // scribe lane + seal ring
  if (e < 0.06) return { alb: 0.34, h: 0, rough: 0.75, metal: 0, thick: 0, aniso: 0 };
  if (e < 0.14) {
    const ring = (e > 0.075 && e < 0.09) || (e > 0.11 && e < 0.125);
    return ring ? { alb: 0.62, h: 0.5, rough: 0.28, metal: 1, thick: 0.18, aniso: 0 } : { alb: 0.2, h: 0.2, rough: 0.3, metal: 0, thick: 0.45, aniso: 0 };
  }
  // pad ring
  if (e < 0.62) {
    for (const [px, pz] of pads) {
      const cx = px + DIE_MM / 2, cy = pz + DIE_MM / 2;
      const dx = Math.abs(u - cx), dy = Math.abs(v - cy);
      if (dx < 0.13 && dy < 0.13) {
        const open = dx < 0.105 && dy < 0.105; // passivation opening: bare aluminium
        return open
          ? { alb: 0.78, h: 0.05 + 0.03 * vnoise(u * 400, v * 400), rough: 0.36, metal: 1, thick: 0, aniso: 0 }
          : { alb: 0.55, h: 0.35, rough: 0.25, metal: 1, thick: 0.3, aniso: 0 };
      }
    }
    // IO cells: fine vertical structure perpendicular to the edge
    const along = e === u || e === DIE_MM - u ? v : u;
    const stripe = Math.floor(along * 220) % 3 === 0;
    return { alb: 0.18, h: stripe ? 0.3 : 0.1, rough: 0.24, metal: 0, thick: 0.62, aniso: 0.5 };
  }
  // core power ring (TopMetal2)
  if (e < 0.8) {
    const strap = (e > 0.64 && e < 0.7) || (e > 0.73 && e < 0.79);
    return strap ? { alb: 0.66, h: 0.85, rough: 0.16, metal: 1, thick: 0.22, aniso: 0 } : { alb: 0.19, h: 0.2, rough: 0.25, metal: 0, thick: 0.5, aniso: 0 };
  }
  // top-metal power grid over the core
  const gx = (u - 0.8) % 0.42, gy = (v - 0.8) % 0.42;
  if (gx < 0.028 || gy < 0.018) return { alb: 0.58, h: 0.75, rough: 0.18, metal: 1, thick: 0.24, aniso: 0 };
  // SRAM arrays: periodic gratings (bitlines) → anisotropic, diffractive-looking glints
  for (const b of SRAM) {
    if (inside(u, v, b)) {
      const edge = Math.min(u - b[0], v - b[1], b[2] - u, b[3] - v) < 0.02;
      if (edge) return { alb: 0.5, h: 0.6, rough: 0.2, metal: 1, thick: 0.3, aniso: 0 };
      const line = Math.floor(u * 341 * 1.0) % 3 === 0;
      return { alb: 0.15, h: line ? 0.4 : 0.05, rough: 0.14, metal: 0, thick: 0.36, aniso: 0.9 };
    }
  }
  if (inside(u, v, ANALOG)) {
    const cx = Math.floor((u - ANALOG[0]) / 0.2), cy = Math.floor((v - ANALOG[1]) / 0.18);
    const fx = ((u - ANALOG[0]) / 0.2) % 1, fy = ((v - ANALOG[1]) / 0.18) % 1;
    const cap = fx > 0.08 && fx < 0.92 && fy > 0.1 && fy < 0.9;
    const t = 0.66 + 0.08 * hash(cx, cy);
    return cap ? { alb: 0.21, h: 0.25, rough: 0.2, metal: 0, thick: t, aniso: 0 } : { alb: 0.17, h: 0.05, rough: 0.3, metal: 0, thick: 0.5, aniso: 0 };
  }
  if (inside(u, v, MACRO)) {
    const ring = Math.min(u - MACRO[0], v - MACRO[1], MACRO[2] - u, MACRO[3] - v) < 0.025;
    if (ring) return { alb: 0.5, h: 0.6, rough: 0.2, metal: 1, thick: 0.3, aniso: 0 };
    const n = vnoise(u * 60, v * 60);
    return { alb: 0.17 + 0.04 * n, h: 0.15 + 0.2 * n, rough: 0.22, metal: 0, thick: 0.44 + 0.05 * n, aniso: 0 };
  }
  // standard-cell sea: rows of cells with varying width and density
  const row = Math.floor(v * 341 / 4);
  const rowPos = (v * 341 / 4) % 1;
  const cellW = 0.018 + 0.03 * hash(row, 7);
  const cell = Math.floor((u + hash(row, 3)) / cellW);
  const dens = vnoise(u * 3, v * 3); // low-frequency density → mottled colour across the die
  const rail = rowPos < 0.16;
  return {
    alb: 0.16 + 0.04 * hash(cell, row) + 0.015 * dens,
    h: rail ? 0.35 : 0.12 + 0.12 * hash(cell, row + 1),
    rough: 0.2 + 0.08 * hash(cell + 5, row),
    metal: rail ? 1 : 0,
    thick: 0.47 + 0.035 * dens + 0.015 * hash(cell, row + 9),
    aniso: 0.25,
  };
}

export type Maps = {
  size: number;
  albedo: Uint8Array; // RGBA
  normal: Uint8Array; // RGBA
  orm: Uint8Array; // RGBA: G roughness, B metalness
  thick: Uint8Array; // RGBA: G passivation thickness (iridescence)
  aniso: Uint8Array; // RGBA: RG direction, B strength
};

export function dieMaps(size: number): Maps {
  const n = size * size;
  const pads = padPositions();
  const h = new Float32Array(n);
  const albedo = new Uint8Array(n * 4), orm = new Uint8Array(n * 4), thick = new Uint8Array(n * 4), aniso = new Uint8Array(n * 4);
  const k = DIE_MM / size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const p = diePixel((x + 0.5) * k, (y + 0.5) * k, pads);
      const i = y * size + x;
      h[i] = p.h;
      const a = Math.round(Math.min(1, p.alb) * 255);
      albedo[i * 4] = a;
      albedo[i * 4 + 1] = a;
      albedo[i * 4 + 2] = Math.min(255, a + 3);
      albedo[i * 4 + 3] = 255;
      orm[i * 4] = 255;
      orm[i * 4 + 1] = Math.round(p.rough * 255);
      orm[i * 4 + 2] = Math.round(p.metal * 255);
      orm[i * 4 + 3] = 255;
      thick[i * 4 + 1] = Math.round(p.thick * 255);
      thick[i * 4 + 3] = 255;
      aniso[i * 4] = 255; // direction (1, 0.5) → along +u
      aniso[i * 4 + 1] = 128;
      aniso[i * 4 + 2] = Math.round(p.aniso * 255);
      aniso[i * 4 + 3] = 255;
    }
  }
  return { size, albedo, normal: heightToNormal(h, size, 1.3), orm, thick, aniso };
}

export function heightToNormal(h: Float32Array, size: number, strength: number): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) => h[Math.min(size - 1, Math.max(0, y)) * size + Math.min(size - 1, Math.max(0, x))];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      out[i] = Math.round((-dx / l * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round((-dy / l * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round((1 / l * 0.5 + 0.5) * 255);
      out[i + 3] = 255;
    }
  }
  return out;
}

/** Fine alumina grain for the ceramic body (tileable). */
export function ceramicNormal(size: number): Uint8Array {
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = 0.6 * vnoise(x * 0.5, y * 0.5) + 0.4 * hash(x, y);
  return heightToNormal(h, size, 0.35);
}

/** Soft contact shadow (alpha) under the package: rounded square, box-blurred. */
export function contactShadow(size: number): Uint8Array {
  const a = new Float32Array(size * size);
  const m = size * 0.22, r = size * 0.04;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = Math.max(0, Math.abs(x - size / 2) - (size / 2 - m - r));
      const dy = Math.max(0, Math.abs(y - size / 2) - (size / 2 - m - r));
      a[y * size + x] = Math.hypot(dx, dy) < r ? 1 : 0;
    }
  const blur = (src: Float32Array, rad: number) => {
    const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { let s = 0; for (let k = -rad; k <= rad; k++) s += src[y * size + Math.min(size - 1, Math.max(0, x + k))]; tmp[y * size + x] = s / (2 * rad + 1); }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { let s = 0; for (let k = -rad; k <= rad; k++) s += tmp[Math.min(size - 1, Math.max(0, y + k)) * size + x]; out[y * size + x] = s / (2 * rad + 1); }
    return out;
  };
  let b = blur(a, Math.round(size * 0.05));
  b = blur(b, Math.round(size * 0.05));
  b = blur(b, Math.round(size * 0.03));
  const out = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) { out[i * 4 + 3] = Math.round(b[i] * 255); }
  return out;
}

/** Layout layers revealed by the probe, as masks: R = Activ, G = GatPoly, B = Metal1, A = Metal2.
 *  The die shader composes them in the approved layer palette (layer-1…4) on Ink, and can hide the metals
 *  ("look inside": press and hold). */
export const LAYER_RGB: [number, number, number][] = [[0xc7, 0xbf, 0x8f], [0x74, 0xa6, 0xbf], [0x73, 0x86, 0xae], [0xb0, 0xa6, 0xd3]];
export function layoutLayers(size: number): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const fill = (x: number, y: number, w: number, hgt: number, ch: number) => {
    for (let yy = Math.max(0, y); yy < Math.min(size, y + hgt); yy++)
      for (let xx = Math.max(0, x); xx < Math.min(size, x + w); xx++) out[(yy * size + xx) * 4 + ch] = 255;
  };
  let seed = 13;
  const r = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const ROW = 28;
  for (let y = 0; y < size; y += ROW) {
    let x = 0;
    while (x < size) {
      const w = 10 + Math.floor(r() * 7) * 6;
      fill(x + 2, y + 5, w - 4, 6, 0);
      fill(x + 2, y + 16, w - 4, 6, 0);
      for (let gx = x + 5; gx < x + w - 3; gx += 6) fill(gx, y + 3, 2, 21, 1);
      x += w + 2;
    }
    fill(0, y, size, 2, 2);
    for (let k = 0; k < size / 40; k++) fill(Math.floor(r() * size), y + 12, 8 + Math.floor(r() * 30), 2, 2);
  }
  for (let x = 7; x < size; x += 14) {
    if (r() < 0.45) continue;
    const y = Math.floor(r() * size);
    const len = 80 + Math.floor(r() * 500);
    fill(x, y, 2, len, 3);
    if (r() > 0.5) fill(x - 10, y + len, 22, 2, 3);
  }
  return out;
}
