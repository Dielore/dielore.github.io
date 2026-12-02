// Agentic build interim visual: a static block schematic of the synthetic demo design, broken.
// Failing checks carry ✕ and words; the X-state net uses red hatching (the waveform-viewer convention).
const mono = { fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.04em" } as const;

function Block({ x, y, w, h, name }: { x: number; y: number; w: number; h: number; name: string }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={2} fill="var(--surface-200)" stroke="var(--line-200)" />
      <text x={x + 12} y={y + 22} fill="var(--text-primary)" style={mono}>{name}</text>
    </g>
  );
}
function Net({ x1, x2, y, label, dir }: { x1: number; x2: number; y: number; label: string; dir: 1 | -1 }) {
  const tip = dir === 1 ? x2 : x1;
  return (
    <g>
      <path d={`M${x1} ${y}H${x2}`} stroke="var(--text-muted)" />
      <path d={`M${tip - 5 * dir} ${y - 3}L${tip} ${y}L${tip - 5 * dir} ${y + 3}`} stroke="var(--text-muted)" fill="none" />
      <text x={(x1 + x2) / 2} y={y - 6} textAnchor="middle" fill="var(--text-muted)" style={mono}>{label}</text>
    </g>
  );
}
function Fail({ x, y, text, tests }: { x: number; y: number; text: string; tests: number }) {
  return (
    <g>
      <text x={x} y={y} fill="var(--fail)" style={mono}>✕ {text}</text>
      <text x={x} y={y + 16} fill="var(--text-subtle)" style={mono}>{tests} failing tests</text>
    </g>
  );
}

export function Schematic() {
  return (
    <figure className="viz">
      <svg viewBox="0 0 720 380" className="viz__svg" role="img" aria-label="Illustrative block schematic: arbiter, AXI bridge and FIFO, with three failing checks marked.">
        <defs>
          <pattern id="xhatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <path d="M0 0V6" stroke="var(--fail)" strokeWidth="1.5" />
          </pattern>
        </defs>
        <Block x={30} y={100} w={140} h={150} name="u_arb" />
        <Block x={250} y={70} w={180} h={220} name="u_axi_bridge" />
        <Block x={510} y={70} w={180} h={220} name="u_fifo" />

        <Net x1={170} x2={250} y={150} label="axi_rdata" dir={-1} />
        <rect x={170} y={204} width={80} height={10} fill="url(#xhatch)" stroke="var(--fail)" />
        <text x={210} y={196} textAnchor="middle" fill="var(--fail)" style={mono}>axi_rready = X</text>

        <Net x1={430} x2={510} y={120} label="wr_en" dir={1} />
        <Net x1={430} x2={510} y={170} label="rd_en" dir={1} />
        <Net x1={430} x2={510} y={220} label="full" dir={-1} />

        <rect x={526} y={240} width={148} height={30} rx={2} fill="var(--surface-300)" stroke="var(--fail)" />
        <text x={536} y={259} fill="var(--text-primary)" style={mono}>wr_ok = wr_en</text>

        <Fail x={510} y={318} text="ASSERT fifo_overflow" tests={412} />
        <Fail x={250} y={318} text="scoreboard mismatch · axi_rdata" tests={273} />
        <Fail x={30} y={318} text="X-prop on axi_rready" tests={157} />
      </svg>
      <figcaption className="viz__bar dl-label">
        <span>BROKEN STATE · BEFORE THE AGENTS RUN</span>
        <span>ILLUSTRATIVE · SYNTHETIC EXAMPLE</span>
      </figcaption>
    </figure>
  );
}
