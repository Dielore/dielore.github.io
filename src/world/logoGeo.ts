// The Dielore symbol as exact 2D regions, computed from the master SVG itself (its path data, stroke width and mask
// rectangle are read from the file, never retyped). Units are SVG user units (symbol = 120 × 120, y down).
//
// The symbol is three closed paths stroked 10 wide with round joins, minus the mask rectangle (the debug-path cut).
// Each path is convex, so its stroke band is exact as: outward offset by 5 with round joins (Minkowski sum with a
// disc), minus the inward offset by 5 (intersection of the edges' half-planes). Arcs are sampled to < 0.01 units.
//
// For the finale's construction beats it also returns the pieces that are cut away, as exact differences:
// - chamfer: the outer ring with a square top-left corner (the master path with "L17 5 L5 17" replaced by its corner)
//   minus the master outer ring;
// - gap: each full ring minus the mask rectangle.
// So the rings that remain after both cuts are exactly the master symbol.
export type Pt = [number, number];
export type Region = { outer: Pt[]; holes: Pt[][] };

const TOL = 0.01; // max chord error, user units

function attr(tag: string, name: string) {
  const m = new RegExp(`${name}="([^"]*)"`).exec(tag);
  if (!m) throw new Error(`master SVG: missing ${name}`);
  return m[1];
}
/** Reads the master symbol SVG: its three path definitions, stroke half-width and mask (cut) rectangle. */
export function parseMaster(svg: string) {
  const paths = [...svg.matchAll(/<path\b[^>]*>/g)].map((m) => attr(m[0], "d"));
  const g = /<g\b[^>]*>/.exec(svg.slice(svg.indexOf("<g ")))![0];
  const r = [...svg.matchAll(/<rect\b[^>]*>/g)].map((m) => m[0]).filter((t) => attr(t, "fill") === "black")[0];
  return {
    paths, // outer → inner
    half: Number(attr(g, "stroke-width")) / 2,
    cut: { x: Number(attr(r, "x")), y: Number(attr(r, "y")), w: Number(attr(r, "width")), h: Number(attr(r, "height")) },
  };
}

// ---------- path sampling (M, L, A, Z: all the master uses) ----------
function arcPoints(x1: number, y1: number, rx: number, ry: number, large: boolean, sweep: boolean, x2: number, y2: number): Pt[] {
  // SVG endpoint → centre parameterisation (rx = ry, no rotation in the master)
  const r = rx;
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
  const d2 = dx * dx + dy * dy;
  const rr = Math.max(r, Math.sqrt(d2));
  const k = (large !== sweep ? 1 : -1) * Math.sqrt(Math.max(0, (rr * rr - d2) / d2));
  const cx = (x1 + x2) / 2 + k * dy, cy = (y1 + y2) / 2 - k * dx;
  let a1 = Math.atan2(y1 - cy, x1 - cx), a2 = Math.atan2(y2 - cy, x2 - cx);
  let da = a2 - a1;
  if (sweep && da < 0) da += 2 * Math.PI;
  if (!sweep && da > 0) da -= 2 * Math.PI;
  const step = 2 * Math.acos(1 - TOL / rr);
  const n = Math.max(1, Math.ceil(Math.abs(da) / step));
  const out: Pt[] = [];
  for (let i = 1; i <= n; i++) out.push([cx + rr * Math.cos(a1 + (da * i) / n), cy + rr * Math.sin(a1 + (da * i) / n)]);
  return out;
}
export function samplePath(d: string): Pt[] {
  const tok = d.match(/[MLAZ]|-?\d*\.?\d+(?:e-?\d+)?/gi)!;
  const pts: Pt[] = [];
  let i = 0, cmd = "";
  const num = () => Number(tok[i++]);
  while (i < tok.length) {
    if (/[MLAZ]/i.test(tok[i])) cmd = tok[i++].toUpperCase();
    if (cmd === "M" || cmd === "L") pts.push([num(), num()]);
    else if (cmd === "A") {
      const [rx, ry, , la, sw, x, y] = [num(), num(), num(), num(), num(), num(), num()];
      const [px, py] = pts[pts.length - 1];
      pts.push(...arcPoints(px, py, rx, ry, la === 1, sw === 1, x, y));
    } else if (cmd === "Z") break;
  }
  return dedupe(pts);
}
function dedupe(p: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const q of p) if (!out.length || Math.hypot(q[0] - out[out.length - 1][0], q[1] - out[out.length - 1][1]) > 1e-6) out.push(q);
  if (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < 1e-6) out.pop();
  return out;
}
const area = (p: Pt[]) => p.reduce((a, q, i) => { const n = p[(i + 1) % p.length]; return a + q[0] * n[1] - n[0] * q[1]; }, 0) / 2;
const ccw = (p: Pt[]) => (area(p) < 0 ? [...p].reverse() : p); // positive area in y-down = clockwise on screen; any fixed orientation works

