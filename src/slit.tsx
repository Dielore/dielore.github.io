import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "./router";
import { scrollToY } from "./scroll";
import { preload } from "./routes";

type Phase = "open" | "closing" | "closed" | "opening";
type Ctx = { go: (to: string) => void; cover: (fn: () => void | Promise<void>) => void };
const SlitCtx = createContext<Ctx>({ go: () => {}, cover: (fn) => fn() });
export const useSlit = () => useContext(SlitCtx);

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const CLOSE_MS = 140;
const OPEN_MS = 220;
const FADE_MS = 120;

/** Page transition: two ink shutters close to a 1px line at the debug-path height, the route swaps, they open. */
export function SlitProvider({ children }: { children: ReactNode }) {
  const [phase, setPhaseState] = useState<Phase>("open");
  const setPhase = (p: Phase) => {
    setPhaseState(p);
    window.dispatchEvent(new CustomEvent("slit:phase", { detail: p }));
  };
  const navigate = useNavigate();
  const location = useLocation();
  const timers = useRef<number[]>([]);
  const busy = useRef(false);
  const busySince = useRef(0);
  const prevKey = useRef(location.key);

  const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms));
  // Every transition gets a number; a timer left over from an older one never touches the phase or the lock.
  const seq = useRef(0);
  // A click that arrives mid-transition is never dropped: the latest one runs as soon as the shutters are open.
  const queued = useRef<string | null>(null);
  const goRef = useRef<(to: string) => void>(() => {});

  const openSequence = useCallback(() => {
    const id = ++seq.current;
    setPhase("closed");
    // open after the closed state has painted: two frames, or 50 ms if the browser is delaying frames (a busy GPU,
    // an occluded window), so the shutters can never stay shut
    let started = false;
    const open = () => {
      if (started || id !== seq.current) return;
      started = true;
      setPhase("opening");
      later(() => {
        if (id !== seq.current) return;
        setPhase("open");
        busy.current = false;
        const next = queued.current;
        queued.current = null;
        if (next) goRef.current(next);
      }, reduced() ? FADE_MS : OPEN_MS);
    };
    requestAnimationFrame(() => requestAnimationFrame(open));
    later(open, 50);
  }, []);

  const cover = useCallback(
    (fn: () => void | Promise<void>) => {
      const id = ++seq.current;
      busy.current = true;
      busySince.current = performance.now();
      setPhase("closing");
      later(async () => {
        try {
          await fn();
        } catch {
          // never leave the slit locked: reopen, and let the caller's fallback take over
        }
        // A route change opens the slit from the location effect; otherwise open here.
        later(() => {
          if (id === seq.current && busy.current && phaseRef.current === "closing") openSequence();
        }, 40);
      }, reduced() ? FADE_MS : CLOSE_MS);
    },
    [openSequence],
  );
  const phaseRef = useRef<Phase>("open");
  phaseRef.current = phase;
  const pathRef = useRef(location.pathname);
  pathRef.current = location.pathname;

  const go = useCallback(
    (to: string) => {
      if (busy.current && performance.now() - busySince.current < 3000) {
        queued.current = to === pathRef.current ? null : to; // runs when this transition ends
        return;
      }
      if (to === pathRef.current) return;
      // If the page's chunk can't be loaded (offline, or a stale build replaced the files), fall back to a normal
      // page load: a click on a link must always go somewhere.
      const ready = preload(to).then(
        () => true,
        () => preload(to).then(() => true, () => false), // one retry
      );
      cover(() =>
        ready.then((ok) => {
          if (ok) navigate(to);
          else window.location.assign(to);
        }),
      );
    },
    [cover, navigate],
  );
  goRef.current = go;

  // Route changed: reset scroll under the shutters and open. Back/forward lands here with the slit still open,
  // so it snaps closed before paint and opens again.
  useLayoutEffect(() => {
    if (prevKey.current === location.key) return;
    prevKey.current = location.key;
    if (!location.hash) scrollToY(0, true);
    document.getElementById("main")?.focus({ preventScroll: true });
    busy.current = true;
    busySince.current = performance.now();
    openSequence();
  }, [location.key, openSequence]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const value = useMemo(() => ({ go, cover }), [go, cover]);
  return (
    <SlitCtx.Provider value={value}>
      {children}
      <div className="slit" data-phase={phase} aria-hidden="true">
        <div className="slit__shutter slit__shutter--top" />
        <div className="slit__shutter slit__shutter--bottom" />
        <div className="slit__line" />
        <div className="slit__fade" />
      </div>
    </SlitCtx.Provider>
  );
}
