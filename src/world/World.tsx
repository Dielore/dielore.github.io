// The persistent WebGL world (lazy chunk): the home film's scene, rendered with plain three.js (named imports, so the
// bundle tree-shakes). Story layer = f(t, time). Interactive layer (parallax spring, liquid lens) adds on top
// and decays to zero. Rendering: scene → multisampled half-float target → one composite pass (post.ts).
// ?rec: no loop; frames are stepped by window.__render.
import { useEffect, useRef } from "react";
import {
  BufferGeometry,
  ClampToEdgeWrapping,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  NearestFilter,
  RGBAFormat,
  UniformsLib,
  UVMapping,
  CatmullRomCurve3,
  Color,
  DoubleSide,
  ExtrudeGeometry,
  FloatType,
  Group,
  HemisphereLight,
  InstancedMesh,
  LinearSRGBColorSpace,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  NeutralToneMapping,
  Object3D,
  Path,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Raycaster,
  RectAreaLight,
  ShaderMaterial,
  Scene,
  Shape,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Texture,
} from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { world, emit, PROBE_OFF_T, snap125 } from "./store";
import { logMagAt, elevationAt, frameTakeAt, frameCenterXAt, targetToClusterAt, sstep, viaDistUm, fallSpeedAt, VIA_LAYERS, lidLiftAt, lidOffAt } from "./film";
import { createDescent } from "./descent";
import { createLogo, DEPTH as LOGO_DEPTH } from "./logo3d";
import { finaleAt, finaleLayout, finaleS, FINALE_T0, SITE_T0 } from "./finale";
import SYMBOL_SVG from "../../design-system/assets/Logos/dielore-symbol-white.svg?raw";
import type { TrailerState, TrailerStack } from "./trailerTypes";
// the teaser (?trailer): its timeline and stack are loaded on demand, only where its sources are present
const TIMELINE = import.meta.glob<{ trailerAt(T: number, push: boolean, portrait: boolean): TrailerState; STACK_HALF: number }>("../../trailer/timeline.ts");
const STACK = import.meta.glob<{ createStack(): TrailerStack }>("../../trailer/stack.ts");
let timeline: Awaited<ReturnType<(typeof TIMELINE)[string]>> | null = null;
const timelineLoad = world.trailer ? Object.values(TIMELINE)[0]().then((m) => (timeline = m)) : null;
const GATE_I = VIA_LAYERS.findIndex((l) => l.name === "GatPoly");
import { createStorm } from "./storm";
import { CLUSTER_POS } from "./stormData";
import { LAYER_RGB } from "./texgen";
import { FluidSim, type Splat } from "./fluid";
import { generateTextures, padPositions, DIE_MM, type WorldTextures } from "./textures";
import { FIRST_TEX } from "./texjob";
import { LOOK, type Look } from "./looks";
import { Post } from "./post";
import { pickTier, type Tier } from "./tiers";

const LENS_DEG = 24; // vertical angle the stage height subtends (a long macro lens)
const LENS_PX = 46; // q4 static lens radius, CSS px
const DROP_UV = 1.25 / DIE_MM; // water-drop radius: 1.25 mm on the die
const easeIO = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeS = (x: number) => x * x * (3 - 2 * x);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const lin = (r: number, g: number, b: number) => new Color().setRGB(r, g, b, LinearSRGBColorSpace);

// ---------- geometry (millimetres; die top at y = 0) ----------
function frameGeo(outer: number, inner: number, depth: number, radius: number, bevel: number) {
  const s = new Shape();
  const o = outer / 2, r = radius;
  s.moveTo(-o + r, -o);
  s.lineTo(o - r, -o); s.quadraticCurveTo(o, -o, o, -o + r);
  s.lineTo(o, o - r); s.quadraticCurveTo(o, o, o - r, o);
  s.lineTo(-o + r, o); s.quadraticCurveTo(-o, o, -o, o - r);
  s.lineTo(-o, -o + r); s.quadraticCurveTo(-o, -o, -o + r, -o);
  const i = inner / 2;
  const hole = new Path();
  hole.moveTo(-i, -i); hole.lineTo(-i, i); hole.lineTo(i, i); hole.lineTo(i, -i); hole.lineTo(-i, -i);
  s.holes.push(hole);
  const g = new ExtrudeGeometry(s, { depth: depth - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 6 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, bevel, 0);
  return g;
}

function leadGeo() {
  // gull-wing centreline (x outward, y up), smoothed, offset to a 0.15 mm strip, extruded 0.3 mm wide
  const c = new CatmullRomCurve3(
    [[7.9, -0.9], [8.35, -0.9], [8.58, -0.98], [8.68, -1.25], [8.72, -1.75], [8.82, -1.99], [9.05, -2.075], [9.75, -2.075]].map(([x, y]) => new Vector3(x, y, 0)),
    false,
    "centripetal",
  );
  const pts = c.getSpacedPoints(48);
  const half = 0.075;
  const left: Vector2[] = [], right: Vector2[] = [];
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const t = new Vector2(b.x - a.x, b.y - a.y).normalize();
    const n = new Vector2(-t.y, t.x);
    left.push(new Vector2(p.x + n.x * half, p.y + n.y * half));
    right.push(new Vector2(p.x - n.x * half, p.y - n.y * half));
  });
  const g = new ExtrudeGeometry(new Shape([...left, ...right.reverse()]), { depth: 0.26, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 });
  g.translate(0, 0, -0.15);
  return g;
}

const GOLD = lin(1.0, 0.766, 0.336);

