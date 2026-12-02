// 404 in the film language: a die seal ring (a plain square ring, never the logo) draws itself in, one segment
// missing, the gap marked in fail red; the failed assertion types out; one way back. Depth from a seal-ring backdrop.
import { useEffect, useState } from "react";
import { site } from "../content";
import { SlitLink } from "../ui/links";
import { Typed } from "../motion";
import { PageDepth, usePageFilm } from "../pagefilm";

export function NotFound() {
  usePageFilm();
  const [path, setPath] = useState("/requested-path");
  useEffect(() => {
    const p = window.location.pathname;
    if (p !== "/404" && p !== "/404/" && p !== "/404.html") setPath(p);
  }, []);
  return (
    <div className="page nf pf">
      <PageDepth motif="seal" />
      <svg viewBox="0 0 200 200" className="nf__ring" role="img" aria-label="A die seal ring with one segment missing">
        <g fill="none" strokeLinecap="square">
          {/* outer and inner seal ring, both broken on the right */}
          <path className="nf__draw" pathLength={1} d="M100 20H180V88M180 112V180H20V20H100" stroke="var(--text-primary)" strokeWidth="2" />
          <path className="nf__draw nf__draw--2" pathLength={1} d="M100 30H170V88M170 112V170H30V30H100" stroke="var(--line-200)" strokeWidth="1" />
          <path className="nf__draw nf__draw--3" pathLength={1} d="M60 60H140V140H60Z" stroke="var(--line-100)" strokeWidth="1" />
          {/* the missing segment */}
          <path className="nf__gap" d="M168 88H182M168 112H182" stroke="var(--fail)" strokeWidth="1.5" />
          <text x="186" y="104" className="nf__gapt">✕</text>
        </g>
      </svg>
      <h1 className="t-h1">{site.notFound.h1}</h1>
      <p className="mono-line nf__assert"><code><Typed text={`ASSERT route_exists FAILED @ ${path}`} /></code></p>
      <SlitLink to="/" className="dl-btn dl-btn--primary">{site.notFound.button}</SlitLink>
    </div>
  );
}
export default NotFound;
