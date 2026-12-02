import { useEffect, useRef, useState } from "react";
import { useLocation } from "../router";
import { Menu, X } from "lucide-react";
import { site, normalizePath } from "../content";
import { SlitLink } from "../ui/links";
import { useHud } from "./hudState";
import { scrollToEl } from "../scroll";
import { Typed } from "../motion";
import { Lockup } from "../ui/Logo";
import { world, subscribe, fmtLen, fmtMag } from "../world/store";
import { CHAPTER_T } from "../world/film";

const DEFAULT_FOV_M = 0.04;

function fmt(meters: number, fovM: number): string {
  if (fovM >= 1e-3) return `${(meters * 1e3).toFixed(2)} mm`;
  if (fovM >= 1e-6) return `${(meters * 1e6).toFixed(1)} µm`;
  return `${(meters * 1e9).toFixed(0)} nm`;
}

export function Hud() {
  const { pathname } = useLocation();
  const route = normalizePath(pathname);
  const { chapter } = useHud();
  const [menu, setMenu] = useState(false);
  const [xy, setXy] = useState<{ x: number; y: number } | null>(null);
  const fovM = chapter?.hud.fovM ?? DEFAULT_FOV_M;
  const [liveFovM, setLiveFovM] = useState<number | null>(null); // the film's true field of view, when it runs
  const fovRef = useRef(fovM);
  fovRef.current = liveFovM ?? fovM;
  const probe = useRef<HTMLDivElement>(null);
  const probeText = useRef<HTMLSpanElement>(null);

  useEffect(() => setMenu(false), [pathname]);

  // Cursor probe: fine pointers only, never under reduced motion. Native cursor returns on any key.
  useEffect(() => {
    const fine = matchMedia("(pointer: fine)");
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    const root = document.documentElement;
    let raf = 0;
    let last = 0;
    let pos = { x: 0, y: 0 };
    const paint = () => {
      raf = 0;
      const el = probe.current;
      if (!el) return;
      el.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
      const m = fovRef.current / window.innerWidth;
      if (probeText.current) probeText.current.textContent = `${fmt(pos.x * m, fovRef.current)}, ${fmt(pos.y * m, fovRef.current)}`;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || !fine.matches) return;
      pos = { x: e.clientX, y: e.clientY };
      if (!reduce.matches) root.classList.add("probe-on");
      probe.current?.classList.toggle("is-link", !!(e.target as Element)?.closest?.("a, button, [role=button]"));
      if (!raf) raf = requestAnimationFrame(paint);
      const now = performance.now();
      if (now - last > 33) {
        last = now;
        setXy({ x: e.clientX, y: e.clientY }); // px; converted with the field of view current at render
      }
    };
    const restore = () => root.classList.remove("probe-on");
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("keydown", restore);
    window.addEventListener("touchstart", restore, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("keydown", restore);
      window.removeEventListener("touchstart", restore);
      restore();
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  const [liveLine, setLiveLine] = useState<string | null>(null);
  const [liveExtra, setLiveExtra] = useState<string | null>(null);
  const inFilm = route === "/" && chapter !== null && chapter.id !== "lore";
  useEffect(() => {
    if (!inFilm) {
      setLiveLine(null);
      setLiveExtra(null);
      return;
    }
    const read = () => {
      const l = world.live;
      const filmOn = document.documentElement.classList.contains("film-on");
      setLiveLine(l && filmOn ? `${fmtMag(l.mag)} · FOV ${fmtLen(l.fovMm)} · ▭ ${fmtLen(l.barMm)}` : null);
      setLiveFovM(l && filmOn ? l.fovMm / 1e3 : null);
      setLiveExtra(world.extra && filmOn ? world.extra.join(" · ") : null);
    };
    read();
    return subscribe(read);
  }, [inFilm]);
  const hud = chapter?.hud;
  const magLine = hud ? `${hud.mag} · ${hud.fov} · ▭ ${hud.bar}` : `×1 · ${route}`;
  // Live readout while the hero camera moves (plain text, ≤ 30 Hz); typed labels otherwise.
  const magText = () => (liveLine ? <span className="hud-live">{liveLine}</span> : <Typed text={magLine} whenVisible={false} />);
  const path = hud?.path ?? "chip_top";
  const extra = hud?.extra ?? [];

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <div className="hud" aria-hidden={false}>
        <header className="hud-top">
          <SlitLink to="/" className="hud-logo" aria-label="Dielore, home">
            <Lockup height={22} width={123} />
          </SlitLink>
          <nav className="hud-nav" aria-label="Primary">
            {site.nav.map((n) => (
              <SlitLink key={n.to} to={n.to} className="hud-nav__a" aria-current={route === n.to ? "page" : undefined}>
                {n.label}
              </SlitLink>
            ))}
          </nav>
          <button type="button" className="hud-menu dl-btn dl-btn--ghost" aria-expanded={menu} aria-controls="hud-sheet" onClick={() => setMenu((m) => !m)}>
            {menu ? <X size={20} strokeWidth={1.5} aria-hidden /> : <Menu size={20} strokeWidth={1.5} aria-hidden />}
            <span>{menu ? "Close" : "Menu"}</span>
          </button>
        </header>

        <div id="hud-sheet" className="hud-sheet" hidden={!menu}>
          {site.nav.map((n) => (
            <SlitLink key={n.to} to={n.to} className="hud-sheet__a" aria-current={route === n.to ? "page" : undefined}>
              {n.label}
            </SlitLink>
          ))}
        </div>

        <div className="hud-strip dl-label" aria-hidden>
          {magText()}
          <Typed className="hud-strip__path" text={path} whenVisible={false} />
        </div>

        <div className="hud-bottom dl-label" aria-hidden>
          <div className="hud-bottom__l">
            {magText()}
            <span className="scalebar" />
          </div>
          <div className="hud-bottom__c">
            <Typed className="hud-path" text={path} whenVisible={false} />
            <span className="hud-tick" />
          </div>
          <div className="hud-bottom__r">
            {liveExtra ? <span className="hud-extra">{liveExtra}</span> : extra.length > 0 && <Typed className="hud-extra" text={extra.join(" · ")} whenVisible={false} />}
            <span className="hud-xy">{xy ? `X ${fmt((xy.x * fovRef.current) / innerWidth, fovRef.current)} · Y ${fmt((xy.y * fovRef.current) / innerWidth, fovRef.current)}` : " "}</span>
          </div>
        </div>

        <i className="crop crop--tl" aria-hidden />
        <i className="crop crop--tr" aria-hidden />
        <i className="crop crop--bl" aria-hidden />
        <i className="crop crop--br" aria-hidden />

        {route === "/" && <ChapterTicks />}
      </div>

      <div className="probe" ref={probe} aria-hidden>
        <svg width="28" height="28" viewBox="-14 -14 28 28" className="probe__x">
          <path d="M-12 0H-2M2 0H12M0 -12V-2M0 2V12" stroke="currentColor" strokeWidth="1" fill="none" />
          <path className="probe__bracket" d="M-8 -4V-8H-4M4 -8H8V-4M8 4V8H4M-4 8H-8V4" stroke="currentColor" strokeWidth="1" fill="none" />
        </svg>
        <span className="dl-label probe__t" ref={probeText} />
      </div>
    </>
  );
}

function ChapterTicks() {
  const { chapter } = useHud();
  const names = ["Chip", "Storm", "Cluster", "Via drop", "Prove", "Lore"];
  return (
    <nav className="ticks" aria-label="Chapters">
      {site.home.chapters.map((c, i) => (
        <button
          key={c.id}
          type="button"
          className="ticks__b"
          aria-label={`Chapter ${c.n}: ${names[i]}`}
          aria-current={chapter?.id === c.id ? "true" : undefined}
          onClick={() => {
            if (world.scrollToT && i < CHAPTER_T.length - 1) return world.scrollToT(CHAPTER_T[i] + 0.012);
            const el = document.getElementById(c.id);
            if (el) scrollToEl(el);
          }}
        />
      ))}
    </nav>
  );
}
