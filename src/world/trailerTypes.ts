// The shapes of the teaser trailer's state (?trailer, a recording mode). The trailer itself is not part of
// this site: World and Home load it only where its sources are present (import.meta.glob), so the site builds and
// runs without it.
import type { Mesh, PerspectiveCamera } from "three";
import type { FinaleState } from "./finale";

/** Trailer-only extensions of the finale state (logo3d.ts and the Lore overlay read them when present). */
export type TrailerFinale = FinaleState & {
  /** one reflection sweeping the face: the key light travels across, 0 → 1 */
  sweep?: number;
  /** the chamfer cut edge after the blade: visibility, red (the failure) and copper (the knowledge) */
  edge?: number;
  edgeRed?: number;
  edgeCopper?: number;
  /** the debug-path blade in white (quieter) instead of fail red */
  quietDebug?: boolean;
  /** the 2D lockup's opacity (shot 7 fades it to black), and a light crossing the wordmark (0 → 1) */
  lockup?: number;
  wordLight?: number;
  /** the phone cut only (?push): a push-in on the chamfer corner for the cut, 0 → 1 */
  push?: number;
};

export type TrailerState = {
  T: number;
  shot: number;
  /** shot 1: the line of light (head position 0 → 1 across the frame) */
  line: { head: number; alpha: number };
  /** shots 2–3 (and the backdrop of shot 4): the metal stack, its camera and its light */
  stack: StackState;
  /** the one mono label (`M3`) as we pass Metal3 */
  label: number;
  /** shots 4–7: the logo (3D, then the master SVG) */
  fin: TrailerFinale | null;
  /** shots 7–8: the line and "Coming soon.", the 1.5% scale-in, the last fade to black */
  tagline: number;
  scale: number;
  soon: number;
  black: number;
};

export type StackState = {
  on: number;
  /** each layer's top (µm), exploded: the top layer stays put, the ones beneath drop away */
  y: number[];
  /** the camera (µm): it looks at `target` from azimuth/elevation (degrees) at `dist` */
  cam: { az: number; el: number; dist: number; target: [number, number, number]; roll: number };
  /** the sheet of light: z (µm), width (µm), gain, how many layers it reaches; the line's gradient (0..1) */
  band: [number, number, number, number];
  grad: number;
  /** ambient, revealed (behind the sheet), and a lamp at the camera: its gain and falloff distance (µm) */
  light: [number, number, number, number];
  /** the lens: focus distance (µm) and aperture (relative to the focus distance; 0 = all sharp) */
  focus: number;
  aper: number;
  /** layers thin out as the camera comes within this distance (µm) */
  near: number;
  /** how much the sheet scatters off the top surface: the line itself at the hand-off, fading as it lands */
  scatter: number;
  /** the sheet's soft halo, relative to its core */
  halo: number;
  /** how much the camera lamp is a soft cone down the view axis (0 = all round) */
  cone: number;
  /** the failure point at the gate: on, and red (0) → white (1) */
  pointOn: number;
  point: number;
};

/** The metal stack's per-frame inputs. */
export type StackUniforms = {
  y: number[];
  half: number;
  band: [number, number, number, number];
  light: [number, number, number, number];
  grad: [number, number, number];
  lens: [number, number];
  near: number;
  scatter: number;
  halo: number;
  cone: number;
  dot: [number, number, number];
  dotCol: [number, number, number];
};

/** What the stack's createStack() returns. */
export type TrailerStack = { mesh: Mesh; update(fade: number, cam: PerspectiveCamera, pixAng: number, s: StackUniforms): void };
