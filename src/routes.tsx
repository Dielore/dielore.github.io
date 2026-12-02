// Route table with per-page chunks. The current page's chunk is loaded before hydration; others are preloaded on
// link hover/focus/touch and at idle, so a navigation never waits on the network behind the slit.
import { use, type ComponentType } from "react";
import { useLocation } from "./router";
import { normalizePath } from "./content";

type Mod = { default: ComponentType };
const loaders: Record<string, () => Promise<Mod>> = {
  "/": () => import("./pages/Home"),
  "/how-it-works": () => import("./pages/HowItWorks"),
  "/open-source": () => import("./pages/OpenSource"),
  "/log": () => import("./pages/Log"),
  "/about": () => import("./pages/About"),
  "/contact": () => import("./pages/Contact"),
  "/404": () => import("./pages/NotFound"),
};

const pages = new Map<string, ComponentType>();
const pending = new Map<string, Promise<void>>();

export function preload(path: string): Promise<void> {
  const k = normalizePath(path);
  if (pages.has(k)) return Promise.resolve();
  let p = pending.get(k);
  if (!p) {
    p = loaders[k]().then(
      (m) => {
        pages.set(k, m.default);
      },
      (err) => {
        pending.delete(k); // never cache a failed chunk load: the next attempt retries
        throw err;
      },
    );
    pending.set(k, p);
  }
  return p;
}

export const preloadAll = () => Object.keys(loaders).forEach((k) => void preload(k));

/** Server: register pages synchronously so renderToString never suspends. */
export function registerPages(map: Record<string, ComponentType>) {
  for (const [k, c] of Object.entries(map)) pages.set(k, c);
}

export function RoutePage() {
  const { pathname } = useLocation();
  const k = normalizePath(pathname);
  const Page = pages.get(k);
  if (!Page) use(preload(k)); // only if a page was somehow not preloaded; suspends briefly
  const P = pages.get(k)!;
  return <P />;
}
