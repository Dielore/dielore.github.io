// The finale's 3D symbol (Brand v1.1 exception 3): the exact master geometry (logoGeo.ts) extruded, never redrawn.
// Coordinates: symbol units, centred on the symbol (SVG (60, 60) → origin), y up, front face at z = +DEPTH / 2.
// Each ring is built three ways (uncut, after the chamfer cut, after the debug-path cut); the pieces cut away are
// separate meshes, so after both cuts what remains is exactly the master symbol.
import {
  BoxGeometry,
  CircleGeometry,
  RingGeometry,
  Color,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  MathUtils,
  LinearSRGBColorSpace,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  PlaneGeometry,
  RectAreaLight,
  Shape,
  Path,
  Vector2,
  type Object3D,
} from "three";
import { buildLogo, type Region, type Pt } from "./logoGeo";
import { RING_RISE, type FinaleState } from "./finale";

/** Optional fields the trailer adds; the site never sets them. */
type Extra = { sweep?: number; edge?: number; edgeRed?: number; edgeCopper?: number; quietDebug?: boolean };

export const DEPTH = 9;
const BEVEL = 1.0;
const FAIL = new Color("#F0565B"), COPPER = new Color("#C8793B"), WHITE = new Color("#ffffff");

function shapeOf(r: Region) {
  const v = (p: Pt) => new Vector2(p[0] - 60, 60 - p[1]);
  const s = new Shape(r.outer.map(v));
  for (const h of r.holes) s.holes.push(new Path(h.map(v)));
  return s;
}
function extrude(r: Region, mat: MeshPhysicalMaterial) {
  // the bevel is offset inward, so the silhouette (seen face-on) is exactly the region
  const g = new ExtrudeGeometry(shapeOf(r), { depth: DEPTH - 2 * BEVEL, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: BEVEL, bevelOffset: -BEVEL, bevelSegments: 4, curveSegments: 1 });
  g.translate(0, 0, -DEPTH / 2 + BEVEL);
  return new Mesh(g, mat);
}
const lin = (r: number, g: number, b: number) => new Color().setRGB(r, g, b, LinearSRGBColorSpace);

