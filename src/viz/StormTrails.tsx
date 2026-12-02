// Chapter 2 interim visual: 842 short trails, one per failing test (illustrative, synthetic).
// Canvas 2D, crisp 1px lines, no glow. Each trail flips to fail red when its test fails during the night (02:14 → 07:58).
import { useEffect, useRef, useState } from "react";
import { reducedMotion } from "../scroll";

const N = 842;
const LOOP = 14000; // ms: 12 s night + 2 s hold
const NIGHT = 12000;
const START_MIN = 2 * 60 + 14;
const END_MIN = 7 * 60 + 58;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const r = rng(842);
const trails = Array.from({ length: N }, () => ({ x: r(), y: r(), fail: Math.pow(r(), 0.8), ph: r() * 6.283 }));

const css = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const clock = (tau: number) => {
  const m = Math.round(START_MIN + (END_MIN - START_MIN) * tau);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

export function StormTrails() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [tau, setTau] = useState(1);

  useEffect(() => {
    const c = canvas.current!;
    const ctx = c.getContext("2d")!;
    const fail = css("--fail");
    const idle = css("--line-200");
    let raf = 0;
    let visible = false;
    let t0 = performance.now();
    let lastLabel = -1;

    const draw = (time: number, tauNow: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = c.clientWidth;
      const h = c.clientHeight;
      if (c.width !== Math.round(w * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.lineWidth = 1;
      ctx.lineCap = "square";
      const s = time / 1000;
      for (const pass of [0, 1]) {
        ctx.beginPath();
        for (const tr of trails) {
          const failed = tr.fail <= tauNow;
          if ((pass === 1) !== failed) continue;
          let x = tr.x;
          let y = tr.y;
          ctx.moveTo(x * w, y * h);
          for (let k = 0; k < 5; k++) {
            const a = Math.sin(x * 6.1 + s * 0.35 + tr.ph) + Math.cos(y * 5.3 - s * 0.27) * 1.3;
            x += Math.cos(a) * 0.008;
            y += Math.sin(a) * 0.008 * (w / h);
            ctx.lineTo(x * w, y * h);
          }
        }
        ctx.strokeStyle = pass ? fail : idle;
        ctx.stroke();
      }
    };

    const loop = (now: number) => {
      const e = (now - t0) % LOOP;
      const tauNow = Math.min(1, e / NIGHT);
      draw(now, tauNow);
      const q = Math.round(tauNow * 200);
      if (q !== lastLabel) {
        lastLabel = q;
        setTau(tauNow);
      }
      if (visible) raf = requestAnimationFrame(loop);
    };

    if (reducedMotion()) {
      draw(0, 1);
      setTau(1);
      const ro = new ResizeObserver(() => draw(0, 1));
      ro.observe(c);
      return () => ro.disconnect();
    }
    const io = new IntersectionObserver(([e]) => {
      const was = visible;
      visible = e.isIntersecting && !document.hidden;
      if (visible && !was) {
        t0 = performance.now();
        raf = requestAnimationFrame(loop);
      }
      if (!visible) cancelAnimationFrame(raf);
    });
    io.observe(c);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);

  const failing = trails.filter((t) => t.fail <= tau).length;
  return (
    <figure className="viz viz--storm">
      <div className="viz__bar dl-label">
        <span>REGRESSION_NIGHTLY · {clock(tau)}</span>
        <span className="viz__fail">✕ {String(failing).padStart(3, "0")} FAILING</span>
      </div>
      <canvas ref={canvas} className="viz__canvas" role="img" aria-label="Illustration: 842 failing tests appear as short red trails during one nightly regression, 02:14 to 07:58." />
      <figcaption className="viz__bar dl-label">
        <span>1 TRAIL = 1 FAILING TEST</span>
        <span>ILLUSTRATIVE SIMULATION · SYNTHETIC EXAMPLE</span>
      </figcaption>
    </figure>
  );
}
