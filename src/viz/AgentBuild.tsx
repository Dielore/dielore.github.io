// How it works · the agentic build. One pinned, scroll-scrubbed SVG scene: five white cursors (behaviour, not colour,
// tells them apart) repair the illustrative FIFO / AXI bridge design, one agent per fifth of the scroll:
//   triage      lassos the failure marks into three piles (one per signature)
//   root-cause  walks back from the failing check, net to net, to wr_ok
//   fix         types the two-line diff; the wr_ok box takes the fix
//   prove       taps six test chips: idle → running → ✓ pass
//   remember    rings the fixed module and files it into the index
// update(p) mutates the SVG directly (no React render per scroll frame). Static / reduced motion: the finished state.
import { forwardRef, useImperativeHandle, useRef } from "react";

const mono = { fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.04em" } as const;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const io = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const rnd = (s: number) => { const x = Math.sin(s * 91.7 + 13.1) * 43758.5453; return x - Math.floor(x); };

// failure marks: 43 ≈ 842 / 20 (one mark ≈ 20 failing tests), split like the three signatures (412 / 273 / 157)
const PILES = [
  { n: 21, x: 520, label: "ASSERT fifo_overflow", tests: 412 },
  { n: 14, x: 270, label: "scoreboard mismatch · axi_rdata", tests: 273 },
  { n: 8, x: 40, label: "X-prop on axi_rready", tests: 157 },
];
const MARKS = PILES.flatMap((p, k) =>
  Array.from({ length: p.n }, (_, i) => ({
    k,
    x0: 30 + rnd(k * 50 + i) * 690, y0: 40 + rnd(k * 50 + i + 0.5) * 210, // scattered over the design
    x1: p.x + (i % 7) * 13 + 6, y1: 318 + Math.floor(i / 7) * 13, // stacked in the pile
  })),
);
const TRACE = [[560, 332], [560, 300], [470, 220], [470, 120], [540, 120], [570, 236]] as const; // pile 1 → full → wr_en → wr_ok
const CODE = ["- assign wr_ok = wr_en;", "+ assign wr_ok = wr_en && !full;"];
const CHIP = (i: number) => ({ x: 404 + i * 28, y: 436 });

export type AgentBuildHandle = { update: (p: number) => void };

export const AgentBuild = forwardRef<AgentBuildHandle>(function AgentBuild(_, ref) {
  const root = useRef<SVGSVGElement>(null);
  useImperativeHandle(ref, () => ({
    update(p) {
      const s = root.current;
      if (!s) return;
      const q = (a: string) => s.querySelector(a) as SVGElement;
      const all = (a: string) => Array.from(s.querySelectorAll(a)) as SVGElement[];
      const seg = (i: number) => clamp01((p - i / 5) * 5); // local progress of agent i
      const [tri, rc, fx, pv, rm] = [0, 1, 2, 3, 4].map(seg);
      const active = Math.max(0, Math.min(4, Math.floor(p * 5 - 1e-6)));
      // triage: marks gather into their piles, staggered
      all(".ab-mark").forEach((m, i) => {
        const mk = MARKS[i], u = io(clamp01(tri * 1.4 - (i / MARKS.length) * 0.4));
        m.setAttribute("transform", `translate(${mk.x0 + (mk.x1 - mk.x0) * u} ${mk.y0 + (mk.y1 - mk.y0) * u})`);
      });
      q(".ab-lasso").style.strokeDashoffset = String(1 - clamp01(tri * 1.2));
      q(".ab-lasso").style.opacity = String(tri > 0 && tri < 1 ? 1 : 0);
      all(".ab-pilelabel").forEach((l) => (l.style.opacity = String(clamp01(tri * 3 - 2))));
      // root cause: the trace walks back to wr_ok
      q(".ab-trace").style.strokeDashoffset = String(1 - rc);
      // fix: two lines typed, then the box takes the fix
      all(".ab-code").forEach((t, i) => {
        const u = clamp01(fx * 2.2 - i * 1.1);
        t.textContent = CODE[i].slice(0, Math.round(CODE[i].length * u));
      });
      const fixed = fx >= 1;
      q(".ab-wrok").textContent = fixed ? "wr_ok = wr_en && !full" : "wr_ok = wr_en";
      q(".ab-wrokbox").setAttribute("stroke", fixed ? "var(--text-primary)" : "var(--fail)");
      // prove: six chips run in sequence and pass; then cluster 1 reads 0 failing
      all(".ab-chip").forEach((c, i) => {
        const u = pv * 6 - i;
        c.dataset.state = u >= 1 ? "pass" : u > 0.3 ? "run" : "idle";
      });
      const proven = pv >= 1;
      q(".ab-fail0").textContent = proven ? "✓ ASSERT fifo_overflow" : "✕ ASSERT fifo_overflow";
      q(".ab-fail0").setAttribute("fill", proven ? "var(--pass-text)" : "var(--fail)");
      q(".ab-fail0n").textContent = proven ? "0 failing · 6/6 reruns pass" : "412 failing tests";
      all(".ab-pile0").forEach((m) => (m.style.opacity = String(1 - clamp01(pv * 1.5 - 0.5))));
      // remember: ring the module, file it into the index
      q(".ab-ring").style.strokeDashoffset = String(1 - clamp01(rm * 1.6));
      q(".ab-index").style.opacity = String(clamp01(rm * 2.5 - 1.2));
      // the active agent's cursor
      const cur = [lasso(tri), along(TRACE, rc), [90 + 250 * clamp01(fx * 1.1), 478], chipAt(pv), ringAt(rm)][active] as number[];
      q(".ab-cursor").setAttribute("transform", `translate(${cur[0].toFixed(1)} ${cur[1].toFixed(1)})`);
      q(".ab-cursor text").textContent = ["triage", "root-cause", "fix", "prove", "remember"][active];
      q(".ab-cursor").style.opacity = String(p > 0.002 && p < 0.998 ? 1 : 0);
      s.dataset.agent = String(active);
    },
  }));

  return (
    <svg ref={root} viewBox="0 0 760 520" className="viz__svg ab" role="img" aria-label="Illustrative: five agents repair a broken FIFO and AXI bridge design: failures grouped into three signatures, the root cause traced to wr_ok in fifo.sv line 42, a two-line fix, six reruns passing, and the fix filed into an index.">
      <defs>
        <pattern id="ab-xhatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path className="ab-hatch" d="M0 0V6" stroke="var(--fail)" strokeWidth="1.5" />
        </pattern>
      </defs>
      {/* the design */}
      {[[30, 60, 150, 170, "u_arb"], [250, 40, 180, 210, "u_axi_bridge"], [500, 40, 200, 210, "u_fifo"]].map(([x, y, w, h, n]) => (
        <g key={n as string}>
          <rect x={x as number} y={y as number} width={w as number} height={h as number} rx={2} fill="var(--surface-200)" stroke="var(--line-200)" />
          <text x={(x as number) + 12} y={(y as number) + 22} fill="var(--text-primary)" style={mono}>{n}</text>
        </g>
      ))}
      {/* nets, with signal pulses travelling along them (ambient) */}
      {[["M250 110H180", "axi_rdata", 215, 102], ["M430 120H500", "wr_en", 465, 112], ["M430 170H500", "rd_en", 465, 162], ["M500 220H430", "full", 465, 212]].map(([d, label, lx, ly]) => (
        <g key={label as string}>
          <path id={`ab-net-${label}`} d={d as string} stroke="var(--text-muted)" />
          <text x={lx as number} y={ly as number} textAnchor="middle" fill="var(--text-muted)" style={mono}>{label}</text>
          <circle className="ab-pulse" r="1.8" fill="var(--text-primary)">
            <animateMotion dur="2.4s" repeatCount="indefinite" begin={`${(lx as number) % 7 / 10}s`}>
              <mpath href={`#ab-net-${label}`} />
            </animateMotion>
          </circle>
        </g>
      ))}
      <rect x={180} y={168} width={70} height={10} fill="url(#ab-xhatch)" stroke="var(--fail)" />
      <text x={215} y={160} textAnchor="middle" fill="var(--fail)" style={mono}>axi_rready = X</text>
      <rect className="ab-wrokbox" x={516} y={222} width={170} height={28} rx={2} fill="var(--surface-300)" stroke="var(--text-primary)" />
      <text className="ab-wrok" x={526} y={240} fill="var(--text-primary)" style={mono}>wr_ok = wr_en && !full</text>

      {/* failure labels + piles */}
      <text className="ab-fail0" x={520} y={286} fill="var(--pass-text)" style={mono}>✓ ASSERT fifo_overflow</text>
      <text className="ab-fail0n" x={520} y={302} fill="var(--text-subtle)" style={mono}>0 failing · 6/6 reruns pass</text>
      {PILES.slice(1).map((p) => (
        <g key={p.label} className="ab-pilelabel">
          <text x={p.x} y={286} fill="var(--fail)" style={mono}>✕ {p.label}</text>
          <text x={p.x} y={302} fill="var(--text-subtle)" style={mono}>{p.tests} failing tests</text>
        </g>
      ))}
      {MARKS.map((m, i) => (
        <path key={i} className={`ab-mark ${m.k === 0 ? "ab-pile0" : ""}`} d="M-3 -3L3 3M3 -3L-3 3" stroke="var(--fail)" strokeWidth="1.3" transform={`translate(${m.x1} ${m.y1})`} style={m.k === 0 ? { opacity: 0 } : undefined} />
      ))}
      <ellipse className="ab-lasso" cx={380} cy={150} rx={360} ry={128} fill="none" stroke="var(--text-primary)" strokeDasharray="1" pathLength={1} style={{ strokeDashoffset: 0, opacity: 0 }} />
      <polyline className="ab-trace" points={TRACE.map((p) => p.join(",")).join(" ")} fill="none" stroke="var(--text-primary)" strokeWidth="1.5" strokeDasharray="1" pathLength={1} style={{ strokeDashoffset: 0 }} />
      <rect className="ab-ring" x={490} y={30} width={220} height={282} rx={18} fill="none" stroke="var(--text-primary)" strokeDasharray="1" pathLength={1} style={{ strokeDashoffset: 0 }} />

      {/* the bench: code pane · reruns · index */}
      <g>
        <rect x={20} y={392} width={360} height={104} rx={4} fill="var(--surface-200)" stroke="var(--line-100)" />
        <text x={34} y={414} fill="var(--text-subtle)" style={mono}>FIFO.SV:42 · PROPOSED FIX</text>
        <text className="ab-code" x={34} y={446} fill="var(--fail)" style={{ ...mono, textDecoration: "line-through" }}>{CODE[0]}</text>
        <text className="ab-code" x={34} y={470} fill="var(--text-primary)" style={mono}>{CODE[1]}</text>
      </g>
      <g>
        <text x={400} y={414} fill="var(--text-subtle)" style={mono}>RERUN · 6 TESTS</text>
        {Array.from({ length: 6 }, (_, i) => (
          <g key={i} className="ab-chip" data-state="pass" transform={`translate(${CHIP(i).x} ${CHIP(i).y})`}>
            <rect x={-10} y={-10} width={20} height={20} rx={2} />
            <path d="M-4.5 0.5L-1.5 3.5L4.5 -3.5" fill="none" />
          </g>
        ))}
      </g>
      <g>
        <text x={588} y={414} fill="var(--text-subtle)" style={mono}>INDEX</text>
        <g className="ab-index">
          <rect x={588} y={426} width={152} height={52} rx={2} fill="var(--surface-300)" stroke="var(--line-200)" />
          <text x={598} y={446} fill="var(--text-primary)" style={mono}>u_fifo · fifo.sv:42</text>
          <text x={598} y={464} fill="var(--text-subtle)" style={mono}>write while full</text>
        </g>
      </g>

      {/* the active agent's cursor (all white; behaviour tells them apart) */}
      <g className="ab-cursor" style={{ opacity: 0 }}>
        <path d="M0 0L0 15L4 11L7 18L9.5 17L6.5 10L12 10Z" fill="var(--text-primary)" stroke="#000" strokeWidth="1" />
        <rect x={12} y={16} width={78} height={16} rx={2} fill="#000" stroke="var(--line-200)" />
        <text x={18} y={28} fill="var(--text-primary)" style={{ ...mono, fontSize: 10 }}>triage</text>
      </g>
    </svg>
  );
});

function lasso(u: number) {
  const a = -Math.PI / 2 + u * Math.PI * 2.2;
  return [380 + 360 * Math.cos(a), 150 + 128 * Math.sin(a)];
}
function along(pts: readonly (readonly [number, number])[], u: number) {
  const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  let d = u * lens.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i]) { const t = d / lens[i]; return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t]; }
    d -= lens[i];
  }
  return [...pts[pts.length - 1]];
}
function chipAt(u: number) {
  const i = Math.min(5, Math.floor(u * 6)), c = CHIP(i), tap = Math.sin(clamp01(u * 6 - i) * Math.PI);
  return [c.x - 2, c.y - 4 + tap * 4];
}
function ringAt(u: number) {
  if (u < 0.62) return along([[490, 30], [710, 30], [710, 312], [490, 312], [490, 30]], u / 0.62);
  return along([[600, 290], [664, 452]], (u - 0.62) / 0.38);
}
