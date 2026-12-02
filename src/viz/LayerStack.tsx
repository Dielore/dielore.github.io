// chip-01 interim visual: an exploded stack of IHP SG13G2 layers, monochrome, named. Not to scale.
const mono = { fontFamily: "var(--font-mono)", fontSize: 11, letterSpacing: "0.04em" } as const;

export function LayerStack({ layers }: { layers: string[] }) {
  const cx = 170;
  const gap = 24;
  const top = 60;
  const H = top + layers.length * gap + 70;
  return (
    <figure className="viz viz--stack">
      <svg viewBox={`0 0 560 ${H}`} className="viz__svg" role="img" aria-label={`Exploded layer stack, bottom to top: ${layers.join(", ")}. Not to scale.`}>
        {layers.map((name, i) => {
          const cy = top + (layers.length - 1 - i) * gap + 30;
          const ring = name === "pad ring";
          const p = (dx: number, dy: number) => `${cx + dx},${cy + dy}`;
          const rh = `${p(-130, 0)} ${p(0, -42)} ${p(130, 0)} ${p(0, 42)}`;
          return (
            <g key={name}>
              <polygon points={rh} fill={ring ? "none" : "var(--surface-200)"} stroke={i === 0 ? "var(--line-200)" : "var(--text-muted)"} strokeWidth={1} />
              {ring && <polygon points={`${p(-100, 0)} ${p(0, -32)} ${p(100, 0)} ${p(0, 32)}`} fill="none" stroke="var(--text-muted)" />}
              <path d={`M${cx + 130} ${cy}H${400}`} stroke="var(--line-100)" />
              <text x={410} y={cy + 4} fill="var(--text-primary)" style={mono}>{name}</text>
            </g>
          );
        })}
      </svg>
      <figcaption className="viz__bar dl-label">
        <span>CHIP-01 · IHP SG13G2 LAYERS</span>
        <span>ILLUSTRATIVE · NOT TO SCALE</span>
      </figcaption>
    </figure>
  );
}
