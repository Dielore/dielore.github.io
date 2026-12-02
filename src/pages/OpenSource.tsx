// Open source, in the film language: the three projects on a wafer-edge arc (drag, buttons or ← →), chip-01 as a
// live 3D layer stack that opens with scroll (hover / tab through layers, select one to bring it out, Esc to go
// back), and the milestones drawn in as you scroll. The flat SVG stack is a fallback only (no JS, reduced motion,
// no WebGL): a normal visit never renders it.
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { site } from "../content";
import oss from "../../content/pages/oss.json"; // this page's copy ships with the page, not the shared entry
import { ExtLink } from "../ui/links";
import { Label, Pill, type Status } from "../ui/bits";
import { LayerStack } from "../viz/LayerStack";
import { PageDepth, usePageFilm, useReveals, useScene } from "../pagefilm";
import { reducedMotion } from "../scroll";
import { lite } from "../lite";
import type { StackApi } from "../oss/ChipStack";

const ChipStack = lazy(() => import("../oss/ChipStack"));
const o = oss;
const STEP = 34; // degrees between cards on the wafer edge
const SWATCH: Record<string, string> = { Activ: "var(--layer-1)", GatPoly: "var(--layer-2)", Metal1: "var(--layer-3)", Metal2: "var(--layer-4)", Metal3: "var(--layer-5)" };
const desc = o.stack.desc as Record<string, string>;

