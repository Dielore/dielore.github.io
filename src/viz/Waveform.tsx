// Static waveform of the synthetic FIFO bug around the failing edge (1,204 ns). Interactive version arrives in stage (e).
// Trace: 10 ns clock, writes every cycle, no reads. count reaches 4'hF at 1,194 ns (full=1); at 1,204 ns a write is
// accepted while full and count wraps to 4'h0 — the bug in fifo.sv:42.
const T0 = 1124;
const CYC = 10;
const N = 16;
const LX = 120;
const PX = 36; // px per cycle
const ROW = 30;
const mono = { fontFamily: "var(--font-mono)", fontSize: 11 } as const;
const hex = (v: number) => v.toString(16).toUpperCase();

type Sig = { name: string; kind: "clk" | "bit" | "bus"; at: (i: number) => number };
const count = (i: number) => (8 + i) % 16;
const sigs: Sig[] = [
  { name: "clk", kind: "clk", at: () => 0 },
  { name: "rst_n", kind: "bit", at: () => 1 },
  { name: "wr_en", kind: "bit", at: () => 1 },
  { name: "rd_en", kind: "bit", at: () => 0 },
  { name: "full", kind: "bit", at: (i) => (count(i) === 15 ? 1 : 0) },
  { name: "count[3:0]", kind: "bus", at: count },
  { name: "wr_ptr[3:0]", kind: "bus", at: (i) => (11 + i) % 16 },
  { name: "wr_ok", kind: "bit", at: () => 1 },
];
const FAIL_I = 8; // 1,204 ns

export function Waveform() {
  const W = LX + N * PX + 10;
  const H = sigs.length * ROW + 44 + 20;
  const x = (i: number) => LX + i * PX;
  return (
    <figure className="viz">
      <svg viewBox={`0 0 ${W} ${H}`} className="viz__svg" role="img" aria-label="Synthetic waveform: at 1,204 ns wr_en is 1 while full is 1, and count wraps from F to 0.">
        {sigs.map((s, r) => {
          const y0 = 34 + r * ROW;
          const hi = y0 + 4;
          const lo = y0 + ROW - 10;
          let d = "";
          const els = [];
          if (s.kind === "clk") {
            for (let i = 0; i < N; i++) d += `${i ? "" : `M${x(i)} ${lo}`}V${hi}H${x(i) + PX / 2}V${lo}H${x(i + 1)}`;
          } else if (s.kind === "bit") {
            for (let i = 0; i < N; i++) {
              const y = s.at(i) ? hi : lo;
              d += i === 0 ? `M${x(0)} ${y}` : `V${y}`;
              d += `H${x(i + 1)}`;
            }
          } else {
            const mid = (hi + lo) / 2;
            for (let i = 0; i < N; i++) {
              const a = x(i) + 2;
              const b = x(i + 1) - 2;
              const wrap = s.name.startsWith("count") && i === FAIL_I;
              els.push(
                <g key={i}>
                  <path d={`M${a - 2} ${mid}L${a} ${hi}H${b}L${b + 2} ${mid}L${b} ${lo}H${a}Z`} fill={wrap ? "var(--fail-tint)" : "none"} stroke={wrap ? "var(--fail)" : "var(--text-muted)"} />
                  <text x={(a + b) / 2} y={mid + 4} textAnchor="middle" fill={wrap ? "var(--fail)" : "var(--text-primary)"} style={mono}>{hex(s.at(i))}</text>
                </g>,
              );
            }
          }
          const warn = s.name === "full" || s.name === "wr_en";
          return (
            <g key={s.name}>
              <text x={0} y={y0 + ROW / 2 + 2} fill={warn ? "var(--text-primary)" : "var(--text-muted)"} style={mono}>{s.name}</text>
              {d && <path d={d} fill="none" stroke={warn ? "var(--text-primary)" : "var(--text-muted)"} />}
              {els}
            </g>
          );
        })}
        <path d={`M${x(FAIL_I)} 18V${sigs.length * ROW + 36}`} stroke="var(--fail)" />
        <text x={x(FAIL_I) + 6} y={12} fill="var(--fail)" style={mono}>✕ 1,204 ns · write accepted while full</text>
        {[0, 4, 8, 12].map((i) => (
          <text key={i} x={x(i)} y={sigs.length * ROW + 54} fill={i === FAIL_I ? "var(--fail)" : "var(--text-subtle)"} style={mono} textAnchor="middle">{(T0 + i * CYC).toLocaleString("en-US")}</text>
        ))}
      </svg>
      <figcaption className="viz__bar dl-label">
        <span>FIFO.SV:42 · WR_OK IGNORES FULL</span>
        <span>SYNTHETIC EXAMPLE</span>
      </figcaption>
    </figure>
  );
}
