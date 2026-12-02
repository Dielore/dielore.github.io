// Build log, in the film language: the log as a cross-section of deposited layers (one layer per entry, newest on
// top, the next layer an outlined, pending slot: never an invented entry), entries that deposit in as you scroll,
// and what gets logged here. Depth from a parallax strata backdrop.
import type { CSSProperties } from "react";
import { buildlog, site } from "../content";
import log from "../../content/pages/log.json"; // this page's copy ships with the page, not the shared entry
import { ExtLink } from "../ui/links";
import { Label } from "../ui/bits";
import { PageDepth, usePageFilm, useReveals } from "../pagefilm";

const l = log;

/** Isometric slabs: the substrate, one slab per entry (labelled with its date), and the pending layer, dashed. */
function Strata({ labels }: { labels: string[] }) {
  const slab = (y: number, k: number, label: string, kind: "base" | "entry" | "pending") => {
    const top = `M0 ${y} L160 ${y - 84} L320 ${y} L160 ${y + 84} Z`;
    const side = `M0 ${y} V${y + 22} L160 ${y + 106} L320 ${y + 22} V${y} L160 ${y + 84} Z`;
    return (
      <g key={k} className={`strata__slab strata__slab--${kind}`} style={{ "--k": k } as CSSProperties}>
        <path d={side} className="strata__side" />
        <path d={top} className="strata__top" />
        {kind === "entry" && <path d={`M40 ${y} L160 ${y - 63} L280 ${y}`} className="strata__scan" pathLength={1} />}
        <path d={`M320 ${y + 11}H352`} className="strata__lead" />
        <text x={360} y={y + 15} className="strata__t">{label}</text>
      </g>
    );
  };
  const rows = [{ label: "SUBSTRATE", kind: "base" as const }, ...labels.map((label) => ({ label, kind: "entry" as const })), { label: l.pending, kind: "pending" as const }];
  const H = 130 + rows.length * 62;
  return (
    <svg className="strata" viewBox={`-6 ${-30} 600 ${H + 60}`} role="img" aria-label={`Cross-section: ${rows.map((r) => r.label).join(", ")}.`}>
      {rows.map((r, i) => slab(H - 84 - i * 62, i, r.label, r.kind))}
    </svg>
  );
}

export function Log() {
  usePageFilm();
  useReveals();
  const entries = [...buildlog].sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div className="page pf">
      <PageDepth motif="strata" />
      <header className="pf-hero">
        <div className="pf-hero__text">
          <h1 className="t-display">{l.h1}</h1>
          <p className="t-body-lg muted measure">{l.body}</p>
          <ExtLink href={site.links.github} className="dl-btn dl-btn--secondary">{l.follow}</ExtLink>
        </div>
        <figure className="pf-hero__art strata-fig">
          <Strata labels={entries.map((e) => `${e.label.toUpperCase()} · ${e.title.toUpperCase()}`)} />
          <figcaption className="dl-label">{l.stackLabel}</figcaption>
        </figure>
      </header>

      <section className="block" aria-label="Entries">
        <ol className="slabs">
          {entries.length === 0 && <li className="muted">{l.empty}</li>}
          {entries.map((e) => (
            <li key={e.date + e.title} className="slab slab--film" data-reveal>
              <time className="dl-label slab__d" dateTime={e.date}>{e.label}</time>
              <div>
                <h2 className="t-h2">{e.title}</h2>
                <p className="body-text muted">{e.body}</p>
                {e.link && <ExtLink href={e.link} className="textlink">Link</ExtLink>}
              </div>
            </li>
          ))}
          <li className="slab slab--pending" data-reveal aria-label={l.pending}>
            <span className="dl-label slab__d">—</span>
            <span className="dl-label">{l.pending}</span>
          </li>
        </ol>
      </section>

      <section className="block" aria-label={l.tracksLabel}>
        <Label>{l.tracksLabel}</Label>
        <ul className="rows">
          {l.tracks.map((t, i) => (
            <li key={t} className="rows__i" data-reveal>
              <span>{t}</span>
              <span className="dl-label muted">{String(i + 1).padStart(2, "0")}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
export default Log;
