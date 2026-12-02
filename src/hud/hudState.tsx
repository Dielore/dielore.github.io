import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { site } from "../content";

export type HudChapter = (typeof site.home.chapters)[number];
type Ctx = { chapter: HudChapter | null; setChapter: (c: HudChapter | null) => void };
const HudCtx = createContext<Ctx>({ chapter: null, setChapter: () => {} });

export function HudProvider({ children }: { children: ReactNode }) {
  const [chapter, setChapter] = useState<HudChapter | null>(null);
  return <HudCtx.Provider value={{ chapter, setChapter }}>{children}</HudCtx.Provider>;
}
export const useHud = () => useContext(HudCtx);

/** Home page: tell the HUD which chapter is under the viewport's middle line. */
export function useChapterObserver(ids: string[]) {
  const { setChapter } = useHud();
  useEffect(() => {
    // film mode drives the HUD chapter from story time t (all beats overlap there, so IO would be wrong)
    if (document.documentElement.classList.contains("film-on")) return;
    const els = ids.map((id) => document.getElementById(id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            const ch = site.home.chapters.find((c) => c.id === e.target.id);
            if (ch) setChapter(ch);
          }
        }
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    els.forEach((el) => io.observe(el));
    setChapter(site.home.chapters[0]);
    return () => {
      io.disconnect();
      setChapter(null);
    };
  }, [ids, setChapter]);
}
