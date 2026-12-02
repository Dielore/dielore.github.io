// How it works · the waveform viewer (synthetic). The trace draws itself as it enters (stroke draw-on, driven by the
// page film's --r); drag the time cursor or use ←/→ to step clock edges. At the failing edge (1,204 ns) the viewer
// highlights wr_en=1 & full=1 and the wrap of count, and the agent's note lights up.
import { useState, type KeyboardEvent, type PointerEvent } from "react";

const T0 = 1124, CYC = 10, N = 16, LX = 120, PX = 36, ROW = 30;
const mono = { fontFamily: "var(--font-mono)", fontSize: 11 } as const;
const hex = (v: number) => v.toString(16).toUpperCase();
const count = (i: number) => (8 + i) % 16;
type Sig = { name: string; kind: "clk" | "bit" | "bus"; at: (i: number) => number };
const SIGS: Sig[] = [
  { name: "clk", kind: "clk", at: () => 0 },
  { name: "rst_n", kind: "bit", at: () => 1 },
  { name: "wr_en", kind: "bit", at: () => 1 },
  { name: "rd_en", kind: "bit", at: () => 0 },
  { name: "full", kind: "bit", at: (i) => (count(i) === 15 ? 1 : 0) },
  { name: "count[3:0]", kind: "bus", at: count },
  { name: "wr_ptr[3:0]", kind: "bus", at: (i) => (11 + i) % 16 },
  { name: "wr_ok", kind: "bit", at: () => 1 },
];
export const FAIL_I = 8; // 1,204 ns: a write is accepted while full, count wraps F → 0

export function WaveScope({ note, noteHead }: { note: string; noteHead: string }) {
  const [cur, setCur] = useState(FAIL_I); // static / no JS: parked on the failing edge
  const W = LX + N * PX + 10, H = SIGS.length * ROW + 64;
  const x = (i: number) => LX + i * PX;
  const atFail = cur === FAIL_I;
  const fromPointer = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const u = ((e.clientX - r.left) / r.width) * W;
    setCur(Math.max(0, Math.min(N - 1, Math.round((u - LX) / PX))));
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") setCur((c) => Math.min(N - 1, c + 1));
    else if (e.key === "ArrowLeft") setCur((c) => Math.max(0, c - 1));
    else if (e.key === "Home") setCur(0);
    else if (e.key === "End") setCur(N - 1);
    else return;
    e.preventDefault();
  };
  return (
    <div className="two two--wave">
      <figure className="viz wave" data-fail={atFail}>
        <svg
          viewBox={`0 0 ${W} ${H}`} className="viz__svg wave__svg" tabIndex={0} role="slider" aria-label="Time cursor"
          aria-valuemin={T0} aria-valuemax={T0 + (N - 1) * CYC} aria-valuenow={T0 + cur * CYC} aria-valuetext={`${(T0 + cur * CYC).toLocaleString("en-US")} ns${atFail ? ", failing edge" : ""}`}
          onKeyDown={key} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); fromPointer(e); }} onPointerMove={(e) => e.buttons && fromPointer(e)}
        >
          {SIGS.map((s, r) => {
            const y0 = 34 + r * ROW, hi = y0 + 4, lo = y0 + ROW - 10;
            let d = "";
            const buses = [];
            if (s.kind === "clk") for (let i = 0; i < N; i++) d += `${i ? "" : `M${x(i)} ${lo}`}V${hi}H${x(i) + PX / 2}V${lo}H${x(i + 1)}`;
            else if (s.kind === "bit") for (let i = 0; i < N; i++) d += `${i ? `V${s.at(i) ? hi : lo}` : `M${x(0)} ${s.at(i) ? hi : lo}`}H${x(i + 1)}`;
            else {
              const mid = (hi + lo) / 2;
              for (let i = 0; i < N; i++) {
                const a = x(i) + 2, b = x(i + 1) - 2, wrap = s.name.startsWith("count") && i === FAIL_I && atFail;
                buses.push(
                  <g key={i}>
                    <path className="wave__draw" pathLength={1} d={`M${a - 2} ${mid}L${a} ${hi}H${b}L${b + 2} ${mid}L${b} ${lo}H${a}Z`} fill={wrap ? "var(--fail-tint)" : "none"} stroke={wrap ? "var(--fail)" : "var(--text-muted)"} />
                    <text x={(a + b) / 2} y={mid + 4} textAnchor="middle" fill={wrap ? "var(--fail)" : i === cur ? "var(--text-primary)" : "var(--text-muted)"} style={mono}>{hex(s.at(i))}</text>
                  </g>,
                );
              }
            }
            const warn = atFail && (s.name === "full" || s.name === "wr_en");
            return (
              <g key={s.name}>
                <text x={0} y={y0 + ROW / 2 + 2} fill={warn ? "var(--fail)" : "var(--text-muted)"} style={mono}>{s.name}</text>
                {d && <path className="wave__draw" pathLength={1} d={d} fill="none" stroke={warn ? "var(--text-primary)" : "var(--text-muted)"} />}
                {buses}
                <text x={x(cur) + PX / 2} y={y0 + ROW / 2 + 2} textAnchor="middle" fill="var(--text-primary)" style={{ ...mono, fontSize: 10 }} className="wave__val">
                  {s.kind === "bus" ? "" : s.kind === "clk" ? "" : s.at(cur)}
                </text>
              </g>
            );
          })}
          <path d={`M${x(FAIL_I)} 22V${SIGS.length * ROW + 36}`} stroke="var(--fail)" strokeDasharray="2 3" />
          <text x={x(FAIL_I) + 6} y={14} fill="var(--fail)" style={mono}>✕ 1,204 ns</text>
          {/* the time cursor */}
          <g className="wave__cursor" style={{ transform: `translateX(${x(cur) - x(FAIL_I)}px)` }}>
            <path d={`M${x(FAIL_I)} 24V${SIGS.length * ROW + 40}`} stroke="var(--text-primary)" />
            <rect x={x(FAIL_I) - 34} y={SIGS.length * ROW + 42} width={68} height={16} rx={2} fill="var(--surface-inverse)" />
          </g>
          <text x={x(cur)} y={SIGS.length * ROW + 54} textAnchor="middle" fill="var(--surface-100)" style={mono}>{(T0 + cur * CYC).toLocaleString("en-US")} ns</text>
        </svg>
        <figcaption className="viz__bar dl-label">
          <span>DRAG OR ← → · {atFail ? "FAILING EDGE · WR_EN=1 & FULL=1 · COUNT F → 0" : "STEP TO 1,204 NS"}</span>
          <span>SYNTHETIC EXAMPLE</span>
        </figcaption>
      </figure>
      <div className={`dl-card wave__note ${atFail ? "is-on" : ""}`} aria-live="polite">
        <span className="dl-label">{noteHead}</span>
        <p className="dl-card__body">{atFail ? note : "Step the cursor to the failing edge to see the agent's note."}</p>
      </div>
    </div>
  );
}
