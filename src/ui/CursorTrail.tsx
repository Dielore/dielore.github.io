// Site-wide cursor trail (Brand v1.1 exception): as a fine pointer moves, metal routing is "routed" along its path,
// on a 16 px track grid, with 45° jogs at corners, vias, and faint standard-cell row ticks either side, all in
// white at low opacity, decaying over ~1 s. It sits beneath the page (behind text and the 3D canvas).
// Off on touch, under reduced motion and on low-end devices. The canvas only animates while something is fading.
import { useEffect, useRef, useState } from "react";
import { lite } from "../lite";

const GRID = 16;
const LIFE = 1000; // ms
const MAX_ALPHA = 0.16;
type Seg = { pts: [number, number][]; born: number; vias: [number, number][]; rows: [number, number, number][] };

export function CursorTrail() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [none, setNone] = useState(false); // lite: no canvas at all (after hydration)
  useEffect(() => setNone(lite), []);
  useEffect(() => {
    const fine = matchMedia("(pointer: fine)").matches;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const weak = (navigator.hardwareConcurrency ?? 8) <= 2;
    if (lite || !fine || reduce || weak || new URLSearchParams(location.search).has("rec")) return;
    const c = ref.current!;
    const g = c.getContext("2d")!;
    const segs: Seg[] = [];
    let last: [number, number] | null = null;
    let raf = 0;
    let dpr = 1;
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      c.width = Math.round(innerWidth * dpr);
      c.height = Math.round(innerHeight * dpr);
    };
    resize();
    const snap = (v: number) => Math.round(v / GRID) * GRID + 0.5;
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const p: [number, number] = [snap(e.clientX), snap(e.clientY)];
      if (!last) {
        last = p;
        return;
      }
      if (p[0] === last[0] && p[1] === last[1]) return;
      // route: horizontal first, then vertical, with a 45° chamfer at the corner (like a metal trace)
      const [x0, y0] = last, [x1, y1] = p;
      const ch = Math.min(GRID / 2, Math.abs(x1 - x0), Math.abs(y1 - y0));
      const sx = Math.sign(x1 - x0), sy = Math.sign(y1 - y0);
      const pts: [number, number][] = ch > 0 ? [[x0, y0], [x1 - sx * ch, y0], [x1, y0 + sy * ch], [x1, y1]] : [[x0, y0], [x1, y1]];
      const vias: [number, number][] = Math.random() < 0.35 ? [[x1, y1]] : [];
      const rows: [number, number, number][] = [];
      if (Math.random() < 0.5) rows.push([Math.min(x0, x1), y0 + (Math.random() < 0.5 ? -GRID / 2 : GRID / 2), Math.max(GRID, Math.abs(x1 - x0))]);
      segs.push({ pts, born: performance.now(), vias, rows });
      if (segs.length > 400) segs.shift();
      last = p;
      if (!raf) raf = requestAnimationFrame(draw);
    };
    const leave = () => (last = null);
    const draw = (now: number) => {
      raf = 0;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, innerWidth, innerHeight);
      while (segs.length && now - segs[0].born > LIFE) segs.shift();
      g.lineWidth = 1;
      for (const s of segs) {
        const a = MAX_ALPHA * Math.pow(1 - (now - s.born) / LIFE, 1.6);
        g.strokeStyle = g.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
        g.beginPath();
        g.moveTo(s.pts[0][0], s.pts[0][1]);
        for (let i = 1; i < s.pts.length; i++) g.lineTo(s.pts[i][0], s.pts[i][1]);
        g.stroke();
        for (const [x, y] of s.vias) g.fillRect(x - 2, y - 2, 4, 4);
        g.strokeStyle = `rgba(255,255,255,${(a * 0.45).toFixed(3)})`;
        for (const [x, y, w] of s.rows) {
          g.beginPath();
          g.setLineDash([3, 3]);
          g.moveTo(x, y);
          g.lineTo(x + w, y);
          g.stroke();
          g.setLineDash([]);
        }
      }
      if (segs.length) raf = requestAnimationFrame(draw);
    };
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      window.removeEventListener("resize", resize);
      cancelAnimationFrame(raf);
    };
  }, []);
  return none ? null : <canvas ref={ref} className="trail" aria-hidden="true" />;
}
