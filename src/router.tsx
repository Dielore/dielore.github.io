// A minimal router on the History API: all the site needs (a location with a key per navigation, navigate, back and
// forward), in place of react-router (~12 KB gzip on every page). Links go through SlitLink → useSlit().go →
// navigate; the slit (slit.tsx) owns scroll and focus on each new location key.
import { createContext, startTransition, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type Location = { pathname: string; search: string; hash: string; key: string };
type Ctx = { location: Location; navigate: (to: string) => void };
const RouterCtx = createContext<Ctx>({ location: { pathname: "/", search: "", hash: "", key: "default" }, navigate: () => {} });

let n = 0;
const read = (key: string): Location => ({ pathname: location.pathname, search: location.search, hash: location.hash, key });

export function BrowserRouter({ children }: { children: ReactNode }) {
  const [loc, setLoc] = useState<Location>(() => read("default"));
  useEffect(() => {
    // navigations render as transitions: React time-slices the new page, so a big page never blocks the main thread
    const pop = () => startTransition(() => setLoc(read(`k${++n}`)));
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  const navigate = useCallback((to: string) => {
    history.pushState(null, "", to);
    startTransition(() => setLoc(read(`k${++n}`)));
  }, []);
  const value = useMemo(() => ({ location: loc, navigate }), [loc, navigate]);
  return <RouterCtx.Provider value={value}>{children}</RouterCtx.Provider>;
}

/** Prerender: a fixed location. */
export function StaticRouter({ location: path, children }: { location: string; children: ReactNode }) {
  const u = new URL(path, "http://x");
  const value = useMemo(() => ({ location: { pathname: u.pathname, search: u.search, hash: u.hash, key: "default" }, navigate: () => {} }), [path]); // eslint-disable-line react-hooks/exhaustive-deps
  return <RouterCtx.Provider value={value}>{children}</RouterCtx.Provider>;
}

export const useLocation = () => useContext(RouterCtx).location;
export const useNavigate = () => useContext(RouterCtx).navigate;
