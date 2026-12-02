// Contact, in the film language: a conversational form (one question at a time; each passes its own assertion before
// the next appears; "Next" or Enter moves on, and an empty or invalid answer fails its assertion there) beside the
// live assertion panel. Submit runs the regression (three checks at 120 ms each), then
// opens the visitor's mail app with everything prefilled; the address is shown in full with "Copy email", because
// mailto fails silently on machines without a mail app. Static (no JS): all three fields at once. Nothing is sent
// to a server.
import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { site, mailto } from "../content";
import contact from "../../content/pages/contact.json"; // this page's copy ships with the page, not the shared entry
import { PageDepth, usePageFilm, useReveals } from "../pagefilm";

const c = contact;
type Field = "name" | "email" | "message";
const FIELDS: Field[] = ["name", "email", "message"];
const checks: Record<Field, (v: string) => boolean> = {
  name: (v) => v.trim().length > 0,
  email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()),
  message: (v) => v.trim().length > 20,
};
const label = { idle: "○ IDLE", run: "▸ RUN", pass: "✓ PASS", fail: "✕ FAIL" } as const;

export function Contact() {
  usePageFilm();
  useReveals();
  const [vals, setVals] = useState<Record<Field, string>>({ name: "", email: "", message: "" });
  const [touched, setTouched] = useState<Record<Field, boolean>>({ name: false, email: false, message: false });
  const [step, setStep] = useState(0); // questions revealed so far (film mode); static shows all
  const [running, setRunning] = useState(-1); // regression: index of the check running, 3 = done
  const [status, setStatus] = useState("");
  const [copied, setCopied] = useState(false);
  const refs = { name: useRef<HTMLInputElement>(null), email: useRef<HTMLInputElement>(null), message: useRef<HTMLTextAreaElement>(null) };

  // live: an assertion passes the moment its input is valid; it fails only once the visitor tried to move on
  const live = (f: Field) => (checks[f](vals[f]) ? "pass" : touched[f] ? "fail" : "idle");
  const state = (f: Field, i: number) => (running >= 0 && running <= i ? (running === i ? "run" : "idle") : live(f));
  const set = (f: Field) => (e: { target: { value: string } }) => setVals((v) => ({ ...v, [f]: e.target.value }));
  const advance = (i: number) => {
    const f = FIELDS[i];
    setTouched((t) => ({ ...t, [f]: true }));
    if (checks[f](vals[f]) && i < 2) {
      setStep((s) => Math.max(s, i + 1));
      requestAnimationFrame(() => refs[FIELDS[i + 1]].current?.focus());
    }
  };
  const enter = (i: number) => (e: KeyboardEvent) => {
    if (e.key === "Enter" && FIELDS[i] !== "message") {
      e.preventDefault();
      advance(i);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched({ name: true, email: true, message: true });
    setStep(2);
    const bad = FIELDS.filter((f) => !checks[f](vals[f]));
    if (bad.length) {
      setStatus(`${bad.length} failing`);
      refs[bad[0]].current?.focus();
      return;
    }
    // the regression: each assertion runs (120 ms), then the mail app opens
    setStatus(c.running);
    [0, 1, 2, 3].forEach((k) => setTimeout(() => setRunning(k), k * 120));
    setTimeout(() => {
      setRunning(-1);
      setStatus(c.done);
      window.location.href = mailto(c.subject, `${vals.message}\n\n${vals.name} <${vals.email}>`);
    }, 4 * 120);
  };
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
    <div className="page pf">
      <PageDepth motif="assert" />
      <header className="page__head pf-head">
        <h1 className="t-display">{c.h1}</h1>
        <p className="t-body-lg muted measure">{c.body}</p>
      </header>

      <div className="two two--contact convo" data-step={step} data-all={running >= 0 || status !== "" ? "true" : "false"}>
        <form className="form" onSubmit={submit} noValidate>
          {FIELDS.map((f, i) => {
            const s = live(f);
            return (
              <div className="field convo__q" key={f} data-q={i} data-state={s}>
                <label htmlFor={f} className="convo__prompt t-h3">{c.prompts[f]}</label>
                <span className="dl-label convo__label">{c.fields[f]}</span>
                <div className="convo__in">
                  {f === "message" ? (
                    <textarea id={f} ref={refs.message} rows={5} value={vals[f]} onChange={set(f)} onBlur={() => setTouched((t) => ({ ...t, message: true }))} aria-invalid={s === "fail"} aria-describedby={`${f}-hint`} />
                  ) : (
                    <input id={f} ref={refs[f] as React.RefObject<HTMLInputElement>} type={f === "email" ? "email" : "text"} autoComplete={f} value={vals[f]} onChange={set(f)} onKeyDown={enter(i)} aria-invalid={s === "fail"} aria-describedby={`${f}-hint`} />
                  )}
                  <span className={`convo__mark convo__mark--${s}`} aria-hidden="true">{s === "pass" ? "✓" : s === "fail" ? "✕" : ""}</span>
                </div>
                <span id={`${f}-hint`} className={`dl-label convo__hint convo__hint--${s}`}>{s === "fail" ? c.hints[f] : s === "pass" ? "✓ PASS" : c.hints[f]}</span>
                {f !== "message" && <button type="button" className="dl-btn dl-btn--ghost convo__next" onClick={() => advance(i)}>{c.next}</button>}
              </div>
            );
          })}
          <div className="convo__q convo__send" data-q={2}>
            <div className="btn-row">
              <button type="submit" className="dl-btn dl-btn--primary">{c.submit}</button>
              <button type="button" className="dl-btn dl-btn--secondary" onClick={copy}>{copied ? c.copied : c.copy}</button>
            </div>
            <p className="mono-line"><a href={`mailto:${site.site.email}`}>{site.site.email}</a></p>
            <p className="dl-card__body">{c.privacy}</p>
          </div>
        </form>

        <div className="dl-log assertions" role="group" aria-label={c.assertionsLabel} data-reveal>
          <div className="assertions__head dl-label">{c.assertionsLabel}</div>
          <div aria-live="polite">
            {c.assertions.map((a, i) => {
              const s = state(a.id as Field, i);
              return (
                <div key={a.id} data-q={i} className={`dl-log__row assertions__row assertions__row--${s}`}>
                  <span className="assertions__s">{label[s]}</span>
                  <code>{a.text}</code>
                </div>
              );
            })}
            {status && <div className="dl-log__row assertions__row"><span /><code>{status}</code></div>}
          </div>
        </div>
      </div>
    </div>
  );
}
export default Contact;
