// Page film: the Home film's language for every other page, in DOM/SVG/CSS (no WebGL).
// - useReveals(): elements with [data-reveal] deposit in with scroll (a bottom-up wipe driven by --r, 0 → 1);
//   text never moves, it only enters.
// - useScene(ref, cb): a pinned section's progress p (0 → 1 while its sticky frame is held) goes to --p and to cb.
// - <PageDepth motif>: a fixed backdrop of faint line layers that drift and move at their own parallax rates.
// One scroll listener per hook; every frame reads all geometry first, then writes, so scrolling never forces extra
// layouts. Reduced motion (or no JS): nothing is driven and everything shows, static (the CSS defaults are "done").
import { useEffect, useState, type ReactNode, type RefObject } from "react";
import { lite } from "./lite";
import { onScroll, reducedMotion, viewportHeight, scrollTop } from "./scroll";

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const frameTop = () => {
  const f = document.getElementById("scroller");
  return f && getComputedStyle(f).position === "fixed" ? f.getBoundingClientRect().top : 0;
};

/** Marks the document as running the page film (CSS hides not-yet-revealed blocks only under this class). */
export function usePageFilm() {
  useEffect(() => {
    if (reducedMotion()) return;
    const root = document.documentElement;
    // lite: no page film; "lite-on" only says the page is hydrated (Contact then asks one question at a time)
    const cls = lite ? "lite-on" : "pf-on";
    root.classList.add(cls);
    return () => root.classList.remove(cls);
  }, []);
}

// One scheduler for every page-film hook: on scroll or resize, at most once per frame, all reads run first, then all
// writes. Hooks that each read and write in their own scroll callback would force a layout for each other.
type Task = { read: () => void; write: () => void };
const tasks = new Set<Task>();
let queued = 0, offScroll: (() => void) | null = null;
const flush = () => {
  queued = 0;
  tasks.forEach((t) => t.read());
  tasks.forEach((t) => t.write());
};
const schedule = () => {
  if (!queued) queued = requestAnimationFrame(flush);
};
function addTask(t: Task) {
  tasks.add(t);
  if (!offScroll) {
    offScroll = onScroll(schedule);
    window.addEventListener("resize", schedule);
  }
  schedule();
  return () => {
    tasks.delete(t);
    if (!tasks.size && offScroll) {
      offScroll();
      offScroll = null;
      window.removeEventListener("resize", schedule);
    }
  };
}

/** Deposition reveals for every [data-reveal] (and lines that draw in: [data-draw]) inside main: --r goes 0 → 1 as
 *  the element rises through the frame. */
export function useReveals(key?: unknown) {
  useEffect(() => {
    if (lite || reducedMotion()) return;
    const els = Array.from(document.querySelectorAll<HTMLElement>("main :is([data-reveal], [data-draw])"));
    const last = new Map<HTMLElement, number>();
    let rs: number[] = [], top = 0, vh = 1;
    return addTask({
      read: () => {
        top = frameTop();
        vh = viewportHeight();
        rs = els.map((el) => el.getBoundingClientRect().top - top);
      },
      write: () =>
        els.forEach((el, i) => {
          // starts as the element's top crosses 94% of the frame, done by 62%
          const r = Math.round(clamp01((vh * 0.94 - rs[i]) / (vh * 0.32)) * 1000) / 1000;
          if (last.get(el) !== r) {
            last.set(el, r);
            el.style.setProperty("--r", String(r));
          }
        }),
    });
  }, [key]);
}

/** Progress through a pinned section (tall track with a sticky frame inside): 0 when the frame pins, 1 when it leaves. */
export function useScene(ref: RefObject<HTMLElement | null>, cb?: (p: number) => void) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (lite || reducedMotion()) {
      el.style.setProperty("--p", "1");
      cb?.(1);
      return;
    }
    let lastP = -1, p = 0;
    return addTask({
      read: () => {
        const r = el.getBoundingClientRect(), top = frameTop(), vh = viewportHeight();
        p = clamp01((top - r.top) / Math.max(1, r.height - vh));
      },
      write: () => {
        if (Math.abs(p - lastP) < 0.0005) return;
        lastP = p;
        el.style.setProperty("--p", p.toFixed(4));
        cb?.(p);
      },
    });
    // cb is expected to be stable (it reads refs)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref]);
}

// ---------- the depth backdrop ----------
type Motif = "netlist" | "wafer" | "strata" | "frame" | "assert" | "seal";

/** Faint line layers (white, 2–5% opacity), drifting slowly, each moving with scroll at its own rate (parallax). */
export function PageDepth({ motif }: { motif: Motif }) {
  // mounted just after the page's first paint: the page swap only renders the page itself
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (lite) return; // (no backdrop on phones)
    const t = window.setTimeout(() => setOn(true), 120);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (reducedMotion() || !on) return;
    const layers = Array.from(document.querySelectorAll<HTMLElement>(".pdepth__l"));
    const rates = layers.map((l) => Number(l.dataset.k));
    return onScroll(() => {
      const y = scrollTop();
      layers.forEach((l, i) => (l.style.transform = `translate3d(0, ${(-y * rates[i]).toFixed(1)}px, 0)`));
    });
  }, [motif, on]);
  if (!on) return null;
  return (
    <div className={`pdepth pdepth--${motif}`} aria-hidden="true">
      {LAYERS[motif].map((l, i) => (
        <div key={i} className="pdepth__l" data-k={l.k}>
          <div className="pdepth__drift" style={{ animationDuration: `${l.drift}s` }}>
            {l.svg}
          </div>
        </div>
      ))}
    </div>
  );
}