function buildModel(tx: WorldTextures, look: Look, tier: Tier) {
  const g = new Group();
  const gold = new MeshPhysicalMaterial({ color: GOLD, metalness: 1, roughness: 0.2 });
  const nickel = new MeshPhysicalMaterial({ color: lin(0.66, 0.62, 0.56), metalness: 1, roughness: 0.3, anisotropy: 0.6 });
  const ceramic = new MeshPhysicalMaterial({
    color: look.ceramic.color,
    roughness: look.ceramic.roughness,
    clearcoat: look.ceramic.clearcoat,
    clearcoatRoughness: 0.12,
    normalMap: tx.ceramicNormal,
    normalScale: new Vector2(0.4, 0.4),
  });
  tx.ceramicNormal.repeat.set(6, 6);

  const base = new Mesh(new RoundedBoxGeometry(16, 1.5, 16, 4, 0.22), ceramic);
  base.position.y = -1.05;
  const wall = new Mesh(frameGeo(16, 10.6, 0.9, 0.22, 0.05), ceramic);
  wall.position.y = -0.3;
  const shelf = new Mesh(frameGeo(10.6, 8, 0.4, 0.05, 0.02), ceramic);
  shelf.position.y = -0.3;
  const seal = new Mesh(frameGeo(11.6, 10.6, 0.04, 0.1, 0.008), gold);
  seal.position.y = 0.6;
  g.add(base, wall, shelf, seal);

  const leads = new InstancedMesh(leadGeo(), nickel, 64);
  const o = new Object3D();
  let k = 0;
  for (let side = 0; side < 4; side++)
    for (let i = 0; i < 16; i++) {
      o.rotation.set(0, (side * Math.PI) / 2, 0);
      o.updateMatrix();
      leads.setMatrixAt(k++, new Matrix4().makeTranslation(0, 0, -6 + (i * 12) / 15).premultiply(o.matrix));
    }
  g.add(leads);

  // die: glossy passivated silicon with microstructure and thin-film interference
  const dieTop = new MeshPhysicalMaterial({
    map: tx.albedo,
    normalMap: tx.normal,
    normalScale: new Vector2(0.35, 0.35),
    roughnessMap: tx.orm,
    metalnessMap: tx.orm,
    roughness: 1,
    metalness: 1,
    clearcoat: 1,
    clearcoatRoughness: 0.035,
    iridescence: 0.9 * look.iridescence * tier.iridescence,
    iridescenceIOR: 1.85,
    iridescenceThicknessMap: tx.thick,
    ...(tier.aniso ? { anisotropy: 0.7, anisotropyMap: tx.aniso } : {}),
  });
  Object.assign(dieTop, { iridescenceThicknessMinimum: 120, iridescenceThicknessMaximum: 860 });
  const dieSide = new MeshPhysicalMaterial({ color: "#3a3d44", roughness: 0.45, metalness: 0.4 });
  const die = new Mesh(new RoundedBoxGeometry(DIE_MM, 0.3, DIE_MM, 2, 0.015), [dieSide, dieSide, dieTop, dieSide, dieSide, dieSide]);
  die.position.y = -0.15;
  die.layers.enable(1); // die-only mask pass (post.ts)
  g.add(die);

  // bond fingers + gold wires (40 µm): ball bond on the pad, loop, stitch on the finger
  const pads = padPositions();
  const fingers = new InstancedMesh(new RoundedBoxGeometry(0.22, 0.03, 0.62, 1, 0.01), gold, pads.length);
  const wires: BufferGeometry[] = [];
  pads.forEach(([x, z], i) => {
    const zSide = Math.abs(z) >= Math.abs(x);
    const f: [number, number] = zSide ? [x * 1.18, Math.sign(z) * 4.65] : [Math.sign(x) * 4.65, z * 1.18];
    o.position.set(f[0], 0.115, f[1]);
    o.rotation.set(0, zSide ? 0 : Math.PI / 2, 0);
    o.updateMatrix();
    fingers.setMatrixAt(i, o.matrix);
    const p0 = new Vector3(x, 0.02, z), p3 = new Vector3(f[0], 0.135, f[1]);
    const up = new Vector3(x, 0.55, z);
    const mid = p0.clone().lerp(p3, 0.5).setY(0.66);
    wires.push(new TubeGeometry(new CatmullRomCurve3([p0, up, mid, p3]), 28, 0.02, 6, false));
  });
  const wireMat = gold.clone(); // its own material: the wires soften once the camera is over the die (see update)
  g.add(fingers, new Mesh(mergeGeometries(wires)!, wireMat));

  const shadow = new Mesh(new PlaneGeometry(30, 30), new MeshBasicMaterial({ color: "#000000", alphaMap: tx.shadow, transparent: true, opacity: look.shadow, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -2.16;
  g.add(shadow);

  const lidMat = nickel.clone();
  lidMat.color = lin(0.52, 0.5, 0.47); // polished nickel-plated Kovar
  lidMat.roughness = 0.16;
  lidMat.transparent = true;
  lidMat.side = DoubleSide;
  const lidGeo = new RoundedBoxGeometry(11.4, 0.2, 11.4, 3, 0.07);
  // the lid's top face carries the die's UVs (the die's own top-face mapping, scaled to its 6 mm footprint), so the
  // water drop, its fluid and the lens's refraction (post.ts) work on the lid exactly as on the die: an X-ray view of
  // the silicon underneath. Same orientation as the lid's own UVs, so its anisotropic sheen is unchanged.
  const lp = lidGeo.attributes.position, luv = lidGeo.attributes.uv, ln = lidGeo.attributes.normal;
  for (let i = 0; i < lp.count; i++) if (ln.getY(i) > 0.5) luv.setXY(i, lp.getX(i) / DIE_MM + 0.5, 0.5 - lp.getZ(i) / DIE_MM);
  const lid = new Mesh(lidGeo, lidMat);
  lid.position.y = 0.74;
  g.add(lid);
  return { g, die, dieTop, lid, wireMat };
}

/** The RectAreaLight LTC tables, fetched as binary (scripts/ltc.mjs) instead of bundled as JS literals. Same data
 *  and textures as three's RectAreaLightUniformsLib.init(). */
async function loadLTC() {
  const f = new Float32Array(await (await fetch("/ltc/ltc.bin")).arrayBuffer());
  const n = 64 * 64 * 4;
  const tex = (d: Float32Array | Uint16Array, type: typeof FloatType | typeof HalfFloatType) => {
    const t = new DataTexture(d, 64, 64, RGBAFormat, type, UVMapping, ClampToEdgeWrapping, ClampToEdgeWrapping, LinearFilter, NearestFilter, 1);
    t.needsUpdate = true;
    return t;
  };
  const half = (a: Float32Array) => Uint16Array.from(a, (x) => DataUtils.toHalfFloat(x));
  const [a, b] = [f.subarray(0, n), f.subarray(n, 2 * n)];
  Object.assign(UniformsLib, { LTC_FLOAT_1: tex(a, FloatType), LTC_FLOAT_2: tex(b, FloatType), LTC_HALF_1: tex(half(a), HalfFloatType), LTC_HALF_2: tex(half(b), HalfFloatType) });
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

async function loadEnv(gl: WebGLRenderer, look: Look): Promise<Texture> {
  const hdr = (await new HDRLoader().setDataType(FloatType).loadAsync(look.hdr)) as DataTexture;
  const d = hdr.image.data as unknown as Float32Array;
  const [tr, tg, tb] = look.envTint;
  if (tr !== 1 || tg !== 1 || tb !== 1) for (let i = 0; i < d.length; i += 4) { d[i] *= tr; d[i + 1] *= tg; d[i + 2] *= tb; }
  hdr.needsUpdate = true;
  const pm = new PMREMGenerator(gl);
  await nextFrame();
  pm.compileEquirectangularShader(); // its own task, so building the environment below stays shorter
  await nextFrame();
  const env = pm.fromEquirectangular(hdr).texture;
  pm.dispose();
  hdr.dispose();
  return env;
}

// ---------- the scene ----------
type Model = ReturnType<typeof buildModel> & { storm: ReturnType<typeof createStorm> };

const lin3 = (rgb: number[]) => rgb.map((v) => Math.pow(v / 255, 2.2).toFixed(4)).join(", ");

function createChip(gl: WebGLRenderer, scene: Scene, cam: PerspectiveCamera, tier: Tier, canvasBox: () => DOMRect, onReady: () => void) {
  const look = LOOK;
  let model: Model | null = null;
  let readySent = false;
  let firstFrame: WebGLSync | null = null; // the GPU has finished the first frame (texture uploads, program links)
  let readyAt = 0, orbit0 = -1; // (seconds, on the frame clock)
  let post = new Post(tier.aa, tier.dof);
  const newFluid = (t: Tier) => {
    const f = t.sim ? new FluidSim(gl, t.sim, t.dye) : null;
    f?.resize(1, 1); // square domain = the die
    return f;
  };
  let fluid = newFluid(tier);
  let fluidReady = false; // its programs are compiled with the rest (never on the first frame); a static lens until then
  const probeU = {
      uMask: { value: null as Texture | null },
      uLayers: { value: null as Texture | null },
      uRes: { value: new Vector2(1, 1) },
      uProbe: { value: 0 },
      uFluid: { value: fluid ? 1 : 0 },
      uLens: { value: new Vector3(-1e4, -1e4, 1) },
      uLayerScale: { value: 0.22 }, // a 22% crop of the layout spans the die, so cell rows read at ×1
      uDropC: { value: new Vector2(0.5, 0.5) },
      uDropR: { value: DROP_UV },
      uDeep: { value: 0 },
      uOnLid: { value: 1 }, // the drop is on the closed lid (1) or on the die (0)
  };
  const spring = { x: 0, y: 0, vx: 0, vy: 0 };
  const rot = { yaw: 0, pitch: 0, vy: 0, vp: 0 };
  let deep = 0;
  const lens = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5, vx: 0, vy: 0, on: 0, has: false };
  const ray = new Raycaster();
  let lastEmit = 0;
  let frameNo = 0;
  let lights: { key: RectAreaLight; rim: RectAreaLight } | null = null;
  const tmp = new Vector3();
  performance.mark("w:chip0");
  const descent = createDescent();
  performance.mark("w:descent");
  // the teaser's metal stack (?trailer only: loaded on demand, never part of the site's download)
  let stack: TrailerStack | null = null, stackCam: PerspectiveCamera | null = null;
  // the finale's symbol (exact master geometry, extruded): built with the rest of the film's objects, after the chip
  // is live (recordings build it up front)
  let logo: ReturnType<typeof createLogo> | null = null;
  const makeLogo = () => {
    if (logo) return logo;
    logo = createLogo(SYMBOL_SVG);
    logo.root.visible = false;
    scene.add(logo.root);
    return logo;
  };
  const viewDir = new Vector3();

  // assets: textures from a worker + HDR environment → build → compile shaders asynchronously → first frame
  let alive = true;
  let full: ReturnType<typeof generateTextures> | null = null; // the full-size textures, swapped in once all is compiled
  let compileRest: (() => Promise<void>) | null = null;
  {
    // (performance marks "w:…": the setup stages, for timing runs)
    const mark = <T,>(name: string) => (v: T) => (performance.mark(name), v);
    performance.mark("w:chip");
    Promise.all([generateTextures(world.rec ? tier.tex : FIRST_TEX).then(mark("w:tex")), loadEnv(gl, look).then(mark("w:env")), loadLTC().then(mark("w:ltc"))]).then(async ([tx, env]) => {
      if (!alive) return;
      // (small textures: uploading them all at once is quick; the full-size ones go up one per frame, below)
      for (const t of Object.values(tx)) gl.initTexture(t);
      if (!world.rec) full = generateTextures(tier.tex);
      performance.mark("w:upload");
      scene.environment = env;
      scene.environmentIntensity = look.envIntensity;
      scene.environmentRotation.y = look.envRotation;
      const key = new RectAreaLight(look.key.color, look.key.intensity, ...look.key.size);
      key.position.set(...look.key.pos);
      key.lookAt(0, 0, 0);
      const rim = new RectAreaLight(look.rim.color, look.rim.intensity, ...look.rim.size);
      rim.position.set(...look.rim.pos);
      rim.lookAt(0, 0, 0);
      scene.add(key, rim);
      lights = { key, rim };
      if (look.fill.intensity > 0) scene.add(new HemisphereLight(look.fill.color, "#8a8a8a", look.fill.intensity));
      const base = buildModel(tx, look, tier);
      const storm = createStorm(tier.perTrail);
      const m = { ...base, storm };
      probeU.uLayers.value = tx.layers;
      const [c0, c1, c2, c3] = LAYER_RGB.map(lin3);
      // the water drop: on the die (its map UVs), or on the lid while it is closed (the die's UVs on the lid's top face,
      // inside the die's footprint only), showing the layout beneath
      const lensGLSL = (uv: string, gate: string) => `
{
  float d;
  if (uFluid > 0.5) d = texture2D(uMask, ${uv}).r; // the drop lives in die UV space
  else d = 1.0 - smoothstep(uLens.z * 0.92, uLens.z, distance(gl_FragCoord.xy, uLens.xy));
  float m = smoothstep(0.42, 0.58, d) * uProbe * (${gate});
  if (m > 0.001) {
    // the layout under the drop, magnified (deeper when held: metals fall away, transistors remain)
    vec2 luv = uFluid > 0.5 ? uDropC + (${uv} - uDropC) * mix(0.55, 0.3, uDeep) : ${uv};
    vec4 L = texture2D(uLayers, luv * uLayerScale);
    vec3 col = vec3(0.0034, 0.0048, 0.0103); // Ink
    col = mix(col, vec3(${c0}), L.r * 0.92);
    col = mix(col, vec3(${c1}), L.g * 0.92);
    col = mix(col, vec3(${c2}), L.b * 0.92 * (1.0 - uDeep));
    col = mix(col, vec3(${c3}), L.a * 0.92 * (1.0 - uDeep));
    if (uFluid > 0.5) {
      // water-drop shading on a dome: darker meniscus band, caustic crescent opposite the light, crisp specular
      vec2 q = (${uv} - uDropC) / uDropR;
      float r = clamp(length(q), 0.0, 1.0);
      float h = sqrt(max(0.0, 1.0 - r * r));
      vec2 ld = normalize(vec2(-0.55, 0.6));
      col *= 1.0 - 0.5 * smoothstep(0.6, 1.0, r);
      float caus = smoothstep(0.3, 0.75, r) * (1.0 - smoothstep(0.75, 0.97, r)) * max(0.0, dot(normalize(q + 1e-5), -ld));
      col += col * caus * 1.8 + vec3(0.02) * caus;
      vec3 n = normalize(vec3(q * 1.2, h));
      vec3 hv = normalize(normalize(vec3(-0.45, 0.5, 0.74)) + vec3(0.0, 0.0, 1.0));
      col += vec3(pow(max(dot(n, hv), 0.0), 160.0) * 3.2);
      col += vec3(0.06) * smoothstep(0.9, 1.0, r) * max(0.0, dot(normalize(q + 1e-5), ld)); // lit meniscus edge
    }
    gl_FragColor.rgb = mix(gl_FragColor.rgb, col, m);
  }
}`;
      const lensUniforms = `uniform sampler2D uMask; uniform sampler2D uLayers; uniform vec2 uRes; uniform float uProbe; uniform float uFluid; uniform vec3 uLens;
uniform float uLayerScale; uniform vec2 uDropC; uniform float uDropR; uniform float uDeep; uniform float uOnLid;`;
      m.dieTop.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, probeU);
        sh.fragmentShader = sh.fragmentShader
          .replace("#include <common>", `#include <common>\n${lensUniforms}`)
          .replace("#include <colorspace_fragment>", `#include <colorspace_fragment>\n#ifdef USE_MAP${lensGLSL("vMapUv", "1.0 - uOnLid")}\n#endif`);
      };
      const lidMat = m.lid.material as MeshPhysicalMaterial;
      lidMat.defines = { ...lidMat.defines, USE_UV: "" };
      lidMat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, probeU);
        const inDie = "step(0.0, vUv.x) * step(vUv.x, 1.0) * step(0.0, vUv.y) * step(vUv.y, 1.0)";
        sh.vertexShader = sh.vertexShader
          .replace("#include <common>", "#include <common>\nvarying float vLidTop;")
          .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLidTop = step(0.5, normal.y);");
        sh.fragmentShader = sh.fragmentShader
          .replace("#include <common>", `#include <common>\n${lensUniforms}\nvarying float vLidTop;`)
          .replace("#include <colorspace_fragment>", `#include <colorspace_fragment>\n${lensGLSL("vUv", `uOnLid * vLidTop * ${inDie}`)}`);
      };
      scene.add(m.g);
      if (world.rec || world.finaleOnly) makeLogo();
      if (world.trailer) {
        const [, st] = await Promise.all([timelineLoad, Object.values(STACK)[0]()]);
        stack = st.createStack();
        stackCam = new PerspectiveCamera();
        scene.add(stack.mesh);
      }
      performance.mark("w:built");
      // the hero's programs first (the chip and the post chain): the chip goes live on them
      await post.compile(gl, scene, cam).catch(() => undefined);
      performance.mark("w:compiled");
      if (!alive) return;
      base.g.add(storm.points);
      scene.add(descent.mesh);
      model = m;
      // then everything that only appears further down the film (the storm, the descent, the logo, the probe's fluid),
      // in the background 0.8 s after the chip goes live, or once the visitor scrolls (after its 0.4 s fade-in): a draw
      // waits for programs still being compiled, so this must never run ahead of the live chip's first frames. Programs
      // are created when the call is made, so the objects are shown for that call only and never drawn.
      compileRest = async () => {
        compileRest = null;
        const lg = makeLogo();
        storm.points.visible = lg.root.visible = descent.mesh.visible = true;
        const rest = Promise.all([gl.compileAsync(scene, cam), fluid?.compile()]);
        storm.points.visible = lg.root.visible = descent.mesh.visible = false;
        await rest.catch(() => undefined);
        fluidReady = true;
        // the full-size textures, one per frame (each is a synchronous texImage2D + mipmaps), into the same objects
        const big = await full?.catch(() => null);
        for (const k of big ? (Object.keys(big) as (keyof typeof tx)[]) : []) {
          if (!alive) return;
          tx[k].dispose();
          tx[k].image = big![k].image;
          tx[k].needsUpdate = true;
          gl.initTexture(tx[k]);
          await nextFrame();
        }
        performance.mark("w:compiled-rest");
      };
    });
  }

  /** One frame. delta: seconds since the last frame; time: seconds (wall clock live, scripted in ?rec). */
  function update(delta: number, time: number) {
    const m = model;
    if (!m) return;
    const dt = world.rec ? 1 / 30 : Math.min(delta, 1 / 20);
    const t = world.tOverride ?? world.t;
    frameNo++;
    if (orbit0 < 0) orbit0 = world.rec ? 0 : time; // the idle orbit starts with the first live frame (as on the still)
    if (compileRest && readySent && (world.rec || time - readyAt > (t > 0.01 ? 0.4 : 0.8))) void compileRest(); // (never inside the 400 ms fade-in)

    if (!world.geo) return;
    const { stage: sr, pin } = world.geo;
    const canvasRect = canvasBox();
    const W = canvasRect.width, H = canvasRect.height;
    const phone = window.innerWidth <= 860;

    // --- framing: the hero column, then (desktop) the whole pinned frame with the subject right of centre ---
    const take = phone ? 0 : frameTakeAt(t);
    const cx = MathUtils.lerp(sr.left + sr.width / 2, pin.left + pin.width * frameCenterXAt(t), take) - canvasRect.left;
    const cy = MathUtils.lerp(sr.top + sr.height / 2, pin.top + pin.height / 2, take) - canvasRect.top;
    const hs = Math.max(1, MathUtils.lerp(sr.height, pin.height, take));
    const fullW = 2 * Math.max(cx, W - cx, 1), fullH = 2 * Math.max(cy, H - cy, 1);

    const mag = Math.pow(10, logMagAt(t));
    const F = 40 / mag; // ×1 = a 40 mm field across the stage height (the HUD reads this true value)
    const lensA = MathUtils.degToRad(LENS_DEG);
    const dist = F / 2 / Math.tan(lensA / 2);
    cam.fov = MathUtils.radToDeg(2 * Math.atan((Math.tan(lensA / 2) * fullH) / hs));
    cam.aspect = fullW / fullH;
    cam.setViewOffset(fullW, fullH, fullW / 2 - cx, fullH / 2 - cy, W, H);
    cam.near = dist * 0.05;
    cam.far = dist * 6;

    // --- camera rig ---
    const elev = elevationAt(t);
    const top = clamp01((elev - 29) / (89.5 - 29));
    const s = spring;
    const hero = t < PROBE_OFF_T;
    const px = world.pointer.inside && !world.rec && hero ? (world.pointer.x / window.innerWidth) * 2 - 1 : 0;
    const py = world.pointer.inside && !world.rec && hero ? (world.pointer.y / window.innerHeight) * 2 - 1 : 0;
    s.vx += (60 * (px - s.x) - 16 * s.vx) * dt;
    s.vy += (60 * (py - s.y) - 16 * s.vy) * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    const P = 30; // s: hold 7 · ease 8 · hold 7 · ease 8
    const ph = (((time - orbit0) % P) + P) % P;
    const drift = ph < 7 ? -1 : ph < 15 ? -1 + 2 * easeIO((ph - 7) / 8) : ph < 22 ? 1 : 1 - 2 * easeIO((ph - 22) / 8);
    const heroAz = 36 + 2.5 * drift + 1.5 * s.x;
    const filmAz = Math.max(0, t - 0.12) * 28; // the camera keeps moving: a slow turn through the storm
    const az = MathUtils.degToRad(heroAz * (1 - top) + filmAz);
    const el = MathUtils.degToRad(elev - (hero ? 1.0 * s.y : 0));
    const toC = targetToClusterAt(t);
    const c0 = CLUSTER_POS[0];
    const target = new Vector3(c0[0] * toC, MathUtils.lerp(-0.7, 0, clamp01(t / 0.1)) + 0.15 * toC, c0[1] * toC);
    cam.position.set(dist * Math.cos(el) * Math.sin(az), dist * Math.sin(el), dist * Math.cos(el) * Math.cos(az)).add(target);
    cam.up.set(-Math.sin(az), 0, -Math.cos(az)).multiplyScalar(top).add(new Vector3(0, 1 - top, 0)).normalize();
    cam.lookAt(target);
    cam.updateProjectionMatrix();

    // --- Chapter 4: the via descent fades in over the die, then replaces it (the die stops rendering) ---
    const via = sstep(0.4, 0.435, t);
    viewDir.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
    descent.update(via * (1 - sstep(0.725, 0.742, t)), cam.projectionMatrix, cam.quaternion, viewDir, viaDistUm(t), fallSpeedAt(t), (2 * Math.tan(MathUtils.degToRad(cam.fov) / 2)) / fullH, phone ? -1 : 0.42);
    m.g.visible = via < 1;

    // --- drag to rotate (inertia, limits, gentle spring back on release) ---
    const R = rot;
    if (world.drag.active && hero) {
      const ty = MathUtils.clamp(world.drag.yaw, -0.61, 0.61), tp = MathUtils.clamp(world.drag.pitch, -0.26, 0.26);
      R.vy += (380 * (ty - R.yaw) - 38 * R.vy) * dt;
      R.vp += (380 * (tp - R.pitch) - 38 * R.vp) * dt;
    } else {
      R.vy += (-30 * R.yaw - 5.5 * R.vy) * dt; // released: momentum carries, then it settles home
      R.vp += (-30 * R.pitch - 5.5 * R.vp) * dt;
    }
    R.yaw = MathUtils.clamp(R.yaw + R.vy * dt, -0.7, 0.7);
    R.pitch = MathUtils.clamp(R.pitch + R.vp * dt, -0.3, 0.3);
    m.g.rotation.set(R.pitch, R.yaw, 0);
    m.g.updateMatrixWorld();

    // --- lighting follows the rig: top-down they dim (never in the die's mirror); 4–5 dimmer ---
    if (lights) {
      const late = 1 - 0.4 * sstep(0.4, 0.46, t);
      lights.key.intensity = look.key.intensity * (1 - 0.8 * top) * late;
      lights.rim.intensity = look.rim.intensity * (1 - 0.6 * top) * late;
      scene.environmentIntensity = look.envIntensity * (1 - 0.25 * top) * late;
    }

    // --- lid (film.ts): on at rest; the first scroll lifts it 6 mm, then it floats up and away ---
    const lidOut = world.rec && world.introMs >= 1e5; // ?rec: the lid-off still, the finale and trailer renders
    const liftK = lidOut ? 1 : lidLiftAt(t);
    const off = lidOut ? 1 : lidOffAt(t);
    m.lid.position.set(off * -9, 0.74 + liftK * 6 + off * 26, off * -7);
    m.lid.rotation.set(off * 0.22, 0, off * -0.16);
    (m.lid.material as MeshPhysicalMaterial).opacity = 1 - easeS(clamp01((off - 0.4) / 0.6));
    m.lid.visible = off < 1;
    m.lid.updateMatrixWorld();

    // --- the liquid lens: a water drop in die UV space, on the closed lid (an X-ray view of the silicon beneath) or,
    //     once the lid is mostly lifted, on the die itself; off while the lid is in between ---
    const onLid = liftK <= 0.001;
    const probeOn = onLid || liftK >= 0.7 ? 1 - clamp01((t - (PROBE_OFF_T - 0.01)) / 0.01) : 0;
    probeU.uOnLid.value = onLid ? 1 : 0;
    // the refraction's coverage pass (post.ts, layer 1) draws whichever surface carries the drop
    if (onLid) (m.lid.layers.enable(1), m.die.layers.disable(1));
    else (m.lid.layers.disable(1), m.die.layers.enable(1));
    const present = world.pointer.inside || world.pointer.probing || world.rec;
    const buf = gl.getDrawingBufferSize(new Vector2());
    probeU.uRes.value.copy(buf);
    const dpr = buf.x / Math.max(1, W);
    const tx = world.pointer.x - canvasRect.left, ty = world.pointer.y - canvasRect.top;
    ray.setFromCamera(new Vector2((tx / W) * 2 - 1, -(ty / H) * 2 + 1), cam);
    const inDie = (uv?: Vector2) => !!uv && uv.x >= 0 && uv.x <= 1 && uv.y >= 0 && uv.y <= 1;
    const hit = ray.intersectObject(onLid ? m.lid : m.die, false).find((h) => (h.face?.normal.y ?? 0) > 0.5 && inDie(h.uv));
    const L = lens;
    if (hit?.uv) {
      if (!L.has) Object.assign(L, { x: hit.uv.x, y: hit.uv.y, vx: 0, vy: 0, has: true });
      L.tx = hit.uv.x;
      L.ty = hit.uv.y;
    }
    const dragging = world.drag.active;
    L.on += ((present && hit && probeOn > 0 && !dragging ? probeOn : 0) - L.on) * Math.min(1, dt * 8);
    deep += ((world.deep && L.on > 0.5 ? 1 : 0) - deep) * Math.min(1, dt * 5);
    const dropR = DROP_UV * (1 + 0.6 * easeS(deep));
    probeU.uProbe.value = L.on > 0.01 ? 1 : 0;
    probeU.uDeep.value = easeS(deep);
    probeU.uDropR.value = dropR;
    const ux0 = L.x, uy0 = L.y;
    L.vx += (90 * (L.tx - L.x) - 13 * L.vx) * dt;
    L.vy += (90 * (L.ty - L.y) - 13 * L.vy) * dt;
    L.x += L.vx * dt;
    L.y += L.vy * dt;
    probeU.uLens.value.set(tx * dpr, (H - ty) * dpr, LENS_PX * dpr); // q4 static lens (screen space)
    const wet = world.rec || fluidReady ? fluid : null;
    probeU.uFluid.value = wet ? 1 : 0;
    if (wet) {
      const splats: Splat[] = [];
      if (L.on > 0.01) {
        const n = Math.max(1, Math.ceil(Math.hypot(L.x - ux0, L.y - uy0) / (dropR * 0.2)));
        for (let i = 1; i <= n; i++) {
          const u = i / n;
          splats.push({ x: ux0 + (L.x - ux0) * u, y: uy0 + (L.y - uy0) * u, dx: (L.vx * 140) / n, dy: (L.vy * 140) / n, lens: L.on * 0.75 });
        }
        for (const k of [0, Math.PI]) {
          const a = time * 1.7 + k; // surface wobble: two small tangential kicks travelling around the rim
          splats.push({ x: L.x + Math.cos(a) * dropR * 0.9, y: L.y + Math.sin(a) * dropR * 0.9, dx: -Math.sin(a) * 18, dy: Math.cos(a) * 18, lens: 0, r: 0.0004 });
        }
      }
      probeU.uDropC.value.set(L.x, L.y);
      wet.step(dt, splats, dropR * 0.6, { x: L.x, y: L.y, vx: L.vx, vy: L.vy, on: L.on, time, r: dropR });
      probeU.uMask.value = wet.texture;
    }

    // --- bond wires: physically right, but at ×10 their bright gold competes with the headline; from the dolly on
    //     they turn rougher and dimmer (still gold, just out of the spotlight) ---
    const soft = sstep(0.085, 0.13, t);
    m.wireMat.roughness = 0.2 + 0.28 * soft;
    m.wireMat.color.copy(GOLD).multiplyScalar(1 - 0.55 * soft);

    // --- the storm (chapters 2–3) ---
    m.storm.update(t, time, dpr, phone ? -1 : 0.42);

    // --- HUD + DOM overlays (≤ 30 Hz) ---
    const now = performance.now();
    if (now - lastEmit > 33 || world.rec) {
      lastEmit = now;
      world.live = { mag, fovMm: F, barMm: snap125((F * 80) / hs) };
      world.onDie = L.on > 0.5;
      const v = sstep(0.272, 0.3, t) * (1 - sstep(0.35, 0.375, t));
      world.clusters = [0, 1, 2].map((i) => {
        const pnt = m.g.localToWorld(m.storm.clusterWorld(i)).project(cam);
        const base = m.g.localToWorld(tmp.set(CLUSTER_POS[i][0], 0.12, CLUSTER_POS[i][1])).project(cam);
        return {
          x: canvasRect.left + ((pnt.x + 1) / 2) * W,
          y: canvasRect.top + ((1 - pnt.y) / 2) * H,
          px: canvasRect.left + ((base.x + 1) / 2) * W,
          py: canvasRect.top + ((1 - base.y) / 2) * H,
          v,
        };
      });
      emit();
    }

    // --- Chapter 6 · Lore: the logo finale, with its own camera rig and lights (the die and the descent are gone).
    //     Framing comes from finaleLayout(), the same function that places the 2D lockup, so the hand-off lines up.
    const tr = world.trailer ? world.tr : null;
    const inFinale = tr ? !!tr.fin : t >= (world.rec ? FINALE_T0 - 0.002 : SITE_T0 - 1e-4);
    const fin = tr?.fin ?? finaleAt(finaleS(t, world.rec));
    logo?.update(fin, inFinale);
    let focus = dist, dofScale = 1 - via;
    if (tr) {
      // ---- the teaser. Shots 2–3 are the metal stack, ray-traced in µm with
      //      its own camera and lens; the chip model is never on screen; nothing else is lit ----
      probeU.uProbe.value = 0; // no lens, no drop
      m.g.visible = false;
      m.storm.points.visible = false;
      if (lights) lights.key.intensity = lights.rim.intensity = 0;
      scene.environmentIntensity = 0;
      dofScale = 0;
      const st = tr.stack, c = st.cam;
      if (stack && stackCam) {
        const az = MathUtils.degToRad(c.az), el = MathUtils.degToRad(c.el);
        // the same 18° lens on the frame's short side: landscape frames by height, portrait by width
        stackCam.fov = H > W ? MathUtils.radToDeg(2 * Math.atan((Math.tan(MathUtils.degToRad(9)) * H) / W)) : 18;
        stackCam.aspect = W / H;
        stackCam.position.set(c.target[0] + Math.cos(el) * Math.sin(az) * c.dist, c.target[1] + Math.sin(el) * c.dist, c.target[2] + Math.cos(el) * Math.cos(az) * c.dist);
        stackCam.up.set(0, 1, 0);
        stackCam.lookAt(...c.target);
        stackCam.near = Math.max(0.005, c.dist * 0.02);
        stackCam.far = c.dist * 10 + 500;
        stackCam.updateProjectionMatrix();
        stackCam.updateMatrixWorld();
        const pixAng = (2 * Math.tan(MathUtils.degToRad(stackCam.fov) / 2)) / (H * dpr);
        // the failure point: the gate, projected; a point of light (failure red → white through a dim neutral, never pink)
        const g = tmp.set(0, st.y[GATE_I], 0).project(stackCam);
        const pr = (1 - st.point) * (1 - st.point), pw = st.point * st.point;
        const dotR = (Math.min(W, H) / 360) * MathUtils.lerp(3.0, 3.8, st.point) * dpr * st.pointOn;
        stack.update(st.on, stackCam, pixAng, {
          y: st.y,
          half: timeline!.STACK_HALF,
          band: st.band,
          light: st.light,
          grad: [0, W * dpr, st.grad],
          lens: [st.focus, st.aper * st.focus],
          near: st.near,
          scatter: st.scatter,
          halo: st.halo,
          cone: st.cone,
          dot: [((g.x + 1) / 2) * W * dpr, ((g.y + 1) / 2) * H * dpr, st.pointOn > 0.001 ? dotR : 0],
          dotCol: [pr + pw, 0.105 * pr + pw, 0.11 * pr + pw],
        });
      }
    }
    if (inFinale) {
      const lay = finaleLayout(pin.width, pin.height, tr ? 0.5 : undefined);
      const fx = pin.left + lay.cx - canvasRect.left, fy = pin.top + lay.cy - canvasRect.top;
      const fW = 2 * Math.max(fx, W - fx, 1), fH = 2 * Math.max(fy, H - fy, 1);
      const lensF = MathUtils.degToRad(MathUtils.lerp(22, 6, fin.faceOn)); // a long lens face-on: no perspective at the hand-off
      // the phone cut (?push): a push-in on the pin-1 chamfer for the cut beat (the chamfer's middle is (−49, 49) in
      // symbol units from the centre); 0 everywhere else, so the masters are unchanged
      const push = tr?.fin?.push ?? 0;
      const spx = MathUtils.lerp(lay.big, lay.size, fin.frame) * (1 + 1.3 * push); // symbol height on screen
      const d = (120 * pin.height) / (spx * 2 * Math.tan(lensF / 2)); // distance to the front face
      const ax = -43 * push, ay = 43 * push;
      cam.fov = MathUtils.radToDeg(2 * Math.atan((Math.tan(lensF / 2) * fH) / pin.height));
      cam.aspect = fW / fH;
      cam.setViewOffset(fW, fH, fW / 2 - fx, fH / 2 - fy, W, H);
      const yw = MathUtils.degToRad(fin.yaw), pt = MathUtils.degToRad(fin.pitch);
      cam.position.set(ax + d * Math.cos(pt) * Math.sin(yw), ay + d * Math.sin(pt), LOGO_DEPTH / 2 + d * Math.cos(pt) * Math.cos(yw));
      cam.up.set(0, 1, 0);
      cam.lookAt(ax, ay, LOGO_DEPTH / 2);
      cam.near = d * 0.1;
      cam.far = d + 400;
      cam.updateProjectionMatrix();
      focus = d;
      dofScale = 1 - fin.faceOn; // shallow focus while the rings form; sharp for the hand-off
      // the trailer: the falling piece recedes and leaves focus (≈6 px mid-fall); the face, 4.5 units off the focus
      // plane, stays under 0.3 px
      if (tr && fin.chamferFall > 0 && fin.chamferFall < 1) dofScale = 4;
      if (lights) lights.key.intensity = lights.rim.intensity = 0;
      scene.environmentIntensity = look.envIntensity * fin.light * MathUtils.lerp(0.14, 0.9, fin.faceOn);
      if (tr) m.g.visible = false;
    }

    // --- render: scene → composite, clipped to the pinned film ---
    gl.toneMappingExposure = look.exposure;
    post.setSize(buf.x, buf.y);
    const clipTop = Math.max(0, pin.top - canvasRect.top), clipBottom = Math.min(H, pin.bottom - canvasRect.top);
    post.render(gl, scene as Scene, cam, {
      near: cam.near,
      far: cam.far,
      focus,
      dofK: tier.dof ? look.dof * 4 * dofScale : 0, // the descent is drawn sharp (no die depth behind it)
      dofMax: tier.dof ? look.dof : 0,
      grain: tier.grain && !world.noGrain ? look.grain : 0,
      time: world.rec ? frameNo / 24 : Math.floor(time * 24) / 24,
      refract: wet ? 0.06 : 0,
      ca: 0.07,
      fluid: !!wet && probeU.uProbe.value > 0,
      rimLight: look.rimLight * 0.6,
      mask: wet ? wet.texture : null, // projected to screen by the die-coverage pass in post.ts
      dpr,
      scissor: { y: H - clipBottom, w: W, h: Math.max(0, clipBottom - clipTop) },
    });

    // ready (the chip fades in) once the GPU has actually finished the first frame, so the fade never runs into its
    // texture uploads and program links; polled once per frame, never waited on
    if (!readySent) {
      const c = gl.getContext() as WebGL2RenderingContext;
      if (!world.rec && !firstFrame) {
        firstFrame = c.fenceSync(c.SYNC_GPU_COMMANDS_COMPLETE, 0);
        c.flush();
      }
      if (world.rec || !firstFrame || c.getSyncParameter(firstFrame, c.SYNC_STATUS) === c.SIGNALED) {
        if (firstFrame) c.deleteSync(firstFrame);
        readySent = true;
        readyAt = time;
        requestAnimationFrame(() => onReady());
      }
    }
  }

  /** Step to another tier without rebuilding the model: render targets, drop sim, storm density, iridescence. */
  function setTier(next: Tier) {
    if (next.aa !== tier.aa || next.dof !== tier.dof) {
      post.dispose();
      post = new Post(next.aa, next.dof);
    }
    if (next.sim !== tier.sim || next.dye !== tier.dye) {
      fluid?.dispose();
      fluid = newFluid(next);
      probeU.uFluid.value = fluid ? 1 : 0;
    }
    if (model && next.perTrail !== tier.perTrail) {
      const old = model.storm.points;
      model.g.remove(old);
      old.geometry.dispose();
      (old.material as ShaderMaterial).dispose();
      model.storm = createStorm(next.perTrail);
      model.g.add(model.storm.points);
    }
    if (model) model.dieTop.iridescence = 0.9 * look.iridescence * next.iridescence;
    tier = next;
  }

  return {
    update,
    setTier,
    dispose() {
      alive = false;
      post.dispose();
      fluid?.dispose();
    },
  };
}

