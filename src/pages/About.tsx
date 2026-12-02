// About, in the film language: the founder photo opens through the slit (two shutters part as it rises into view,
// a HUD readout types beside it), credentials deposit row by row, "Why this" arrives sentence by sentence with scroll
// (pinned; the text never moves), and "Let's talk" is one invitation: who you are → the right line, a 20-minute call,
// email or copy the address. Depth from a parallax crop-mark backdrop.
import { useRef, useState, type CSSProperties } from "react";
import { site, mailto } from "../content";
import about from "../../content/pages/about.json"; // this page's copy ships with the page, not the shared entry
import { Label } from "../ui/bits";
import { ExtLink } from "../ui/links";
import { Typed } from "../motion";
import { PageDepth, usePageFilm, useReveals, useScene } from "../pagefilm";

const a = about;
const t = a.talk;
const SENTENCES = a.why.match(/[^.!?]+[.!?]+["”]?\s*/g) ?? [a.why];

function Invite() {
  const [role, setRole] = useState(t.roles[0].id);
  const [copied, setCopied] = useState(false);
  const r = t.roles.find((x) => x.id === role)!;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(site.site.email);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard unavailable: the address is shown in full */
    }
  };
  return (
    <section className="block invite" aria-labelledby="talk" data-reveal>
      <h2 id="talk" className="t-h1">{t.h2}</h2>
      <div className="invite__card dl-card">
        <span className="dl-label">{t.lead}</span>
        <div className="invite__roles" role="radiogroup" aria-label={t.lead}>
          {t.roles.map((x) => (
            <button key={x.id} type="button" role="radio" aria-checked={x.id === role} className={`invite__role ${x.id === role ? "is-on" : ""}`} onClick={() => setRole(x.id)}>
              {x.label}
            </button>
          ))}
        </div>
        <p className="invite__line t-body-lg" aria-live="polite" key={role}>{r.line}</p>
        <div className="btn-row">
          <ExtLink href={t.callUrl} className="dl-btn dl-btn--primary">{t.call}</ExtLink>
          <a className="dl-btn dl-btn--secondary" href={mailto(r.subject)}>{t.email}</a>
          <button type="button" className="dl-btn dl-btn--ghost" onClick={copy}>{copied ? t.copied : t.copy}</button>
        </div>
        <p className="mono-line"><a href={mailto(r.subject)}>{site.site.email}</a></p>
      </div>
    </section>
  );
}

export function About() {
  usePageFilm();
  useReveals();
  const why = useRef<HTMLElement>(null), whyText = useRef<HTMLParagraphElement>(null);
  useScene(why, (p) => whyText.current?.style.setProperty("--wp", String(Math.min(1, p * 1.3))));
  return (
    <div className="page pf">
      <PageDepth motif="frame" />
      <div className="about">
        <figure className="about__photo slitphoto" data-reveal>
          <div className="slitphoto__frame">
            <picture>
              <source type="image/avif" srcSet="/photos/founder-400.avif 400w, /photos/founder-720.avif 720w" sizes="(max-width: 860px) 90vw, 360px" />
              <source type="image/webp" srcSet="/photos/founder-400.webp 400w, /photos/founder-720.webp 720w" sizes="(max-width: 860px) 90vw, 360px" />
              <img src="/photos/founder-720.webp" alt={a.photoAlt} width={720} height={900} />
            </picture>
            <span className="slitphoto__shutter slitphoto__shutter--t" aria-hidden="true" />
            <span className="slitphoto__shutter slitphoto__shutter--b" aria-hidden="true" />
            <span className="slitphoto__line" aria-hidden="true" />
            {["tl", "tr", "bl", "br"].map((c) => <span key={c} className={`slitphoto__crop slitphoto__crop--${c}`} aria-hidden="true" />)}
          </div>
          <figcaption className="dl-label"><Typed text={a.hud} /></figcaption>
        </figure>
        <div className="about__text">
          <Label>{a.role.toUpperCase()}</Label>
          <h1 className="t-h1">{a.h1}</h1>
          <section aria-label={a.credentialsLabel}>
            <Label>{a.credentialsLabel}</Label>
            <ul className="credentials">
              {a.credentials.map((c, i) => <li key={c} data-reveal style={{ "--i": i } as CSSProperties}>{c}</li>)}
            </ul>
          </section>
        </div>
      </div>

      <section ref={why} className="pf-scene why-scene" style={{ "--len": 2.2 } as CSSProperties} aria-label={a.whyLabel}>
        <div className="pf-scene__frame">
          <Label>{a.whyLabel}</Label>
          <p ref={whyText} className="why t-h3">
            {SENTENCES.map((s, i) => (
              <span key={i} className="why__s" style={{ "--i": i, "--n": SENTENCES.length } as CSSProperties}>{s}</span>
            ))}
          </p>
        </div>
      </section>

      <Invite />
    </div>
  );
}
export default About;
