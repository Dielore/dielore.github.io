// Home: one continuous, scroll-scrubbed film (Chapters 1–5 in Phase 1), then Lore.
// Film mode (JS + WebGL + motion allowed): a tall track with a sticky frame; scroll → story time t; each chapter's
// text is a "beat" that reveals word by word over the persistent 3D scene and leaves by fading — no slides, no
// borders. Without JS, with reduced motion or without WebGL, the same markup reads as stacked sections.
import { lazy, Suspense, useEffect, type ComponentType, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { ArrowDown, Check } from "lucide-react";
import { site } from "../content";
import { useChapterObserver, useHud } from "../hud/hudState";
import { useSlit } from "../slit";
import { scrollToY, scrollTop, scrollTarget, onScroll, reducedMotion } from "../scroll";
import { lite } from "../lite";
import { world, emit, subscribe, hasWebGL2 } from "../world/store";
import { BEATS, CHAPTER_T, FILM_LEN, beatIn, beatOut, chapterAt, layerAt, tAtP, pAtT } from "../world/film";
import { finaleAt, finaleLayout, finaleS, play, siteS, siteT, siteRate, AUTO_S0, AUTO_S1, CHASE, FINALE_T1, SITE_T0, LOCKUP_W, SYMBOL_W } from "../world/finale";
import LOCKUP_SVG from "../../design-system/assets/Lockup/dielore-lockup-white.svg?raw";
import type { TrailerFinale } from "../world/trailerTypes";
import { CLUSTERS, clockAt, failingAt, night } from "../world/stormData";
import { ExtLink, SlitLink } from "../ui/links";
import { Label, Pill } from "../ui/bits";
import { StormTrails } from "../viz/StormTrails";

// the teaser's DOM layer: loaded only under ?trailer, so no visitor downloads it
const overlay = Object.values(import.meta.glob<{ default: ComponentType<{ line: string }> }>("../../trailer/Overlay.tsx"))[0];
const TrailerOverlay = lazy(() => (overlay ? overlay() : Promise.resolve({ default: () => null })));

const ids = site.home.chapters.map((c) => c.id);
const h = site.home;
const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Splits text into word spans; in film mode each word's opacity follows the beat's reveal progress (--bp). */
function Words({ text }: { text: string }) {
  const words = text.split(" ");
  return (
    <>
      {words.map((w, i) => (
        <span key={i} className="w" style={{ "--i": i, "--n": words.length } as CSSProperties}>
          {w}
          {i < words.length - 1 ? " " : ""}
        </span>
      ))}
    </>
  );
}

const canFilm = () => !lite && !reducedMotion() && hasWebGL2();

function useFilm() {
  const track = useRef<HTMLElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const runs = useRef<HTMLSpanElement[]>([]);
  const lore = useRef<((t: number) => void) | null>(null); // the Lore overlay's per-frame driver (useLore)
  const [film, setFilm] = useState(false);
  const { setChapter } = useHud();

  useIso(() => {
    const on = canFilm();
    setFilm(on);
    document.documentElement.classList.toggle("film-on", on);
    document.documentElement.classList.toggle("finale-only", on && (world.finaleOnly || world.trailer));
    document.documentElement.classList.toggle("trailer-only", on && world.trailer);
    return () => document.documentElement.classList.remove("film-on");
  }, []);

  useEffect(() => {
    if (!film) return;
    const beats = BEATS.map((b) => document.getElementById(b.id));
    const geo = () => {
      const tr = track.current!.getBoundingClientRect();
      const pn = pin.current!;
      const frame = document.getElementById("scroller");
      const framed = frame && getComputedStyle(frame).position === "fixed";
      const top = (framed ? frame!.getBoundingClientRect().top : 0) + parseFloat(getComputedStyle(pn).top || "0");
      return { tr, span: tr.height - pn.offsetHeight, top };
    };
    let lastChapter = -1;
    const stage = pin.current!.querySelector<HTMLElement>("[data-stage]")!;
    const box = (r: DOMRect) => ({ left: r.left, top: r.top, width: r.width, height: r.height, bottom: r.bottom });
    const calc = () => {
      if (!track.current || !pin.current) return; // (a scroll event while the page is being swapped out)
      // reads first (track, pin, stage), then writes: one layout per scroll frame, none forced in the render loop
      const { tr, span, top } = geo();
      world.geo = { pin: box(pin.current!.getBoundingClientRect()), stage: box(stage.getBoundingClientRect()) };
      const p = Math.min(1, Math.max(0, (top - tr.top) / Math.max(1, span)));
      // ?rec steps exact story times; the DOM follows the same t (scroll positions are whole pixels)
      const t = world.rec && world.tOverride !== null ? world.tOverride : tAtP(p);
      world.t = t;
      drive(t);
      BEATS.forEach((b, i) => {
        const el = beats[i];
        if (!el) return;
        const bi = beatIn(b, t), bo = beatOut(b, t);
        el.style.setProperty("--bp", bi.toFixed(3));
        el.style.setProperty("--bo", bo.toFixed(3));
        el.dataset.live = bi > 0.02 && bo > 0.02 ? "true" : "false";
      });
      // Prove: the six reruns light in sequence, then the fix is verified
      runs.current.forEach((r, i) => r && (r.dataset.state = t >= 0.648 + i * 0.006 ? "pass" : t >= 0.642 + i * 0.006 ? "run" : "idle"));
      document.getElementById("prove")?.setAttribute("data-pass", t >= 0.686 ? "true" : "false");
      // HUD: chapter, live readouts (night clock + failing count during the storm)
      const c = chapterAt(t);
      if (c !== lastChapter) {
        lastChapter = c;
        setChapter(site.home.chapters[c]);
      }
      const f = night(t);
      world.extra =
        c === 1
          ? [`REGRESSION_NIGHTLY · ${clockAt(f)}`, `${String(failingAt(f)).padStart(3, "0")} FAILING`, "ILLUSTRATIVE SIMULATION · SYNTHETIC EXAMPLE"]
          : c === 3
            ? [`LAYER ${layerAt(t).toUpperCase()}`, "PLACEHOLDER LAYERS", "ILLUSTRATIVE SIMULATION · SYNTHETIC EXAMPLE"]
            : c === 4 && t >= 0.686
            ? ["RERUN 6/6 · ✓ PASS", "ILLUSTRATIVE SIMULATION · SYNTHETIC EXAMPLE"]
            : c === 4
              ? [`RERUN ${Math.max(0, Math.min(6, Math.floor((t - 0.642) / 0.006) + 1))}/6`, "ILLUSTRATIVE SIMULATION · SYNTHETIC EXAMPLE"]
              : c === 5 && finaleS(t, world.rec) < 7
                ? [`OPEN BUGS ${finaleAt(finaleS(t, world.rec)).openBugs}`, "ILLUSTRATIVE SIMULATION · SYNTHETIC EXAMPLE"]
                : null;
      lore.current?.(t);
      emit();
    };
    // The logo plays by itself (finale.ts): from the first ring to the name the playhead runs at its own pace and the
    // page scrolls along with it. Scrolling down runs it faster (up to CHASE×, in order); scrolling up rewinds it with
    // the scroll, and it carries on once the scroll has rested. The scroll is never locked.
    let last = performance.now(), upAt = -1e9, raf = 0, busy = false;
    const loop = () => {
      raf = 0;
      calc();
    };
    function drive(t: number) {
      const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (world.rec || busy) return;
      const g = geo();
      const yAt = (s: number) => scrollTop() + (g.tr.top - g.top) + pAtT(siteT(s)) * g.span;
      const target = siteS(t);
      let s = play.s;
      // back: below the light or after the name it's plain scrubbing; inside the play only a real scroll up counts
      // (not a pixel of rounding), so the formed D never falls back by itself
      const back = target < s - 1e-4 && (s < AUTO_S0 || s > AUTO_S1 || scrollTarget() < yAt(s) - 2);
      if (back) {
        s = target;
        upAt = now;
      } else if (s < AUTO_S0) s = Math.min(target, AUTO_S0); // the light comes up on scroll; a fast scroll stops at the first ring
      else if (!performance.getEntriesByName("w:compiled-rest").length) {
        play.s = Math.min(s, AUTO_S0);
        if (!raf) raf = requestAnimationFrame(loop);
        return;
      } else {
        const r = siteRate(s), self = s < AUTO_S1 && now - upAt > 600 ? r : 0;
        s = Math.max(Math.min(s + self * dt, AUTO_S1), Math.min(target, s + CHASE * r * dt));
        play.s = s;
        // the page moves along with the play (never against a scroll already heading further)
        if (self && s > target + 1e-4 && scrollTarget() < yAt(s) - 0.5 && scrollTarget() > scrollTop() - 2) { // (nor over a scroll heading up)
          busy = true;
          scrollToY(yAt(s), true);
          busy = false;
        }
      }
      play.s = s;
      if (!raf && s >= AUTO_S0 && (s < AUTO_S1 || s < target - 1e-4)) raf = requestAnimationFrame(loop);
    }
    // test hook: jump to a story time, read the film state
    (window as unknown as { __film: unknown }).__film = { toT: (t: number) => world.scrollToT?.(t), state: () => ({ t: world.t, s: play.s, target: siteS(world.t) }) };
    world.scrollToT = (t: number) => {
      const { tr, span, top } = geo();
      scrollToY(scrollTop() + (tr.top - top) + pAtT(Math.min(1, Math.max(0, t))) * span);
    };
    if (world.tOverride !== null && !world.rec) {
      const { tr, span, top } = geo();
      const p = pAtT(Math.min(1, world.tOverride));
      world.tOverride = null;
      scrollToY(scrollTop() + (tr.top - top) + p * span, true);
    }
    if (world.rec) {
      // ?rec: frames are stepped by t; keep the DOM scroll in step so the text matches the scene.
      (window as unknown as { __scrollToT: (t: number) => void }).__scrollToT = (t: number) => {
        const { tr, span, top } = geo();
        scrollToY(scrollTop() + (tr.top - top) + pAtT(Math.min(1, t)) * span, true);
        calc();
      };
    }
    calc();
    const off = onScroll(calc);
    window.addEventListener("resize", calc);
    return () => {
      off();
      window.removeEventListener("resize", calc);
      cancelAnimationFrame(raf);
      world.geo = null;
      world.scrollToT = null;
      world.extra = null;
    };
  }, [film, setChapter]);

  return { track, pin, runs, film, lore };
}

/** Cluster labels with leader lines, following the projected 3D clusters (film mode). */
function ClusterLabels() {
  const [cl, setCl] = useState(world.clusters);
  useEffect(() => subscribe(() => setCl(world.clusters)), []);
  if (!cl.length || cl[0].v <= 0.01) return null;
  const pin = world.geo?.pin;
  const minY = (pin?.top ?? 0) + 72, maxY = (pin?.bottom ?? innerHeight) - 64, maxX = innerWidth - 300;
  const at = (c: (typeof cl)[number]) => ({ x: Math.min(maxX, c.x + 64), y: Math.min(maxY, Math.max(minY, c.y - 52)) });
  return (
    <div className="clabels" aria-hidden="true" style={{ opacity: cl[0].v }}>
      <svg className="clabels__lines">
        {cl.map((c, i) => (
          <line key={i} x1={c.px} y1={c.py} x2={at(c).x - 4} y2={at(c).y + 10} />
        ))}
      </svg>
      {cl.map((c, i) => (
        <button
          key={i}
          type="button"
          tabIndex={-1}
          className={`clabel dl-label ${i === 0 ? "is-hl" : ""}`}
          style={{ transform: `translate(${at(c).x}px, ${at(c).y}px)` }}
          onClick={() => i === 0 && world.scrollToT?.(0.43)}
        >
          <span>{CLUSTERS[i].sig}</span>
          <span className="clabel__n">{CLUSTERS[i].tests} FAILING TESTS</span>
        </button>
      ))}
    </div>
  );
}

/** The official lockup, read from the master file (never retyped): symbol paths, stroke, mask, wordmark path. */
const LOCKUP = (() => {
  const g = LOCKUP_SVG.slice(LOCKUP_SVG.indexOf("<g "), LOCKUP_SVG.indexOf("</g>"));
  const after = LOCKUP_SVG.slice(LOCKUP_SVG.indexOf("</g>"));
  const num = (tag: string, a: string) => Number(new RegExp(`\\b${a}="([^"]+)"`).exec(tag)![1]);
  const rects = [...LOCKUP_SVG.matchAll(/<rect\b[^>]*>/g)].map((m) => m[0]);
  const rect = (tag: string) => ({ x: num(tag, "x"), y: num(tag, "y"), width: num(tag, "width"), height: num(tag, "height") });
  return {
    paths: [...g.matchAll(/\bd="([^"]+)"/g)].map((m) => m[1]),
    stroke: num(g, "stroke-width"),
    white: rect(rects.find((r) => r.includes('fill="white"'))!),
    black: rect(rects.find((r) => r.includes('fill="black"'))!),
    word: /\bd="([^"]+)"/.exec(after)![1],
  };
})();