// ---------- offsets of a convex polygon ----------
/** Outward offset by r with round joins (Minkowski sum with a disc). */
export function grow(poly: Pt[], r: number): Pt[] {
  const p = ccw(poly), n = p.length, out: Pt[] = [];
  const nrm = (a: Pt, b: Pt): Pt => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); return [dy / l, -dx / l]; }; // outward for positive area
  const step = 2 * Math.acos(1 - TOL / r);
  for (let i = 0; i < n; i++) {
    const prev = p[(i - 1 + n) % n], v = p[i], next = p[(i + 1) % n];
    const n1 = nrm(prev, v), n2 = nrm(v, next);
    let a1 = Math.atan2(n1[1], n1[0]), a2 = Math.atan2(n2[1], n2[0]);
    let da = a2 - a1;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    const k = Math.max(1, Math.ceil(Math.abs(da) / step));
    for (let j = 0; j <= k; j++) { const a = a1 + (da * j) / k; out.push([v[0] + r * Math.cos(a), v[1] + r * Math.sin(a)]); }
  }
  return dedupe(out);
}
/** Inward offset by r: the intersection of every edge's half-plane, shifted inward. */
export function shrink(poly: Pt[], r: number): Pt[] {
  const p = ccw(poly);
  let cur = p.slice();
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    const nx = -dy / l, ny = dx / l; // inward
    const c = nx * a[0] + ny * a[1] + r; // keep points with n·p ≥ c
    cur = clipHalf(cur, nx, ny, c);
    if (!cur.length) break;
  }
  return dedupe(cur);
}
function clipHalf(poly: Pt[], nx: number, ny: number, c: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = nx * a[0] + ny * a[1] - c, db = nx * b[0] + ny * b[1] - c;
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}

// ---------- splitting a ring band by the cut rectangle ----------
function crossing(c: Pt[], y: number, xMin: number): { i: number; p: Pt } {
  for (let i = 0; i < c.length; i++) {
    const a = c[i], b = c[(i + 1) % c.length];
    if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) {
      const t = (y - a[1]) / (b[1] - a[1]);
      const x = a[0] + (b[0] - a[0]) * t;
      if (x > xMin) return { i, p: [x, y] };
    }
  }
  throw new Error("cut line misses the ring");
}
/** The two sub-paths of closed contour c between crossings u and v (u.p and v.p included): [forward, backward]. */
function between(c: Pt[], u: { i: number; p: Pt }, v: { i: number; p: Pt }): [Pt[], Pt[]] {
  const n = c.length, f: Pt[] = [u.p], b: Pt[] = [u.p];
  for (let k = (u.i + 1) % n; ; k = (k + 1) % n) { f.push(c[k]); if (k === v.i) break; }
  f.push(v.p);
  for (let k = u.i; ; k = (k - 1 + n) % n) { b.push(c[k]); if (k === (v.i + 1) % n) break; }
  b.push(v.p);
  return [f, b];
}
const hasLeft = (p: Pt[], x: number) => p.some((q) => q[0] < x);

export type Ring = {
  /** the full band before any cut (outer ring: with its square corner) */
  whole: Region;
  /** the full band after the chamfer cut, before the debug-path cut (outer ring only differs from `whole`) */
  chamfered: Region;
  /** the master ring: after both cuts */
  final: Region;
  /** the block removed by the debug-path cut */
  gap: Region;
};

