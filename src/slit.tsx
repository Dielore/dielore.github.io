import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { useLocation, useNavigate } from "./router";
import { scrollToY } from "./scroll";
import { preload } from "./routes";

type Ctx = { go: (to: string) => void; cover: (fn: () => void | Promise<void>) => void };
const SlitCtx = createContext<Ctx>({ go: () => {}, cover: (fn) => void fn() });
export const useSlit = () => useContext(SlitCtx);

/** Page changes are an instant swap: the next page's chunk is loaded first, then the route changes. */
export function SlitProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const prevKey = useRef(location.key);
  const seq = useRef(0); // the latest click wins

  const cover = useCallback((fn: () => void | Promise<void>) => void fn(), []);
  const go = useCallback(
    (to: string) => {
      const id = ++seq.current;
      if (to === location.pathname) return;
      // if the chunk can't be loaded (offline, or a stale build), fall back to a normal page load
      preload(to)
        .catch(() => preload(to))
        .then(
          () => id === seq.current && navigate(to),
          () => window.location.assign(to),
        );
    },
    [navigate, location.pathname],
  );

  // route changed: reset scroll and move focus to the new page
  useLayoutEffect(() => {
    if (prevKey.current === location.key) return;
    prevKey.current = location.key;
    if (!location.hash) scrollToY(0, true);
    document.getElementById("main")?.focus({ preventScroll: true });
  }, [location.key]);

  const value = useMemo(() => ({ go, cover }), [go, cover]);
  return <SlitCtx.Provider value={value}>{children}</SlitCtx.Provider>;
}
