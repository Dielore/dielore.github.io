// Mounts the lazy WebGL world on the home page, after first paint. Owns pointer/touch input for the probe,
// the scroll → t mapping for the hero, quality adaptation, and the still-frame fallback.
import { lazy, Suspense, useEffect, useState } from "react";
import { useLocation } from "../router";
import { normalizePath } from "../content";
import { reducedMotion, onScroll } from "../scroll";
import { world, emit, subscribe, hasWebGL2 } from "./store";
import { TIERS, type Tier } from "./tiers";
import { LAYERS } from "./layers";
import { APPROACH, LIFT_AT, INTERACTIVE_AT } from "./entrance";

const World = lazy(() => (performance.mark("w:import"), import("./World")));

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
    // The page's HTML already downloads the 3D code and its lighting data alongside the text (scripts/prerender.mjs);
    // the setup itself starts as soon as the headline is in, so it never delays the text. The entrance plays on the
    // stills meanwhile, and the live chip takes over when it is ready.
    if (root.classList.contains("hero-in")) return setGo(true);
    const mo = new MutationObserver(() => root.classList.contains("hero-in") && (mo.disconnect(), setGo(true)));
    mo.observe(root, { attributes: true, attributeFilter: ["class"] });
    const safety = window.setTimeout(() => (mo.disconnect(), setGo(true)), 5000);
    return () => {
      mo.disconnect();
      clearTimeout(safety);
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
    // touch: only once the chip is live. Before, there is nothing to rotate or probe, and a non-passive touchmove
    // listener would make every swipe wait for the main thread while the 3D sets up (scroll must never wait)
    const attach = () => {
      window.addEventListener("touchstart", ts, { passive: true });
      window.addEventListener("touchmove", tm, { passive: false });
      window.addEventListener("touchend", te);
      window.addEventListener("touchcancel", te);
    };
    if (world.ready) attach();
    else window.addEventListener("world:ready", attach, { once: true });
    return () => {
      window.removeEventListener("world:ready", attach);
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

  // The entrance (entrance.ts): it starts the moment the headline arrives (as the preloader's shutters part), whether or
  // not the 3D is ready. Until it is, the same move plays on the stills (html.hero-enter, site.css); the live chip then
  // cross-fades in over the still wherever the move has got to. If the visitor has already scrolled away from the hero,
  // the approach is skipped (only the lid lift plays). hero:enter and hero:interactive mark the two moments.
  useEffect(() => {
    if (!home || world.rec || reducedMotion() || !hasWebGL2()) return;
    const root = document.documentElement;
    let sent = false;
    const interactive = () => {
      if (sent || !world.ready || world.introMs < INTERACTIVE_AT) return;
      sent = true;
      window.dispatchEvent(new CustomEvent("hero:interactive"));
    };
    const begin = () => {
      if (world.introMs >= 0) return;
      const t0 = performance.now() - (world.t > 0.02 ? APPROACH : 0);
      root.style.setProperty("--approach", `${APPROACH}ms`);
      root.style.setProperty("--lift-at", `${LIFT_AT}ms`);
      if (world.t <= 0.02) root.classList.add("hero-enter");
      window.dispatchEvent(new CustomEvent("hero:enter"));
      const tick = () => {
        world.introMs = performance.now() - t0;
        interactive();
        if (world.introMs < 9000) requestAnimationFrame(tick);
      };
      tick();
    };
    // with the headline (Home adds html.hero-in as the shutters part)
    const mo = new MutationObserver(() => root.classList.contains("hero-in") && (mo.disconnect(), begin()));
    if (root.classList.contains("hero-in")) begin();
    else mo.observe(root, { attributes: true, attributeFilter: ["class"] });
    window.addEventListener("world:ready", interactive);
    return () => {
      mo.disconnect();
      window.removeEventListener("world:ready", interactive);
    };
  }, [home]);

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