const sstep = (a: number, b: number, x: number) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
const mix = (a: number, b: number, u: number) => a + (b - a) * u;
const FAIL = [240, 86, 91], COPPER = [200, 121, 59];

/**
 * Chapter 6 · Lore. Static: the lockup, the line, the buttons, stacked. Film: the 2D half of the finale. The 3D
 * symbol hands off to this exact SVG face-on; then the D slides left as the wordmark reveals behind a mask, the
 * tagline arrives, the red line at the cut turns copper; on the site the lockup then flies into the header.
 */
function Lore({ driver, again }: { driver: { current: ((t: number) => void) | null }; again: () => void }) {
  const r = {
    svg: useRef<SVGSVGElement>(null), sym: useRef<SVGGElement>(null), line: useRef<SVGLineElement>(null),
    reveal: useRef<SVGRectElement>(null), word: useRef<SVGPathElement>(null), tag: useRef<HTMLParagraphElement>(null), site: useRef<HTMLDivElement>(null),
    sweep: useRef<SVGRectElement>(null),
  };
  useEffect(() => {
    const header = document.querySelector<HTMLElement>(".hud-logo");
    let headerBox: DOMRect | null = null;
    driver.current = (t) => {
      const pin = world.geo?.pin, svg = r.svg.current;
      if (!pin || !svg) return;
      const tr = world.trailer ? world.tr : null; // set by World's __render (the timeline lives in the 3D chunk)
      const f: TrailerFinale = tr ? (tr.fin ?? { ...finaleAt(0), lockup: 0 }) : finaleAt(finaleS(t, world.rec));
      const L = finaleLayout(pin.width, pin.height, tr ? 0.5 : undefined);
      const finaleOnly = document.documentElement.classList.contains("finale-only");
      // the lockup: symbol centred alone at the hand-off, then the whole lockup centred
      let size = L.size, left = mix(L.cx - L.size / 2, L.lockupLeft, f.slide), top = L.cy - L.size / 2, alpha = 1;
      // site only: the lockup flies into the header lockup and cross-fades into it
      const fly = finaleOnly ? 0 : sstep(FINALE_T1, FINALE_T1 + 0.018, t);
      if (header) {
        if (fly > 0 && !headerBox) headerBox = header.querySelector("img")?.getBoundingClientRect() ?? null;
        if (fly === 0) headerBox = null;
        if (headerBox) {
          size = mix(size, headerBox.height, fly);
          left = mix(left, headerBox.left - pin.left, fly);
          top = mix(top, headerBox.top - pin.top, fly);
          alpha = 1 - sstep(0.75, 1, fly);
        }
        // the header lockup steps aside while the finale owns the logo, and takes it back as the flight lands
        header.style.opacity = t < SITE_T0 - 1e-4 || finaleOnly ? "" : String(sstep(0.7, 1, fly));
      }
      svg.style.cssText = `left:${left}px;top:${top}px;height:${size}px;width:${(size * LOCKUP_W) / SYMBOL_W}px;opacity:${alpha * (f.lockup ?? 1)}`;
      // trailer: one light crossing the wordmark (a soft band, clipped to the letterforms)
      r.sweep.current?.setAttribute("x", String(150 + (LOCKUP_W - 100) * (f.wordLight ?? 0) - 60));
      r.sweep.current?.style.setProperty("opacity", f.wordLight !== undefined && f.wordLight > 0 && f.wordLight < 1 ? "1" : "0");
      // trailer: the lockup waits a touch below full white; the light crossing the word leaves it fully lit
      const lit = f.wordLight === undefined ? 1 : 0.82 + 0.18 * sstep(0.35, 0.9, f.wordLight);
      r.sym.current!.style.opacity = String(f.handoff * lit);
      r.word.current!.style.opacity = String(lit);
      r.reveal.current!.setAttribute("width", String(Math.max(0, (LOCKUP_W - 150) * f.wordmark)));
      r.word.current!.style.transform = `translateX(${-28 * (1 - f.wordmark)}px)`;
      const c = FAIL.map((v, i) => Math.round(mix(v, COPPER[i], f.copper)));
      r.line.current!.style.stroke = `rgb(${c.join(",")})`;
      r.line.current!.style.opacity = String(f.redLine * f.handoff * (1 - sstep(0.4, 0.9, fly)));
      const tag = r.tag.current!;
      tag.style.top = `${L.cy + L.size / 2 + L.size * 0.45}px`;
      tag.style.fontSize = `${Math.max(18, L.size * 0.2)}px`;
      tag.style.lineHeight = "1.25";
      tag.style.setProperty("--tp", f.tagline.toFixed(3));
      const site = r.site.current!;
      site.style.opacity = finaleOnly ? "0" : String(sstep(0.988, 0.998, t));
      tag.style.opacity = tr ? "0" : ""; // the trailer sets its own line (TrailerOverlay)
      site.style.visibility = t > 0.985 && !finaleOnly ? "visible" : "hidden";
    };
    // the trailer is stepped frame by frame: redraw the overlay on every rendered frame
    const offT = world.trailer ? subscribe(() => driver.current?.(0)) : null;
    return () => {
      offT?.();
      driver.current = null;
      if (header) header.style.opacity = "";
    };
  }, [driver]);
  // lite: the logo forms once, on its own clock, when it scrolls into view, and stays (site.css). If this fails, the
  // lockup simply shows formed.
  useEffect(() => {
    const el = r.svg.current;
    if (!el || !lite || reducedMotion()) return;
    let io: IntersectionObserver | undefined;
    try {
      io = new IntersectionObserver(
        (es) => {
          if (!es.some((e) => e.isIntersecting)) return;
          io?.disconnect();
          el.classList.remove("is-armed");
          el.classList.add("is-play");
        },
        { threshold: 0.5 },
      );
      el.classList.add("is-armed");
      io.observe(el);
    } catch {
      el.classList.remove("is-armed");
    }
    return () => {
      io?.disconnect();
      el.classList.remove("is-armed", "is-play");
    };
  }, []);
  const words = h.lore.final.split(" ");
  return (
    <article id="lore" className="beat beat--lore" aria-labelledby="h-lore">
      <div className="chapter__in lore">
        <svg ref={r.svg} className="lore__lockup" viewBox={`0 0 ${LOCKUP_W} ${SYMBOL_W}`} role="img" aria-label="Dielore">
          <defs>
            <mask id="lore-gap" maskUnits="userSpaceOnUse" {...{ x: -60, y: -60, width: 240, height: 240 }}>
              <rect {...LOCKUP.white} fill="white" />
              <rect {...LOCKUP.black} fill="black" />
            </mask>
            <clipPath id="lore-word">
              <path d={LOCKUP.word} />
            </clipPath>
            <linearGradient id="lore-sweep-g" x1="0" x2="1">
              <stop offset="0" stopColor="#fff" stopOpacity="0" />
              <stop offset="0.5" stopColor="#fff" stopOpacity="0.55" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <clipPath id="lore-reveal">
              <rect ref={r.reveal} className="lore__reveal" x="150" y="-20" width={LOCKUP_W - 150} height="160" />
            </clipPath>
          </defs>
          <g ref={r.sym} mask="url(#lore-gap)" fill="none" stroke="#FFFFFF" strokeWidth={LOCKUP.stroke} strokeLinejoin="round">
            {LOCKUP.paths.map((d) => <path key={d} d={d} />)}
          </g>
          <line ref={r.line} className="lore__line" x1={LOCKUP.black.x + 2} y1={LOCKUP.black.y + LOCKUP.black.height / 2} x2={SYMBOL_W - 2} y2={LOCKUP.black.y + LOCKUP.black.height / 2} vectorEffect="non-scaling-stroke" />
          <g clipPath="url(#lore-reveal)">
            <path ref={r.word} className="lore__word" fill="#FFFFFF" d={LOCKUP.word} />
          </g>
          <g clipPath="url(#lore-word)" aria-hidden="true">
            <rect ref={r.sweep} className="lore__sweep" x="0" y="-10" width="120" height="140" fill="url(#lore-sweep-g)" style={{ opacity: 0 }} />
          </g>
        </svg>
        <p ref={r.tag} className="lore__tagline">
          {words.map((w, i) => (
            <span key={i} className="w" style={{ "--i": i, "--n": words.length } as CSSProperties}>{w}{i < words.length - 1 ? " " : ""}</span>
          ))}
        </p>
        <div ref={r.site} className="lore__site">
          <h2 id="h-lore" className="t-h2">{h.lore.h2}</h2>
          <p className="measure body-text">{h.lore.body}</p>
          <div className="btn-row">
            <SlitLink to="/how-it-works" className="dl-btn dl-btn--primary">{h.lore.primary}</SlitLink>
            <ExtLink href={site.links.github} className="dl-btn dl-btn--secondary">{h.lore.secondary}</ExtLink>
            <button type="button" className="dl-btn dl-btn--ghost" onClick={again}>{h.lore.again}</button>
          </div>
        </div>
      </div>
    </article>
  );
}