function Wafer() {
  const [rot, setRot] = useState(0); // fractional card index under the notch
  const drag = useRef<{ x: number; r: number } | null>(null);
  const n = o.cards.length, snap = (r: number) => Math.max(0, Math.min(n - 1, Math.round(r)));
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest("a, button")) return;
    drag.current = { x: e.clientX, r: rot };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    setRot(Math.max(-0.4, Math.min(n - 0.6, drag.current.r - (e.clientX - drag.current.x) / 260)));
  };
  const up = () => {
    if (!drag.current) return;
    drag.current = null;
    setRot((r) => snap(r));
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") setRot((r) => snap(r + 1));
    else if (e.key === "ArrowLeft") setRot((r) => snap(r - 1));
    else return;
    e.preventDefault();
  };
  const active = snap(rot);
  return (
    <section className="wafer" aria-roledescription="carousel" aria-label="Projects" onKeyDown={key}>
      <div className={`wafer__ring ${drag.current ? "is-drag" : ""}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <svg className="wafer__edge" viewBox="-600 -40 1200 200" aria-hidden="true" style={{ "--rot": `${-rot * STEP * 0.35}deg` } as CSSProperties}>
          <g className="wafer__arc">
            <path d="M-560 120 A 1400 1400 0 0 1 560 120" fill="none" stroke="var(--line-200)" />
            {Array.from({ length: 49 }, (_, i) => {
              const a = ((i - 24) / 24) * 0.42, x = Math.sin(a) * 1400, y = 1400 - Math.cos(a) * 1400 + 0.5;
              return <path key={i} d={`M${x} ${y}l${-Math.sin(a) * (i % 6 ? 6 : 14)} ${Math.cos(a) * (i % 6 ? 6 : 14)}`} stroke="var(--line-200)" transform="translate(0 -1380)" />;
            })}
          </g>
          <path d="M-8 0 L0 10 L8 0" fill="none" stroke="var(--text-primary)" />
        </svg>
        {o.cards.map((c, i) => {
          const a = (i - rot) * STEP;
          return (
            <article key={c.title} className={`dl-card wafer__card ${i === active ? "is-on" : ""}`} style={{ "--a": `${a}deg`, "--d": Math.abs(i - rot) } as CSSProperties} inert={i !== active} aria-roledescription="slide" aria-label={`${i + 1} of ${n}`}>
              <span className="dl-label wafer__n">{String(i + 1).padStart(2, "0")} / {String(n).padStart(2, "0")}</span>
              <h2 className="dl-card__title">{c.title}</h2>
              <p className="dl-card__body">{c.body}</p>
              <div className="dl-card__meta">
                <Pill status={c.status as Status}>{c.pill}</Pill>
                {c.link && <ExtLink href={site.links.github} className="textlink">{c.link}</ExtLink>}
              </div>
            </article>
          );
        })}
      </div>
      <div className="wafer__nav">
        <button type="button" className="dl-btn dl-btn--ghost" aria-label="Previous project" disabled={active === 0} onClick={() => setRot(snap(active - 1))}><ChevronLeft size={16} strokeWidth={1.5} aria-hidden /></button>
        <span className="dl-label">{o.carouselLabel}</span>
        <button type="button" className="dl-btn dl-btn--ghost" aria-label="Next project" disabled={active === n - 1} onClick={() => setRot(snap(active + 1))}><ChevronRight size={16} strokeWidth={1.5} aria-hidden /></button>
      </div>
    </section>
  );
}

function Stack() {
  const scene = useRef<HTMLElement>(null), stage = useRef<HTMLDivElement>(null), labels = useRef<HTMLDivElement>(null);
  const api = useRef<StackApi | null>(null);
  const [load, setLoad] = useState(false), [ready, setReady] = useState(false);
  const [sel, setSel] = useState<number | null>(null), [locked, setLocked] = useState(false);
  const [flat, setFlat] = useState(false);
  const onFail = useCallback(() => setFlat(true), []);
  const still = <div className="stack3d__still"><LayerStack layers={o.chip.layers} /></div>;
  const explode = useRef(0);
  const onReady = useCallback(() => setReady(true), []);
  useScene(scene, (p) => {
    explode.current = Math.min(1, Math.max(0, (p - 0.04) / 0.5));
    api.current?.explode(explode.current);
  });
  // WebGL (never with reduced motion) starts in idle time once the page has opened, so its setup runs while the
  // visitor reads the top of the page, not mid-scroll; text and the page always come first
  useEffect(() => {
    if (lite || reducedMotion() || !("WebGL2RenderingContext" in window)) return setFlat(true);
    const idle = (cb: () => void) => ("requestIdleCallback" in window ? requestIdleCallback(cb, { timeout: 2500 }) : setTimeout(cb, 1200));
    const t = window.setTimeout(() => idle(() => setLoad(true)), 900);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    api.current?.select(sel);
  }, [sel, ready]);
  // labels follow the layers' projected edges every frame while the 3D runs
  useEffect(() => {
    if (!ready) return;
    let raf = 0;
    const tick = () => {
      const pts = api.current?.anchors() ?? [];
      labels.current?.querySelectorAll<HTMLElement>(".stack3d__label").forEach((l, i) => {
        const p = pts[i];
        if (p) l.style.transform = `translate(${p.x.toFixed(1)}px, ${(p.y - 9).toFixed(1)}px)`;
      });
      labels.current?.style.setProperty("--x", String(explode.current));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ready]);
  const hover = (e: PointerEvent<HTMLDivElement>) => {
    if (locked || !api.current || explode.current < 0.3) return;
    const r = stage.current!.getBoundingClientRect();
    setSel(api.current.pick(e.clientX - r.left, e.clientY - r.top));
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") { setLocked(false); setSel(null); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = o.chip.layers.length, next = Math.max(0, Math.min(n - 1, (sel ?? (e.key === "ArrowUp" ? -1 : n)) + (e.key === "ArrowUp" ? 1 : -1)));
      setSel(next);
      labels.current?.querySelectorAll<HTMLElement>(".stack3d__label")[next]?.focus();
    }
  };
  const name = sel !== null ? o.chip.layers[sel] : null;
  return (
    <section ref={scene} className="pf-scene" style={{ "--len": 3.4 } as CSSProperties} aria-label={o.chip.label} onKeyDown={keys}>
      <div className="pf-scene__frame stack3d">
        <div className="stack3d__text">
          <Label>{o.chip.label}</Label>
          <h2 className="t-h1">{o.stack.h2}</h2>
          <p className="body-text muted measure">{o.stack.body}</p>
          <div className="stack3d__panel dl-card" aria-live="polite">
            {name ? (
              <>
                <span className="dl-label stack3d__name"><i style={{ background: SWATCH[name] ?? "var(--text-muted)" }} />{name}</span>
                <p className="dl-card__body">{desc[name]}</p>
                {locked && <button type="button" className="dl-btn dl-btn--ghost" onClick={() => { setLocked(false); setSel(null); }}>{o.stack.back}</button>}
              </>
            ) : (
              <p className="dl-card__body muted">{o.stack.hint}</p>
            )}
          </div>
          <span className="dl-label stack3d__note">{o.stack.note}</span>
        </div>
        <div ref={stage} className={`stack3d__stage ${ready ? "is-live" : ""}`} onPointerMove={hover} onPointerLeave={() => !locked && setSel(null)}>
          {flat ? still : <noscript>{still}</noscript>}
          {load && (
            <Suspense fallback={null}>
              <ChipStack layers={o.chip.layers} onReady={onReady} onFail={onFail} api={api} />
            </Suspense>
          )}
          <div ref={labels} className="stack3d__labels">
            {o.chip.layers.map((l, i) => (
              <button
                key={l} type="button" className={`stack3d__label dl-label ${sel === i ? "is-on" : ""}`} tabIndex={ready ? 0 : -1}
                onFocus={() => !locked && setSel(i)} onMouseEnter={() => !locked && setSel(i)}
                onClick={() => { setSel(i); setLocked((v) => !(v && sel === i)); }}
              >
                <i style={{ background: SWATCH[l] ?? "var(--text-muted)" }} />{l}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function OpenSource() {
  usePageFilm();
  useReveals();
  return (
    <div className="page pf">
      <PageDepth motif="wafer" />
      <header className="page__head pf-head">
        <h1 className="t-display">{o.h1}</h1>
        <p className="t-body-lg muted measure">{o.body}</p>
      </header>
      <Wafer />
      <Stack />
      <section className="block" aria-label={o.timeline.label}>
        <Label>{o.timeline.label}</Label>
        <ol className="timeline">
          {o.timeline.items.map((t) => (
            <li key={t.text} className="timeline__i" data-reveal>
              <span className="timeline__t">{t.text}</span>
              <span className="timeline__d dl-label dl-label--strong">{t.date}</span>
              <Pill status="planned">PLANNED</Pill>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
export default OpenSource;