// deterministic pseudo-random, so the backdrop is the same on every load (and in screenshots)
const rnd = (s: number) => {
  const x = Math.sin(s * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const W = 1600, H = 2400;
function netlist(seed: number, n: number, opacity: number): ReactNode {
  // routed nets: horizontal runs with one 45° jog, vias at the ends (the cursor trail's vocabulary)
  const d: string[] = [], vias: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const x = Math.round(rnd(seed + i) * W), y = Math.round(rnd(seed + i * 3.1) * H);
    const len = 80 + rnd(seed + i * 7.7) * 360, jog = (rnd(seed + i * 5.3) > 0.5 ? 1 : -1) * 24;
    d.push(`M${x} ${y}h${len.toFixed(0)}l24 ${jog}h${(len * 0.6).toFixed(0)}`);
    vias.push([x, y], [x + len + 24 + len * 0.6, y + jog]);
  }
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMin slice" style={{ opacity }}>
      <path d={d.join("")} fill="none" stroke="#fff" strokeWidth="1" />
      {vias.map(([x, y], i) => <rect key={i} x={x - 2} y={y - 2} width="4" height="4" fill="#fff" />)}
    </svg>
  );
}
function arcs(seed: number, opacity: number): ReactNode {
  // a wafer edge: concentric arcs with tick marks and a notch
  const r0 = 900 + rnd(seed) * 200;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMin slice" style={{ opacity }}>
      {[0, 60, 120].map((dr) => <circle key={dr} cx={W * 1.05} cy={H * 0.45} r={r0 + dr} fill="none" stroke="#fff" strokeWidth="1" strokeDasharray={dr ? "2 10" : undefined} />)}
      {Array.from({ length: 60 }, (_, i) => {
        const a = Math.PI * (0.62 + (i / 60) * 0.76), x = W * 1.05 + Math.cos(a) * r0, y = H * 0.45 + Math.sin(a) * r0;
        return <path key={i} d={`M${x} ${y}l${Math.cos(a) * (i % 5 ? 8 : 18)} ${Math.sin(a) * (i % 5 ? 8 : 18)}`} stroke="#fff" />;
      })}
    </svg>
  );
}
function strata(seed: number, opacity: number): ReactNode {
  // deposited layers: long horizontal bands of varying thickness, like a cross-section
  let y = 40;
  const bands: ReactNode[] = [];
  for (let i = 0; y < H; i++) {
    const h = 6 + rnd(seed + i) * 40;
    bands.push(<path key={i} d={`M0 ${y.toFixed(0)}H${W}`} stroke="#fff" strokeWidth="1" strokeDasharray={i % 3 === 0 ? "1 7" : undefined} />);
    y += h + 30 + rnd(seed + i * 2.3) * 80;
  }
  return <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMin slice" style={{ opacity }}>{bands}</svg>;
}
function marks(seed: number, opacity: number, kind: "frame" | "assert" | "seal"): ReactNode {
  // crop marks and registration crosses (frame), mono assertion ticks (assert), seal-ring segments (seal)
  const items: ReactNode[] = [];
  for (let i = 0; i < 46; i++) {
    const x = rnd(seed + i) * W, y = rnd(seed + i * 4.7) * H, s = 10 + rnd(seed + i * 2.9) * 18;
    if (kind === "frame") items.push(<path key={i} d={`M${x - s} ${y}h${2 * s}M${x} ${y - s}v${2 * s}`} stroke="#fff" />);
    else if (kind === "assert") items.push(<path key={i} d={`M${x} ${y}h${s * 3}M${x} ${y + 8}h${s * 1.6}`} stroke="#fff" />);
    else items.push(<rect key={i} x={x} y={y} width={s * 4} height={s * 4} fill="none" stroke="#fff" strokeDasharray={`${s * 3} ${s}`} />);
  }
  return <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMin slice" style={{ opacity }}>{items}</svg>;
}
const LAYERS: Record<Motif, { k: number; drift: number; svg: ReactNode }[]> = {
  netlist: [{ k: 0.08, drift: 240, svg: netlist(1, 70, 0.035) }, { k: 0.2, drift: 360, svg: netlist(9, 26, 0.05) }],
  wafer: [{ k: 0.06, drift: 300, svg: arcs(2, 0.06) }, { k: 0.18, drift: 360, svg: netlist(4, 22, 0.035) }],
  strata: [{ k: 0.1, drift: 260, svg: strata(3, 0.05) }, { k: 0.22, drift: 380, svg: strata(8, 0.03) }],
  frame: [{ k: 0.1, drift: 300, svg: marks(5, 0.05, "frame") }, { k: 0.2, drift: 380, svg: netlist(6, 18, 0.03) }],
  assert: [{ k: 0.1, drift: 300, svg: marks(7, 0.045, "assert") }, { k: 0.2, drift: 380, svg: netlist(12, 18, 0.03) }],
  seal: [{ k: 0.08, drift: 300, svg: marks(11, 0.04, "seal") }, { k: 0.2, drift: 360, svg: netlist(13, 20, 0.03) }],
};
