// Brand v1.1 · Deep Silicon: true black, one precise softbox and a hard rim. Colour comes only from the silicon.
export type Look = {
  hdr: string;
  envIntensity: number;
  envTint: [number, number, number]; // multiplies the HDR at load (linear)
  envRotation: number; // radians around Y
  exposure: number;
  key: { color: string; intensity: number; pos: [number, number, number]; size: [number, number] };
  rim: { color: string; intensity: number; pos: [number, number, number]; size: [number, number] };
  fill: { color: string; intensity: number };
  ceramic: { color: string; roughness: number; clearcoat: number };
  shadow: number; // contact shadow opacity
  grain: number;
  dof: number; // max circle of confusion, CSS px
  iridescence: number;
  rimLight: number; // liquid lens meniscus highlight
};

export const LOOK: Look = {
  hdr: "/hdr/studio_small_09-1k.hdr",
  envIntensity: 0.55,
  envTint: [1, 1, 1],
  envRotation: 0.2,
  exposure: 1.05,
  key: { color: "#ffffff", intensity: 8, pos: [-10, 28, 10], size: [12, 8] },
  rim: { color: "#ffffff", intensity: 9, pos: [18, 5, -14], size: [30, 1.5] },
  fill: { color: "#ffffff", intensity: 0 },
  ceramic: { color: "#0b0b0c", roughness: 0.3, clearcoat: 0.7 },
  shadow: 0.8,
  grain: 0.035,
  dof: 6,
  iridescence: 1,
  rimLight: 0.35,
};
