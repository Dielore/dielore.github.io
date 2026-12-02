// One scroll source for the whole site.
// Desktop (≥861px): pages scroll inside #scroller, a frame between the HUD bars, so the bars never cover text.
// Phones: normal window scroll (keeps the browser's address bar collapsing). Lenis smooths both; off under reduced motion.
import Lenis from "lenis";
import { hasWebGL2 } from "./world/store";
import { lite } from "./lite";

const DESKTOP = "(min-width: 861px)";
let lenis: Lenis | null = null;
const subs = new Set<(y: number) => void>();

export const isDesktopFrame = () => !lite && typeof matchMedia === "function" && matchMedia(DESKTOP).matches;
export const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

function frame(): HTMLElement | null {
  return isDesktopFrame() ? document.getElementById("scroller") : null;
}

export function scrollTop(): number {
  const f = frame();
  return f ? f.scrollTop : window.scrollY;
}

/** Height of the visible scroll viewport (the frame on desktop, the window on phones). */
export function viewportHeight(): number {
  const f = frame();
  return f ? f.clientHeight : window.innerHeight;
}

export function scrollToY(y: number, immediate = false) {
  if (lenis) lenis.scrollTo(y, { immediate, force: true });
  else {
    const f = frame();
    (f ?? window).scrollTo({ top: y, behavior: immediate || reducedMotion() ? "auto" : "smooth" });
  }
}

export function scrollToEl(el: HTMLElement) {
  if (lenis) lenis.scrollTo(el, { offset: -16 });
  else el.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
}

export function onScroll(cb: (y: number) => void) {
  subs.add(cb);
  return () => {
    subs.delete(cb);
  };
}

/** Where the scroll is heading (Lenis's target while it smooths a wheel; else where it is). */
export function scrollTarget(): number {
  return lenis ? lenis.targetScroll : scrollTop();
}

export function stopScroll(stop: boolean) {
  if (stop) lenis?.stop();
  else lenis?.start();
}

/** Starts Lenis (or native listeners) for the current layout. Re-run when the breakpoint flips. */
export function initScroll(): () => void {
  const f = frame();
  const emit = () => {
    const y = scrollTop();
    subs.forEach((cb) => cb(y));
  };
  const rec = new URLSearchParams(location.search).has("rec");
  const smooth = () => {
    if (lenis) return;
    lenis = new Lenis(
      f
        ? { wrapper: f, content: f.firstElementChild as HTMLElement, eventsTarget: f, autoRaf: true, anchors: true }
        : { autoRaf: true, anchors: true },
    );
    lenis.on("scroll", emit);
  };
  // While the home page's 3D sets up, the scroll stays native: the browser scrolls on its own thread, so the busy main
  // thread can never hold it (smoothing is done on the main thread). Smoothing starts once the chip is live, the still
  // is final, or after 15 s.
  let wait = () => {};
  if (!reducedMotion() && !rec && !lite) { // (touch devices scroll natively)
    const root = document.documentElement;
    const loading = location.pathname === "/" && hasWebGL2() && root.dataset.world !== "live" && root.dataset.world !== "still";
    if (!loading) smooth();
    else {
      const go = () => (wait(), smooth());
      const mo = new MutationObserver(() => root.dataset.world && go());
      mo.observe(root, { attributes: true, attributeFilter: ["data-world"] });
      const timer = window.setTimeout(go, 15000);
      wait = () => (mo.disconnect(), clearTimeout(timer));
    }
  }
  const target: HTMLElement | Window = f ?? window;
  target.addEventListener("scroll", emit, { passive: true });
  emit();
  return () => {
    wait();
    target.removeEventListener("scroll", emit);
    lenis?.destroy();
    lenis = null;
  };
}

export function useScrollRuntime() {
  // Called once from App. Re-initialises on breakpoint change.
  const mq = matchMedia(DESKTOP);
  let stop = initScroll();
  const flip = () => {
    stop();
    stop = initScroll();
  };
  mq.addEventListener("change", flip);
  return () => {
    mq.removeEventListener("change", flip);
    stop();
  };
}
