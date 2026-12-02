import { useEffect } from "react";
import { useScrollRuntime, onScroll } from "./scroll";
import { DepositHeadings } from "./motion";
import { WorldHost } from "./world/WorldHost";
import { CursorTrail } from "./ui/CursorTrail";
import { Suspense } from "react";
import { useLocation } from "./router";
import { RoutePage, preloadAll } from "./routes";
import { HudProvider } from "./hud/hudState";
import { Hud } from "./hud/Hud";
import { SlitProvider } from "./slit";
import { Footer } from "./ui/Footer";
import { metaFor } from "./content";

function DocumentMeta() {
  const { pathname } = useLocation();
  useEffect(() => {
    const m = metaFor(pathname);
    document.title = m.title;
    document.querySelector('meta[name="description"]')?.setAttribute("content", m.description);
  }, [pathname]);
  return null;
}

function ScrollRuntime() {
  useEffect(() => {
    const idle = (cb: () => void) => ("requestIdleCallback" in window ? requestIdleCallback(cb, { timeout: 2000 }) : setTimeout(cb, 600));
    idle(preloadAll);
    const stop = useScrollRuntime();
    // parallax: each atmosphere layer moves at its own rate, wrapped to its mask tile (seamless, compositor-only)
    const layers = ([["fine", 0.04, 24], ["die", 0.1, 240], ["wafer", 0.22, 960]] as const).map(([n, k, tile]) => ({ el: document.querySelector<HTMLElement>(`.atmo--${n}`), k, tile }));
    const off = onScroll((y) => layers.forEach(({ el, k, tile }) => el && (el.style.transform = `translate3d(0, ${-((y * k) % tile)}px, 0)`)));
    return () => {
      off();
      stop();
    };
  }, []);
  return null;
}

export function App() {
  return (
    <div className="dl-root app">
      <HudProvider>
        <SlitProvider>
          <DocumentMeta />
          <ScrollRuntime />
          <DepositHeadings />
          <div className="atmo atmo--fine" aria-hidden="true" />
          <div className="atmo atmo--die" aria-hidden="true" />
          <div className="atmo atmo--wafer" aria-hidden="true" />
          <CursorTrail />
          <WorldHost />
          <Hud />
          <div id="scroller" className="scroller">
          <div className="scroller__in">
          <main id="main" tabIndex={-1} className="main">
            <Suspense fallback={null}>
              <RoutePage />
            </Suspense>
          </main>
          <Footer />
          </div>
          </div>
        </SlitProvider>
      </HudProvider>
    </div>
  );
}
