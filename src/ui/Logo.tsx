// The official files only, untouched: white on dark grounds (every Dielore ground is dark in Brand v1.1).
// `height` is the symbol's height. The file's box is 122 units tall for a 120-unit symbol (the round letters overshoot
// the baseline by 1.75, as type does), so the image is that much taller, and gives the overshoot back to the layout.
export function Lockup({ height, width, alt = "" }: { height: number; width: number; alt?: string }) {
  const h = (height * 122) / 120;
  return <img className="lockup" src="/brand/dielore-lockup-white.svg" alt={alt} height={Math.round(h)} width={width} style={{ height: h, marginBottom: height - h }} />;
}
export function Symbol({ size, alt, className }: { size: number; alt: string; className?: string }) {
  return <img className={className} src="/brand/dielore-symbol-white.svg" alt={alt} width={size} height={size} />;
}
