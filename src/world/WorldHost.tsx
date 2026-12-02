// Mounts the lazy WebGL world on the home page, after first paint. Owns pointer/touch input for the probe,
// the scroll → t mapping for the hero, quality adaptation, and the still-frame fallback.
import { lazy, Suspense, useEffect, useState } from "react";
import { useLocation } from "../router";
import { normalizePath } from "../content";
import { reducedMotion, onScroll } from "../scroll";
import { world, emit, subscribe, hasWebGL2 } from "./store";
import { TIERS, type Tier } from "./tiers";
import { LAYERS } from "./layers";

const World = lazy(() => import("./World"));

export function WorldHost() {
  const { pathname } = useLocation();
  const home = normalizePath(pathname) === "/";
  const [go, setGo] = useState(false); // mount the world (it picks its own starting tier from its GL context)
  const [tier, setTier] = useState<Tier | null>(null);
  const [visible, setVisible] = useState(true);
  const [legend, setLegend] = useState<{ x: number; y: number; deep: boolean } | null>(null);
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    const on = (e: Event) => setMoving((e as CustomEvent).detail !== "open");
    window.addEventListener("slit:phase", on);
    return () => window.removeEventListener("slit:phase", on);
  }, []);

  // decide + load once, when the home page is first shown
  useEffect(() => {
    if (!home || go || moving || world.lost) return; // never start behind a moving slit; never restart after a loss
    const root = document.documentElement;
    if (reducedMotion() || !hasWebGL2()) {
      root.dataset.world = "still";
      return;
    }
    // text first: the 3D starts only once the preloader's shutters have opened and the headline has arrived, so its
    // setup (download, textures, shader compile) never competes with the first frame of text
    const idle = (cb: () => void) => ("requestIdleCallback" in window ? requestIdleCallback(cb, { timeout: 400 }) : setTimeout(cb, 1));
    let timer = 0;
    const start = () => (timer = window.setTimeout(() => idle(() => setGo(true)), root.classList.contains("hero-in") ? 900 : 0));
    const preloading = root.classList.contains("preload") && !world.rec;
    if (preloading) window.addEventListener("slit0:open", start, { once: true });
    else start();
    return () => {
      clearTimeout(timer);
      window.removeEventListener("slit0:open", start);
    };
  }, [home, go, moving]);

  // adapt down one tier when the scroll is at rest (now, or 300 ms after scrolling stops); never up
  useEffect(() => {
    let pending = false;
    let timer = 0;
    let lastScroll = 0;
    const step = () => {
      if (pending && tier && tier.q < 4) setTier(TIERS[tier.q + 1]);
      pending = false;
    };
    const slow = () => {
      pending = true;
      if (performance.now() - lastScroll > 300) step();
    };
    const off = onScroll(() => {
      lastScroll = performance.now();
      clearTimeout(timer);
      timer = window.setTimeout(step, 300);
    });
    const lost = () => {
      document.documentElement.dataset.world = "still";
      setGo(false);
      setTier(null);
    };
    window.addEventListener("world:slow", slow);
    window.addEventListener("world:lost", lost);
    return () => {
      off();
      clearTimeout(timer);
      window.removeEventListener("world:slow", slow);
      window.removeEventListener("world:lost", lost);
    };
  }, [tier]);

  // ?bench: once the scene is ready, play the film at q1 → q4 (12 s each, scripted scroll) and print frame times
  useEffect(() => {
    if (!world.bench) return;
    let cancelled = false;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const run = async () => {
      await wait(6000); // the entrance finishes
      const rows: string[] = [];
      for (const q of [1, 2, 3, 4]) {
        setTier(TIERS[q]);
        world.scrollToT?.(0);
        await wait(1500);
        world.frameLog = [];
        const t0 = performance.now();
        await new Promise<void>((done) => {
          const step = () => {
            const u = Math.min(1, (performance.now() - t0) / 12000);
            world.scrollToT?.(u * 0.72);
            if (u < 1 && !cancelled) requestAnimationFrame(step);
            else done();
          };
          step();
        });
        const f = world.frameLog;
        world.frameLog = null;
        const s = [...f].sort((a, b) => a - b);
        const fps = (1000 * f.length) / f.reduce((a, b) => a + b, 0);
        rows.push(`q${q}  ${fps.toFixed(0).padStart(3)} fps · median ${s[s.length >> 1].toFixed(1)} ms · p95 ${s[Math.floor(s.length * 0.95)].toFixed(1)} ms · ${((100 * f.filter((x) => x > 25).length) / f.length).toFixed(0)}% of frames > 25 ms`);
        if (cancelled) return;
      }
      const out = [`DIELORE ?bench · ${innerWidth}×${innerHeight} CSS px · DPR ${devicePixelRatio}`, world.gpu, ...rows].join("\n");
      console.log(out);
      const pre = Object.assign(document.createElement("pre"), { className: "fps fps--bench", textContent: out });
      document.body.appendChild(pre);
    };
    const onReady = () => void run();
    window.addEventListener("world:ready", onReady, { once: true });
    return () => {
      cancelled = true;
      window.removeEventListener("world:ready", onReady);
    };
  }, []);

  // drag to rotate · press-and-hold on the die to look deeper (fine pointers)
  useEffect(() => {
    let down: { x: number; y: number } | null = null;
    let hold = 0;
    const onStage = (x: number, y: number, target: EventTarget | null) => {
      if (world.t >= 0.08) return false;
      if ((target as Element | null)?.closest?.("a, button, input, textarea, select, label")) return false;
      const r = document.querySelector("[data-stage]")?.getBoundingClientRect();
      return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    };
    const pd = (e: PointerEvent) => {
      if (e.pointerType === "touch" || e.button !== 0 || !onStage(e.clientX, e.clientY, e.target)) return;
      e.preventDefault();
      down = { x: e.clientX, y: e.clientY };
      document.documentElement.classList.add("grabbing");
      hold = window.setTimeout(() => {
        if (down && !world.drag.active && world.onDie) world.deep = true;
      }, 250);
    };
    const pm = (e: PointerEvent) => {
      if (!down) return;
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (!world.drag.active && Math.hypot(dx, dy) > 6) {
        world.drag.active = true;
        world.deep = false;
        clearTimeout(hold);
      }
      if (world.drag.active) {
        world.drag.yaw = dx * 0.006;
        world.drag.pitch = dy * 0.004;
      }
    };
    const pu = () => {
      down = null;
      clearTimeout(hold);
      world.drag.active = false;
      world.deep = false;
      document.documentElement.classList.remove("grabbing");
    };
    window.addEventListener("pointerdown", pd);
    window.addEventListener("pointermove", pm, { passive: true });
    window.addEventListener("pointerup", pu);
    window.addEventListener("pointercancel", pu);
    return () => {
      window.removeEventListener("pointerdown", pd);
      window.removeEventListener("pointermove", pm);
      window.removeEventListener("pointerup", pu);
      window.removeEventListener("pointercancel", pu);
    };
  }, []);

  // touch: hold 300 ms to probe (release to scroll); a horizontal drag on the stage rotates, a vertical one scrolls
  useEffect(() => {
    const p = world.pointer;
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      p.x = e.clientX;
      p.y = e.clientY;
      p.inside = true;
    };
    const leave = () => (p.inside = false);
    let hold = 0;
    let start = { x: 0, y: 0 };
    let mode: "none" | "rotate" | "scroll" = "none";
    const ts = (e: TouchEvent) => {
      const t = e.touches[0];
      start = { x: t.clientX, y: t.clientY };
      mode = "none";
      clearTimeout(hold);
      hold = window.setTimeout(() => {
        if (world.t >= 0.08) return;
        p.probing = true;
        p.x = start.x;
        p.y = start.y;
      }, 300);
    };
    const tm = (e: TouchEvent) => {
      const t = e.touches[0];
      const dx = t.clientX - start.x, dy = t.clientY - start.y;
      if (p.probing) {
        e.preventDefault();
        p.x = t.clientX;
        p.y = t.clientY;
        return;
      }
      if (mode === "none" && Math.hypot(dx, dy) > 10) {
        clearTimeout(hold);
        const r = document.querySelector("[data-stage]")?.getBoundingClientRect();
        const inStage = !!r && start.y >= r.top && start.y <= r.bottom && world.t < 0.08;
        mode = inStage && Math.abs(dx) > Math.abs(dy) * 1.2 ? "rotate" : "scroll";
      }
      if (mode === "rotate") {
        e.preventDefault();
        world.drag.active = true;
        world.drag.yaw = dx * 0.008;
        world.drag.pitch = 0;
      }
    };
    const te = () => {
      clearTimeout(hold);
      p.probing = false;
      world.drag.active = false;
      mode = "none";
    };
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    window.addEventListener("touchstart", ts, { passive: true });
    window.addEventListener("touchmove", tm, { passive: false });
    window.addEventListener("touchend", te);
    window.addEventListener("touchcancel", te);
    return () => {
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      window.removeEventListener("touchstart", ts);
      window.removeEventListener("touchmove", tm);
      window.removeEventListener("touchend", te);
      window.removeEventListener("touchcancel", te);
    };
  }, []);

  // render only while the hero stage is on screen
  useEffect(() => {
    if (!home) return;
    const check = () => {
      const r = world.geo?.pin ?? document.querySelector(".film__pin")?.getBoundingClientRect();
      setVisible(!!r && r.bottom > 0 && r.top < window.innerHeight);
    };
    check();
    return onScroll(check);
  }, [home]);

  // layer legend follows the cursor while it is over the die
  useEffect(
    () =>
      subscribe(() => {
        const show = world.onDie && (world.pointer.inside || world.pointer.probing);
        setLegend((l) => (show ? { x: world.pointer.x, y: world.pointer.y, deep: world.deep } : l ? null : l));
      }),
    [],
  );

  // The entrance: a calm 3.5 s approach toward the viewer, then the lid lift. It starts when the live scene is ready
  // (and the preloader's shutters have parted). The first-visit still is the approach's first frame, so the still
  // cross-fades into the live chip at the start of the approach. Only if the visitor has already scrolled away from
  // the hero is the approach skipped (then only the lid lift plays).
  useEffect(() => {
    const root = document.documentElement;
    let opening = !root.classList.contains("preload") || !!(window as unknown as { __slit0Opening?: boolean }).__slit0Opening;
    const begin = () => {
      if (world.rec || world.introMs >= 0 || !world.ready || !opening) return;
      const t0 = performance.now() - (world.t > 0.02 ? 3500 : 0);
      const tick = () => {
        world.introMs = performance.now() - t0;
        if (world.introMs < 9000) requestAnimationFrame(tick);
      };
      tick();
    };
    const onOpening = () => {
      opening = true;
      begin();
    };
    window.addEventListener("slit0:opening", onOpening);
    window.addEventListener("world:ready", begin);
    return () => {
      window.removeEventListener("slit0:opening", onOpening);
      window.removeEventListener("world:ready", begin);
    };
  }, []);

  const onReady = () => {
    world.ready = true;
    const root = document.documentElement;
    root.dataset.world = "live";
    window.dispatchEvent(new CustomEvent("world:ready"));
    emit();
  };

  if (!go) return null;
  return (
    <>
      <div className="world" data-on={home && visible ? "true" : "false"} aria-hidden="true">
        <Suspense fallback={null}>
          <World tier={tier} onTier={setTier} active={home && visible && !moving} onReady={onReady} />
        </Suspense>
      </div>
      {legend && home && (
        <div className="probe-legend dl-label" style={{ transform: `translate(${legend.x + 18}px, ${legend.y + 32}px)` }} aria-hidden="true">
          {(legend.deep ? LAYERS.slice(0, 2) : LAYERS).map((l) => (
            <span key={l.name} className="probe-legend__row">
              <i style={{ background: l.color }} />
              {l.name}
            </span>
          ))}
          <span className="probe-legend__note">{legend.deep ? "DEEPER · TRANSISTOR LEVEL" : "HOLD TO LOOK DEEPER"}</span>
          <span className="probe-legend__note">PLACEHOLDER LAYERS</span>
        </div>
      )}
    </>
  );
}