export function createLogo(masterSvg: string) {
  const L = buildLogo(masterSvg);
  const root = new Group();
  root.visible = false;
  // glossy white enamel: monochrome, no glow. Under raking light the faces sit dark and the bevels glint; face-on,
  // a frontal fill brings it to white for the hand-off to the flat master SVG.
  const mat = new MeshPhysicalMaterial({ color: lin(0.86, 0.86, 0.86), roughness: 0.22, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08 });
  const fading = () => Object.assign(mat.clone(), { transparent: true });

  const rings = L.rings.map((r, i) => {
    const g = new Group();
    const whole = extrude(r.whole, mat), chamfered = extrude(r.chamfered, mat), final = extrude(r.final, mat);
    const gapMat = fading();
    const gap = extrude(r.gap, gapMat);
    g.add(whole, chamfered, final, gap);
    root.add(g);
    // the blade cuts this ring when it passes the gap's left edge
    const gapLeft = Math.min(...r.gap.outer.map((p) => p[0]));
    return { g, whole, chamfered, final, gap, gapMat, gapLeft, outer: i === 0 };
  });
  const chamferMat = fading();
  const chamfer = extrude(L.chamfer, chamferMat);
  rings[0].g.add(chamfer);

  // blades: thin unlit lines in front of the face (no glow: flat colour, crisp, ~1 px)
  const bladeMat = new MeshBasicMaterial({ color: 0xffffff, transparent: true, depthTest: false, side: DoubleSide });
  const redMat = new MeshBasicMaterial({ color: FAIL.clone(), transparent: true, depthTest: false, side: DoubleSide });
  const blade = new Mesh(new PlaneGeometry(1, 1), bladeMat);
  const redBlade = new Mesh(new PlaneGeometry(1, 1), redMat);
  // the red line that stays in the gap (inside the cut, through the full depth)
  const redLineMat = new MeshBasicMaterial({ color: FAIL.clone(), transparent: true });
  const { x: cx, y: cy, h: ch } = L.cut;
  const redLine = new Mesh(new BoxGeometry(1, 1, DEPTH * 0.6), redLineMat);
  // the blade's head: a crisp bright point where it is cutting (flat colour, no glow)
  const head = new Mesh(new CircleGeometry(0.55, 24), bladeMat);
  // the incision beside the blade: a dark groove on the outer side, so the line of light reads on a white face
  const grooveMat = new MeshBasicMaterial({ color: 0x000000, transparent: true, depthTest: false, side: DoubleSide });
  const groove = new Mesh(new PlaneGeometry(1, 1), grooveMat);
  const halo = new Mesh(new RingGeometry(0.55, 1.3, 32), grooveMat);
  groove.renderOrder = halo.renderOrder = 19;
  blade.renderOrder = redBlade.renderOrder = head.renderOrder = 20;
  root.add(groove, halo, blade, head, redBlade, redLine);

  // the chamfer cut, exactly: the master's outer chamfer edge, across the square-cornered solid from its top edge
  // (a) to its left edge (b), in SVG units (logoGeo.ts)
  const cutA = L.chamferCut.a, cutB = L.chamferCut.b;
  const toW = (p: readonly number[]) => new Vector2(p[0] - 60, 60 - p[1]); // SVG → logo space (y up)
  const wA = toW(cutA), wB = toW(cutB);
  const dir = wB.clone().sub(wA).normalize(), cutLen = wA.distanceTo(wB);
  const nrm = new Vector2(L.chamferCut.normal[0], -L.chamferCut.normal[1]); // outward, logo space
  const OVER = 4; // the blade enters and leaves 4 units outside the solid
  // lights of their own: a raking key low on the left (grazes the face, draws every bevel), a hard rim behind
  const key = new RectAreaLight(0xffffff, 0, 140, 60);
  key.position.set(-170, -20, 60);
  key.lookAt(0, 0, 0);
  const rim = new RectAreaLight(0xffffff, 0, 140, 6);
  rim.position.set(80, 120, -100);
  rim.lookAt(0, 0, 0);
  const fill = new RectAreaLight(0xffffff, 0, 300, 300); // frontal, for the face-on hand-off (flat white)
  fill.position.set(0, 0, 260);
  fill.lookAt(0, 0, 0);
  // a hard edge light on the fresh cut face while the piece separates
  const edge = new RectAreaLight(0xffffff, 0, 30, 4);
  const mid = wA.clone().add(wB).multiplyScalar(0.5);
  edge.position.set(mid.x + nrm.x * 40, mid.y + nrm.y * 40, DEPTH / 2 + 18);
  edge.lookAt(mid.x, mid.y, 0);
  root.add(key, rim, fill, edge);

  const place = (o: Object3D, p: number, i: number) => {
    // a ring rises from below and behind, lying back, and turns up into its seat; p slightly overshoots at the lock
    const q = 1 - p;
    o.position.set(0, -130 * q, -36 * q);
    o.rotation.set(1.2 * q, (0.3 - i * 0.18) * q, 0);
  };

  return {
    root,
    /** state from finaleAt(s); `t` hides it outside the finale */
    update(f: FinaleState & Extra, visible: boolean) {
      root.visible = visible && f.handoff < 1; // after the hand-off the master SVG is the logo
      if (!visible) return;
      rings.forEach((r, i) => {
        const ri = f.rings[i];
        place(r.g, ri.p, i);
        r.g.visible = ri.p > 0.001 || f.s > RING_RISE[i][0];
        const bladeX = 130 - 70 * f.cutBlade; // the red blade travels right → left along the cut
        const cut = f.cutBlade > 0 && bladeX <= r.gapLeft;
        const chamferCut = f.chamferBlade >= 1;
        r.whole.visible = !cut && !(r.outer && chamferCut);
        r.chamfered.visible = !cut && r.outer && chamferCut;
        if (!r.outer) r.chamfered.visible = false;
        r.final.visible = cut;
        r.gap.visible = cut && f.cutFall < 1;
        // the cut blocks slide out to the right and drop away
        const fl = f.cutFall;
        r.gap.position.set(10 * Math.sqrt(fl) + 6 * fl, -150 * fl * fl, 4 * fl);
        r.gap.rotation.set(0, 0, -0.9 * fl * fl);
        r.gapMat.opacity = 1 - Math.max(0, (fl - 0.55) / 0.45);
      });
      // the chamfer piece: first it parts along the cut (a gap opens, the cut face catches the edge light), then falls
      const cf = f.chamferFall, part = Math.min(1, cf / 0.3), drop = Math.max(0, (cf - 0.3) / 0.7);
      chamfer.visible = f.chamferBlade >= 1 && cf < 1;
      const off = nrm.clone().multiplyScalar(4 * (1 - Math.pow(1 - part, 3)));
      // (the trailer: it also falls back, away from the lens, so the depth of field takes it out of focus)
      chamfer.position.set(off.x - 3 * drop, off.y - 130 * drop * drop, f.edge !== undefined ? -400 * drop * drop : 2 * drop);
      chamfer.rotation.set(0.5 * drop * drop, 0, 1.0 * drop * drop);
      chamferMat.opacity = 1 - Math.max(0, (drop - 0.5) / 0.5);
      edge.intensity = 40 * Math.sin(Math.min(1, cf / 0.6) * Math.PI) * f.light;

      // the chamfer blade: it travels exactly along the cut line, entering and leaving just outside the solid; behind
      // its bright head the cut edge stays lit until the piece has parted
      const cb = f.chamferBlade, trailOut = f.edge !== undefined ? (cb >= 1 ? f.edge : 1) : 1 - Math.min(1, cf / 0.12);
      // the cut edge: white light while cutting; in the trailer the failure red, then copper, along the fresh edge
      bladeMat.color.setRGB(1, 1, 1);
      if (f.edgeRed !== undefined && cb >= 1) bladeMat.color.copy(WHITE).lerp(FAIL, f.edgeRed).lerp(COPPER, f.edgeCopper ?? 0);
      blade.visible = groove.visible = cb > 0 && trailOut > 0;
      head.visible = halo.visible = cb > 0 && cb < 1;
      if (blade.visible) {
        const from = -OVER, to = -OVER + (cutLen + 2 * OVER) * cb; // distance along the line from A
        const a = wA.clone().addScaledVector(dir, from), b = wA.clone().addScaledVector(dir, to);
        const m = a.clone().add(b).multiplyScalar(0.5);
        blade.position.set(m.x, m.y, DEPTH / 2 + 0.05);
        blade.rotation.set(0, 0, Math.atan2(dir.y, dir.x));
        blade.scale.set(Math.max(0.01, to - from), f.edgeRed !== undefined && cb >= 1 ? 0.6 : 0.3, 1); // the trailer's lit edge reads at 1080p
        bladeMat.opacity = trailOut;
        groove.position.set(m.x + nrm.x * 0.42, m.y + nrm.y * 0.42, DEPTH / 2 + 0.04);
        groove.rotation.copy(blade.rotation);
        groove.scale.set(Math.max(0.01, to - from), 0.55, 1);
        grooveMat.opacity = 0.75 * trailOut;
        head.position.set(b.x, b.y, DEPTH / 2 + 0.06);
        halo.position.set(b.x, b.y, DEPTH / 2 + 0.05);
      }
      // debug-path blade: red, right → left along the cut's centre line
      const rb = f.cutBlade, rOut = Math.max(0, 1 - (f.s - 10.6) / (f.edge !== undefined ? 0.35 : 0.12));
      redBlade.visible = rb > 0 && rOut > 0;
      if (redBlade.visible) {
        const x0 = 130, x1 = 130 - 70 * rb; // SVG x
        redBlade.position.set((x0 + x1) / 2 - 60, 60 - (cy + ch / 2), DEPTH / 2 + 0.4);
        redBlade.scale.set(Math.max(0.01, x0 - x1), 0.5, 1);
        redMat.opacity = rOut * (f.quietDebug ? 0.7 : 1);
        redMat.color.copy(f.quietDebug ? WHITE : FAIL); // the trailer's second cut is quieter: white, not red
      }
      // the line that stays in the gap: red, then copper
      redLine.visible = f.edge !== undefined && f.redLine > 0 && f.handoff < 1; // trailer only
      redLine.position.set((cx + 2 + 120) / 2 - 60, 60 - (cy + ch / 2), 0);
      redLine.scale.set(120 - cx - 2, 0.32, 1);
      redLineMat.color.copy(FAIL).lerp(COPPER, f.copper);
      redLineMat.opacity = f.redLine;

      // light: the raking key and rim come up; each lock pulses the rim briefly; face-on, a soft frontal fill
      const click = Math.max(...f.rings.map((r) => r.click));
      // the room dims around the cut, so the blade is the light in the frame
      const dim = Math.max(0, Math.min(1, (f.s - 6.7) / 0.3)) * Math.max(0, Math.min(1, (8.9 - f.s) / 0.5));
      key.intensity = 16 * f.light * (1 - 0.6 * f.faceOn) * (1 - 0.45 * dim);
      // one soft reflection across the face (trailer): the key travels from the left, past the front, to the right
      if (f.sweep !== undefined) {
        key.position.set(MathUtils.lerp(-170, 150, f.sweep), MathUtils.lerp(-30, 10, f.sweep), MathUtils.lerp(70, 120, Math.sin(f.sweep * Math.PI)));
        key.lookAt(0, 0, 0);
      }
      rim.intensity = (30 + 40 * click) * f.light;
      fill.intensity = 5 * f.faceOn;
    },
  };
}