/** Everything the finale needs, in symbol units. rings[0] is the outer ring. */
export function buildLogo(masterSvg: string) {
  const { paths, half, cut } = parseMaster(masterSvg);
  const x0 = cut.x, y0 = cut.y, y1 = cut.y + cut.h;
  let chamferCut = { k: 0, a: [0, 0] as Pt, b: [0, 0] as Pt, normal: [0, 0] as Pt };
  const rings: Ring[] = paths.map((d, idx) => {
    const P = samplePath(d);
    const O = grow(P, half), I = shrink(P, half);
    const a = crossing(O, y0, x0), b = crossing(O, y1, x0);
    const a2 = crossing(I, y0, x0), b2 = crossing(I, y1, x0);
    const [of, ob] = between(O, a, b);
    const [inf, inb] = between(I, b2, a2);
    const oLong = hasLeft(of, x0) ? of : ob, oShort = oLong === of ? ob : of;
    const iLong = hasLeft(inf, x0) ? inf : inb, iShort = iLong === inf ? inb : inf;
    const band: Region = { outer: O, holes: [I] };
    let whole = band;
    if (idx === 0) {
      // the uncut outer ring: the master path with its chamfer ("L17 5 L5 17") replaced by the square corner
      const m = /L\s*([\d.]+)\s+([\d.]+)\s*L\s*([\d.]+)\s+([\d.]+)/.exec(d)!;
      const [cx1, cy1, cx2, cy2] = m.slice(1).map(Number);
      // the cut: the chamfer's centre line (x + y = cx1 + cy1) offset outward by the half stroke is the master's
      // outer chamfer edge; across the square-cornered solid it runs from its top edge to its left edge
      const k = cx1 + cy1 - half * Math.SQRT2;
      const top = cy1 - half, left = cx2 - half;
      chamferCut = { k, a: [k - top, top], b: [left, k - left], normal: [-Math.SQRT1_2, -Math.SQRT1_2] };
      void cy2;
      const square = d.replace(m[0], `L${cx2} ${cy1}`); // the corner the two chamfer points cut off
      whole = { outer: grow(samplePath(square), half), holes: [I] };
    }
    return { whole, chamfered: band, final: { outer: [...oLong, ...iLong], holes: [] }, gap: { outer: [...oShort, ...iShort], holes: [] } };
  });
  // the chamfer piece: the square-cornered outer band minus the master outer band (both share the inner contour,
  // so it is the region between the two outer contours at the top-left corner)
  const chamfer = cornerPiece(rings[0].whole.outer, rings[0].chamfered.outer);
  return { rings, chamfer, chamferCut, cut, half };
}

/** Region of convex contour A outside convex contour B (B ⊂ A, differing only in one place): A's arc + B's arc. */
function cornerPiece(A: Pt[], B: Pt[]): Region {
  const inside = (q: Pt, poly: Pt[]) => {
    let s = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const c = (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]);
      if (Math.abs(c) < 1e-6) continue;
      if (s === 0) s = Math.sign(c);
      else if (Math.sign(c) !== s) return false;
    }
    return true;
  };
  // A's points that lie outside B form one run: that run, closed by B's matching run backwards
  const out = A.map((q) => !inside(q, B));
  const n = A.length;
  const s = out.findIndex((o, i) => o && !out[(i - 1 + n) % n]);
  const run: Pt[] = [];
  for (let k = s; out[k]; k = (k + 1) % n) run.push(A[k]);
  const first = run[0], last = run[run.length - 1];
  // close through the points where B leaves A's boundary (B's vertices lying on A's edges), nearest each run end
  const onA = (q: Pt) => A.some((a, i) => { const b = A[(i + 1) % n]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const c = ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / l; const t = ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / (l * l); return Math.abs(c) < 1e-6 && t >= -1e-9 && t <= 1 + 1e-9; });
  const cand = B.map((q, i) => [q, i] as const).filter(([q]) => onA(q));
  const near = (q: Pt) => cand.reduce((best, c) => (Math.hypot(c[0][0] - q[0], c[0][1] - q[1]) < Math.hypot(best[0][0] - q[0], best[0][1] - q[1]) ? c : best))[1];
  const i0 = near(first), i1 = near(last);
  const back: Pt[] = [];
  // walk B from the point at the run's end back to the point at its start, the short way round
  const m = B.length;
  const fwd = (i0 - i1 + m) % m, bwd = (i1 - i0 + m) % m;
  if (bwd <= fwd) for (let k = i1; ; k = (k - 1 + m) % m) { back.push(B[k]); if (k === i0) break; }
  else for (let k = i1; ; k = (k + 1) % m) { back.push(B[k]); if (k === i0) break; }
  return { outer: dedupe([...run, ...back]), holes: [] };
}