/** The hero still: a fallback only (no JS, reduced motion, no WebGL, context loss). A normal visit never renders it. */
function HeroStill() {
  return (
    <div className="hero__still" role="img" aria-label="A packaged chip, lid on; scrolling lifts the lid to expose the die.">
      <span className="hero__img hero__img--closed" />
      <span className="hero__img hero__img--open" />
    </div>
  );
}

function useStill() {
  const [still, setStill] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    const check = () => setStill(!lite && (reducedMotion() || !hasWebGL2() || root.dataset.world === "still"));
    check();
    const mo = new MutationObserver(check);
    mo.observe(root, { attributes: true, attributeFilter: ["data-world"] });
    return () => mo.disconnect();
  }, []);
  return still;
}

export function Home() {
  const still = useStill();
  const [noCanvas, setNoCanvas] = useState(false); // (lite; set after hydration, which matches the prerendered page)
  useEffect(() => setNoCanvas(lite), []);
  useChapterObserver(ids);
  const { cover } = useSlit();
  const f = useFilm();
  const [trailerOn, setTrailerOn] = useState(false);
  useEffect(() => setTrailerOn(world.trailer), []);
  const toT = (t: number) => (e: MouseEvent) => {
    if (!f.film || !world.scrollToT) return;
    e.preventDefault();
    world.scrollToT(t);
  };

  // marks the text as up (WorldHost starts the 3D from this)
  useEffect(() => document.documentElement.classList.add("hero-in"), []);

  return (
    <div className="home">
      <section className="film" ref={f.track} style={{ "--film-len": FILM_LEN } as CSSProperties}>
        <div className="film__pin" ref={f.pin}>
          <article id="chip" className="beat beat--hero" aria-labelledby="h1">
            <div className="chapter__in hero">
              <div className="hero__text">
                <Pill status="dev">{h.chip.pill}</Pill>
                <h1 id="h1" className="t-display hero__h1">
                  <Words text={h.chip.h1} />
                </h1>
                <p className="tagline">{h.chip.tagline}</p>
                <p className="t-body-lg muted measure">{h.chip.body}</p>
                <div className="btn-row">
                  <SlitLink to="/how-it-works" className="dl-btn dl-btn--primary">{h.chip.primary}</SlitLink>
                  <ExtLink href={site.links.github} className="dl-btn dl-btn--secondary">{h.chip.secondary}</ExtLink>
                </div>
                <a href="#storm" className="cue dl-label" onClick={toT(CHAPTER_T[1] + 0.03)}>
                  <ArrowDown size={16} strokeWidth={1.5} aria-hidden /> {h.chip.cue}
                </a>
              </div>
              <div className="hero__stage" data-stage>
                {still ? <HeroStill /> : <noscript><HeroStill /></noscript>}
              </div>
            </div>
          </article>

          <article id="storm" className="beat" aria-labelledby="h-storm">
            <div className="chapter__in">
              <Label>02 · {h.storm.legend}</Label>
              <h2 id="h-storm" className="t-h1 beat__h">
                <Words text={h.storm.h2} />
              </h2>
              <p className="measure body-text reveal">{h.storm.body}</p>
              {!noCanvas && (
                <div className="static-only">
                  <StormTrails />
                </div>
              )}
              <p className="dl-label reveal film-only">{h.storm.synthetic}</p>
            </div>
          </article>

          <article id="cluster" className="beat" aria-labelledby="h-cluster">
            <div className="chapter__in">
              <Label>03 · {h.storm.synthetic}</Label>
              <h2 id="h-cluster" className="t-h1 beat__h">
                <Words text={h.cluster.h2} />
              </h2>
              <p className="measure body-text reveal">{h.cluster.body}</p>
              <table className="data-table static-only-visual">
                <thead>
                  <tr>{h.cluster.head.map((t) => <th key={t} scope="col" className="dl-label">{t}</th>)}</tr>
                </thead>
                <tbody>
                  {h.cluster.rows.map((r) => (
                    <tr key={r.n} className={r.n === 1 ? "is-hl" : "is-dim"}>
                      <td>{r.n}</td>
                      <td>{r.sig}</td>
                      <td className="num">{r.tests}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>

          <article id="via-drop" className="beat beat--wide" aria-labelledby="h-via">
            <div className="chapter__in">
              <Label>04 · {h.storm.synthetic}</Label>
              <h2 id="h-via" className="t-h1 beat__h">
                <Words text={h.viaDrop.h2} />
              </h2>
              <p className="measure body-text reveal">{h.viaDrop.body}</p>
              <div className="two reveal reveal--late">
                <ul className="evidence dl-log" aria-label="Evidence">
                  {h.viaDrop.evidence.map((e) => <li key={e} className="dl-log__row evidence__row"><span>{e}</span></li>)}
                </ul>
                <div className="dl-code">
                  <div className="dl-code__head"><Label>{h.viaDrop.codeFile}</Label><Label>{h.viaDrop.proposed}</Label></div>
                  <pre aria-label="Proposed change"><code>
                    {h.viaDrop.code.map((l, i) => (
                      <span key={i} className={`codeline codeline--${l.kind}`}>
                        <span className="codeline__n">{l.n}</span>
                        <span className="codeline__s">{l.kind === "del" ? "−" : l.kind === "add" ? "+" : " "}</span>
                        {l.text}
                        {"\n"}
                      </span>
                    ))}
                  </code></pre>
                </div>
              </div>
            </div>
          </article>

          <article id="prove" className="beat" aria-labelledby="h-prove" data-pass="false">
            <div className="chapter__in">
              <Label>05 · {h.storm.synthetic}</Label>
              <h2 id="h-prove" className="t-h1 beat__h">
                <Words text={h.prove.h2} />
              </h2>
              <p className="measure body-text reveal">{h.prove.body}</p>
              <div className="runs reveal" role="img" aria-label={h.prove.status}>
                {Array.from({ length: 6 }, (_, i) => (
                  <span key={i} className="runs__t" data-state="pass" ref={(el) => {
                    if (el) f.runs.current[i] = el;
                  }}>
                    <Check size={16} strokeWidth={1.5} aria-hidden />
                  </span>
                ))}
                <span className="dl-label runs__s">{h.prove.status}</span>
              </div>
              <div className="dl-code reveal reveal--late prove__code">
                <div className="dl-code__head">
                  <Label>{h.viaDrop.codeFile}</Label>
                  <span className="dl-label prove__label prove__label--pending">{h.viaDrop.proposed}</span>
                  <span className="dl-label pass prove__label prove__label--pass">✓ {h.prove.fixed}</span>
                </div>
                <pre><code><span className="codeline codeline--add prove__line"><span className="codeline__n">42</span><span className="codeline__s">+</span>{h.viaDrop.code[2].text}{"\n"}</span></code></pre>
              </div>
            </div>
          </article>

          <Lore driver={f.lore} again={() => cover(() => scrollToY(0, true))} />
          {trailerOn && (
            <Suspense fallback={null}>
              <TrailerOverlay line={h.lore.final} />
            </Suspense>
          )}
          {f.film && <ClusterLabels />}
        </div>
      </section>

    </div>
  );
}
export default Home;
