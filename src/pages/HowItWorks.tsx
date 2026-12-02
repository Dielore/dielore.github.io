// How it works, in the film language: a hero with the agent loop, the pinned agentic build (scroll-scrubbed), the
// waveform viewer, the terminal typed by scroll, and delivery rows that deposit in. Depth from a parallax netlist
// backdrop. Static (reduced motion / no JS): every scene shows its finished state, stacked.
import { useRef, type CSSProperties } from "react";
import how from "../../content/pages/how.json"; // this page's copy ships with the page, not the shared entry
import { Label, Pill } from "../ui/bits";
import { AgentBuild, type AgentBuildHandle } from "../viz/AgentBuild";
import { WaveScope } from "../viz/WaveScope";
import { PageDepth, usePageFilm, useReveals, useScene } from "../pagefilm";

const w = how;
const TERM = w.terminal.lines.join("\n");

/** The loop: five agents on a ring; a single pulse walks it, slowly (ambient). */
function Loop() {
  const r = 120, names = w.steps.map((s) => s.name);
  return (
    <svg className="loop" viewBox="-180 -160 360 320" role="img" aria-label={`The loop: ${names.join(", ")}, then back to triage.`}>
      <circle r={r} fill="none" stroke="var(--line-200)" />
      <circle className="loop__pulse" r={r} fill="none" stroke="var(--text-primary)" strokeWidth="1.5" pathLength={100} strokeDasharray="6 94" />
      {names.map((n, i) => {
        const a = -Math.PI / 2 + (i / names.length) * Math.PI * 2, x = Math.cos(a) * r, y = Math.sin(a) * r;
        const right = Math.cos(a) > 0.2, left = Math.cos(a) < -0.2;
        return (
          <g key={n} className="loop__node" style={{ "--i": i } as CSSProperties}>
            <rect x={x - 4} y={y - 4} width={8} height={8} fill="#000" stroke="var(--text-primary)" />
            <text x={x + (right ? 14 : left ? -14 : 0)} y={y + (right || left ? 4 : y < 0 ? -14 : 22)} textAnchor={right ? "start" : left ? "end" : "middle"} className="loop__t">{String(i + 1).padStart(2, "0")} {n}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function HowItWorks() {
  usePageFilm();
  useReveals();
  const build = useRef<HTMLElement>(null), ab = useRef<AgentBuildHandle>(null), steps = useRef<HTMLOListElement>(null);
  useScene(build, (p) => {
    ab.current?.update(p);
    const i = Math.max(0, Math.min(4, Math.floor(p * 5 - 1e-6)));
    steps.current?.querySelectorAll("li").forEach((li, k) => (li.dataset.state = k < i || p >= 0.999 ? "done" : k === i ? "on" : "off"));
  });
  const term = useRef<HTMLElement>(null), termText = useRef<HTMLSpanElement>(null);
  useScene(term, (p) => {
    if (termText.current) termText.current.textContent = TERM.slice(0, Math.round(TERM.length * Math.min(1, p * 1.15)));
  });

  return (
    <div className="page pf">
      <PageDepth motif="netlist" />
      <header className="pf-hero">
        <div className="pf-hero__text">
          <Pill status="dev">{w.pill}</Pill>
          <h1 className="t-display">{w.h1}</h1>
          <p className="t-body-lg muted measure">{w.body}</p>
          <p className="dl-label cue">SCROLL TO WATCH THE AGENTS WORK</p>
        </div>
        <div className="pf-hero__art"><Loop /></div>
      </header>

      <section ref={build} className="pf-scene" style={{ "--len": 5 } as CSSProperties} aria-label={w.buildLabel}>
        <div className="pf-scene__frame build">
          <div className="row-between"><Label>{w.buildLabel}</Label><Label>ILLUSTRATIVE · SYNTHETIC EXAMPLE · 1 MARK ≈ 20 FAILING TESTS</Label></div>
          <div className="two two--build">
            <AgentBuild ref={ab} />
            <ol className="steps" ref={steps}>
              {w.steps.map((s, i) => (
                <li key={s.name} className="steps__i" data-state="done">
                  <span className="dl-label steps__n">{String(i + 1).padStart(2, "0")}</span>
                  <div>
                    <code className="steps__name">{s.name}</code>
                    <p className="body-text">{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section className="block" aria-label={w.waveform.label}>
        <div className="row-between" data-reveal><Label>{w.waveform.label}</Label><Label>{w.waveform.synthetic}</Label></div>
        <div data-reveal className="draw">
          <WaveScope note={w.waveform.note.replaceAll("`", "")} noteHead={w.waveform.noteHead} />
        </div>
      </section>

      <section ref={term} className="pf-scene pf-scene--short" style={{ "--len": 2.2 } as CSSProperties} aria-label={w.terminal.label}>
        <div className="pf-scene__frame">
          <div className="dl-code term">
            <div className="dl-code__head"><Label>{w.terminal.label}</Label><Label>{w.terminal.caption}</Label></div>
            <pre><code><span className="sr-only">{TERM}</span><span ref={termText} aria-hidden="true">{TERM}</span><span className="term__cursor" aria-hidden="true" /></code></pre>
          </div>
        </div>
      </section>

      <section className="block" aria-labelledby="delivery">
        <h2 id="delivery" className="t-h2">{w.delivery.h2}</h2>
        <ul className="rows">
          {w.delivery.rows.map((r) => (
            <li key={r.text} className="rows__i" data-reveal>
              <span>{r.text}</span>
              <Pill status={r.status as "dev" | "planned"}>{r.status === "dev" ? "IN DEVELOPMENT" : "PLANNED"}</Pill>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
export default HowItWorks;