/** Frame times: a step-down signal for adaptation (median > 20 ms over 60 frames, after a 30-frame warm-up) and,
 *  with ?fps, a small overlay (tier, DPR, particles, fps, median and p95 frame time, share of frames over 25 ms). */
function frameMeter(tier: () => Tier | null) {
  let win: number[] = [];
  let skip = 30;
  const all: number[] = [];
  const box = world.fps ? Object.assign(document.createElement("pre"), { className: "fps dl-label" }) : null;
  if (box) document.body.appendChild(box);
  let shown = 0;
  return {
    push(ms: number) {
      if (skip > 0) return void skip--;
      win.push(ms);
      if (win.length >= 60) {
        const med = [...win].sort((a, b) => a - b)[30];
        win = [];
        if (med > 20 && world.qOverride === null && !world.bench) window.dispatchEvent(new CustomEvent("world:slow"));
      }
      if (!box) return;
      all.push(ms);
      if (all.length > 240) all.shift();
      const now = performance.now();
      if (now - shown < 500) return;
      shown = now;
      const s = [...all].sort((a, b) => a - b);
      const t = tier();
      if (!t) return;
      const dpr = Math.min(Math.max(1, window.devicePixelRatio), t.dpr);
      box.textContent = [
        `q${t.q}${world.qOverride !== null ? " (pinned)" : ""} · DPR ${dpr.toFixed(2)} · ${(842 * t.perTrail).toLocaleString("en-US")} particles`,
        `${(1000 / (all.reduce((a, b) => a + b, 0) / all.length)).toFixed(0)} fps · median ${s[s.length >> 1].toFixed(1)} ms · p95 ${s[Math.floor(s.length * 0.95)].toFixed(1)} ms · ${((100 * all.filter((x) => x > 25).length) / all.length).toFixed(0)}% > 25 ms`,
        world.gpu,
      ].join("\n");
    },
    dispose() {
      box?.remove();
    },
  };
}

