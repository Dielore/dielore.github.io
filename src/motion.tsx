// Site-wide motion: heading deposition wipes and typed mono labels.
// Hidden start states apply only under html.js (set inline before first paint), so prerendered text never depends on JS.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "./router";
import { reducedMotion } from "./scroll";
import { lite } from "./lite";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Headings reveal bottom-to-top in two passes (a 1px line, then the full glyph height) when they enter view. */
export function DepositHeadings() {
  const { key } = useLocation();
  useEffect(() => {
    if (lite) return; // headings are simply there (site.css)
    const film = document.documentElement.classList.contains("film-on");
    const els = Array.from(document.querySelectorAll<HTMLElement>("main :is(.t-display, .t-h1, .t-h2, .t-h3):not(.is-in)")).filter((el) => !(film && el.closest(".beat")));
    const io = new IntersectionObserver(
      (entries) => {
        let i = 0;
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const el = e.target as HTMLElement;
          el.style.animationDelay = `${i++ * 60}ms`;
          el.classList.add("is-in");
          io.unobserve(el);
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [key]);
  return null;
}

/** Types text in at 12 ms per character with a block cursor that blinks twice, then hides.
 *  On change, keeps the common prefix and types only the new tail (a terminal tick). */
export function useTyped(text: string, opts: { whenVisible?: boolean } = {}) {
  const ref = useRef<HTMLElement>(null);
  const [shown, setShown] = useState(text);
  const [cursor, setCursor] = useState(false);
  const [started, setStarted] = useState(false);
  const prev = useRef<string | null>(null);

  useIsoLayoutEffect(() => {
    if (lite || reducedMotion()) {
      setShown(text);
      setStarted(true);
      return;
    }
    let timers: number[] = [];
    const run = () => {
      const from = prev.current ?? "";
      let common = 0;
      while (common < from.length && common < text.length && from[common] === text[common]) common++;
      prev.current = text;
      setStarted(true);
      setCursor(true);
      setShown(text.slice(0, common));
      for (let i = common + 1; i <= text.length; i++) timers.push(window.setTimeout(() => setShown(text.slice(0, i)), (i - common) * 12));
      const end = (text.length - common) * 12;
      // blink twice: off, on, off, on, hide
      [1, 2, 3, 4].forEach((n) => timers.push(window.setTimeout(() => setCursor(n % 2 === 0), end + n * 220)));
      timers.push(window.setTimeout(() => setCursor(false), end + 5 * 220));
    };
    let io: IntersectionObserver | null = null;
    if (opts.whenVisible && prev.current === null && ref.current) {
      io = new IntersectionObserver((es) => {
        if (es.some((e) => e.isIntersecting)) {
          io?.disconnect();
          run();
        }
      });
      io.observe(ref.current);
    } else run();
    return () => {
      io?.disconnect();
      timers.forEach(clearTimeout);
      timers = [];
    };
  }, [text]);

  return { ref, shown, cursor, started };
}

export function Typed({ text, className = "", whenVisible = true }: { text: string; className?: string; whenVisible?: boolean }) {
  const { ref, shown, cursor, started } = useTyped(text, { whenVisible });
  return (
    <span ref={ref as React.RefObject<HTMLSpanElement>} className={`typed ${started ? "is-typed" : ""} ${className}`}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">{shown}</span>
      {cursor && <span className="typed__cursor" aria-hidden="true" />}
    </span>
  );
}