export default function World({ tier, onTier, active, onReady }: { tier: Tier | null; onTier: (t: Tier) => void; active: boolean; onReady: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const run = useRef<(on: boolean) => void>(() => {});
  const apply = useRef<(t: Tier) => void>(() => {});
  const cb = useRef({ onTier, onReady });
  cb.current = { onTier, onReady };
  const activeNow = useRef(active);
  activeNow.current = active;

  useEffect(() => {
    const el = host.current!;
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "display:block;width:100%;height:100%";
    el.appendChild(canvas);
    const lost = () => {
      world.lost = true;
      window.dispatchEvent(new CustomEvent("world:lost"));
    };
    // our own context: one call; without WebGL it is null and the stills take over (no renderer errors)
    const ctx = canvas.getContext("webgl2", { antialias: false, alpha: true, preserveDrawingBuffer: world.rec, powerPreference: "high-performance", premultipliedAlpha: true });
    if (!ctx) {
      canvas.remove();
      lost();
      return;
    }
    const gl = new WebGLRenderer({ canvas, context: ctx, antialias: false, alpha: true, preserveDrawingBuffer: world.rec, premultipliedAlpha: true });
    gl.toneMapping = NeutralToneMapping;
    gl.setClearColor(0x000000, 0);
    // shader error checks are synchronous GL queries that stall on the GPU queue (~0.5 s across the scene's programs)
    gl.debug.checkShaderErrors = import.meta.env.DEV;
    canvas.addEventListener("webglcontextlost", lost);
    let dprCap = 1;
    let box = canvas.getBoundingClientRect();
    const size = () => {
      gl.setPixelRatio(Math.min(Math.max(1, window.devicePixelRatio), dprCap));
      gl.setSize(el.clientWidth, el.clientHeight, false);
      box = canvas.getBoundingClientRect(); // the canvas is fixed: its box only changes on resize
    };
    const ro = new ResizeObserver(size);
    ro.observe(el);
    const scene = new Scene();
    const cam = new PerspectiveCamera(30, 1, 0.1, 1000);
    cam.position.set(0, 20, 20);

    let chip: ReturnType<typeof createChip> | null = null;
    let current: Tier | null = null;
    let raf = 0, last = 0;
    const t0 = performance.now();
    const meter = frameMeter(() => current);
    const frame = (now: number) => {
      chip?.update(last ? (now - last) / 1000 : 0, (now - t0) / 1000);
      if (last) {
        meter.push(now - last);
        world.frameLog?.push(now - last);
      }
      last = now;
      raf = requestAnimationFrame(frame);
    };
    run.current = (on) => {
      cancelAnimationFrame(raf);
      last = 0;
      if (on && chip && !world.rec) raf = requestAnimationFrame(frame);
    };
    // first tier: build the scene; later tiers (adapting down): the model stays, only the costly parts step down
    apply.current = (t) => {
      if (t === current) return;
      current = t;
      dprCap = t.dpr;
      size();
      if (chip) return chip.setTier(t);
      chip = createChip(gl, scene, cam, t, () => box, () => cb.current.onReady());
      run.current(activeNow.current);
    };
    // the tier comes from this renderer's own context (detect-gpu would otherwise create a second, costly one)
    performance.mark("w:gl");
    pickTier(gl.getContext() as WebGL2RenderingContext).then((t) => (performance.mark("w:tier"), cb.current.onTier(t)));

    if (world.rec)
      (window as unknown as { __render: unknown }).__render = (t: number, introMs: number, timeSec: number, pointer?: { x: number; y: number }) =>
        new Promise<void>((res) => {
          // (the trailer's timeline is a lazy chunk: the first stepped frame waits for it)
          if (world.trailer && !timeline) return void timelineLoad!.then(() => (window as unknown as { __render: (...a: unknown[]) => Promise<void> }).__render(t, introMs, timeSec, pointer)).then(res);
          world.tOverride = t;
          (window as unknown as { __scrollToT?: (t: number) => void }).__scrollToT?.(t);
          world.introMs = introMs;
          if (world.trailer) {
            world.trailerT = timeSec;
            world.tr = timeline!.trailerAt(timeSec, world.trailerPush, innerHeight > innerWidth);
          }
          if (pointer) Object.assign(world.pointer, { x: pointer.x, y: pointer.y, inside: true });
          else world.pointer.inside = false;
          chip?.update(1 / 30, timeSec);
          gl.getContext().finish();
          requestAnimationFrame(() => res());
        });
    return () => {
      run.current(false);
      run.current = () => {};
      apply.current = () => {};
      meter.dispose();
      ro.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      chip?.dispose();
      gl.dispose();
      canvas.remove();
    };
  }, []);

  useEffect(() => {
    if (tier) apply.current(tier);
  }, [tier]);
  useEffect(() => run.current(active), [active]);

  return <div ref={host} className="world__canvas" style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden" }} />;
}
