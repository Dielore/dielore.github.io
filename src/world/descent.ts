// Chapter 4 interim · the via descent (decision 2A). The camera keeps its film rig (direction, lens, magnification)
// and drops down the debug path through the metal stack to the gate of the transistor driving wr_ok.
// Drawn as one full-screen shader: each layer is a plane, ray-traced analytically in micrometres, with procedural
// routing (tracks, breaks, vias) that is anti-aliased against its own pixel footprint, so it stays crisp at any
// magnification and the HUD can honestly roll to ×100,000. Monochrome greys; the only colour is the copper path.
// Placeholder geometry (labelled so in the HUD) until the real IHP SG13G2 GDS arrives.
import { Matrix4, Mesh, PlaneGeometry, ShaderMaterial, Vector3, type Quaternion } from "three";
import { VIA_LAYERS } from "./film";

const N = VIA_LAYERS.length;
const arr = (f: (l: (typeof VIA_LAYERS)[number]) => number) => `float[${N}](${VIA_LAYERS.map((l) => f(l).toFixed(4)).join(", ")})`;

/** The layer table and its procedural routing (shared with the trailer's exploded stack). */
export const LAYER_GLSL = /* glsl */ `const int NL = ${N};
const float LY[NL] = ${arr((l) => l.y)};      // top surface, µm above the gate
const float LT[NL] = ${arr((l) => l.thick)};  // thickness, µm
const float LP[NL] = ${arr((l) => l.pitch)};  // track pitch, µm
const float LW[NL] = ${arr((l) => l.width)};  // track width / pitch
const float LD[NL] = ${arr((l) => l.dir)};    // 0: tracks run along x · 1: along z
const float LB[NL] = ${arr((l) => l.tone)};   // grey level

float hash(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }

// one routing layer at plane point p (µm): x = fill coverage, y = edge (a ~1 px outline, like a layout viewer)
// aa = pixel footprint (µm)
vec2 routing(vec2 p, int i, float aa) {
  float pitch = LP[i];
  vec2 q = LD[i] > 0.5 ? p.yx : p;
  float k = floor(q.y / pitch + 0.5);
  float seed = float(i) * 7.31;
  float seg = pitch * (5.0 + 14.0 * hash(vec2(k, seed)));
  float s = q.x / seg + 9.0 * hash(vec2(k, seed + 1.0));
  // the track the path lands on is always there (each metal layer has a landing segment around the via stack)
  float present = max(step(0.22, hash(vec2(k * 1.7, floor(s) + seed * 3.1))), 1.0 - step(pitch * 1.2, length(p)));
  float halfw = 0.5 * LW[i] * pitch;
  float across = abs(fract(q.y / pitch + 0.5) - 0.5) * pitch; // tracks centred on the path (x = z = 0)
  float along = min(fract(s), 1.0 - fract(s)) * seg;
  float d = present > 0.5 ? max(across - halfw, pitch * 0.5 - along) : 1e3; // signed distance to the track (µm)
  // vias: small squares on some track crossings
  vec2 vd = abs(fract(p / pitch) - 0.5) * pitch;
  float dv = step(0.93, hash(floor(p / pitch) + seed)) > 0.5 ? max(vd.x, vd.y) - halfw * 0.75 : 1e3;
  d = min(d, dv);
  vec2 r = vec2(1.0 - smoothstep(-aa, aa, d), 1.0 - smoothstep(0.0, aa * 1.3, abs(d)));
  // finer than ~2 px: the layer's average density instead of moiré
  return mix(r, vec2(LW[i] * 0.15, 0.0), smoothstep(0.15 * pitch, 0.45 * pitch, aa)); // far: near-black, calm
}

`;

const FRAG = /* glsl */ `
uniform mat4 uInvVP; uniform vec3 uCam; uniform float uFade; uniform float uSpeed; uniform float uPixAng;
uniform vec3 uCopper; uniform float uFadeX;
uniform vec3 uPathCol; uniform vec3 uPointCol; uniform float uPointOn; // path colour · the gate contact as a lit point
uniform vec3 uContact; // the contact's colour when uPointOn (trailer: dark)
uniform vec3 uDot; // trailer: a point of light at screen px (x, y), radius in px (z); 0 radius = off
varying vec2 vUv;
${LAYER_GLSL}void main() {
  vec4 a = uInvVP * vec4(vUv * 2.0 - 1.0, -1.0, 1.0);
  vec4 b = uInvVP * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 ro = uCam;
  vec3 rd = normalize(b.xyz / b.w - a.xyz / a.w);

  // the debug path: a via stack straight down to the gate (x = z = 0), drawn where it passes closest to this ray
  vec2 oxz = ro.xz, dxz = rd.xz;
  float tp = max(0.0, -dot(oxz, dxz) / max(dot(dxz, dxz), 1e-9));
  float yp = ro.y + tp * rd.y;
  float dp = length(oxz + tp * dxz);
  float aap = max(tp * uPixAng, 1e-5);
  // a hairline at any distance (the path is a line, not a column); from far away it is the cluster's copper point
  float rp = aap * mix(0.75, 3.0, smoothstep(30.0, 300.0, uCam.y));
  float path = (1.0 - smoothstep(rp - aap, rp + aap, dp)) * step(0.0, yp) * step(yp, ${(VIA_LAYERS[0].y + 2).toFixed(1)}) * step(0.0, tp);

  vec3 col = vec3(0.0); float acc = 0.0;
  bool pathDone = false;
  float lit = 1.0; // each layer further down sits darker: the stack reads as depth
  for (int i = 0; i < NL; i++) {
    float y = LY[i];
    float above = uCam.y - y;
    if (!pathDone && yp > y) {
      col += (1.0 - acc) * uPathCol * path; acc += (1.0 - acc) * path; pathDone = true;
    }
    if (above <= 0.0 || rd.y >= 0.0) continue;  // passed: the layer is behind the camera
    float near = smoothstep(0.015, 0.12, above / max(uCam.y, 1e-4)); // a layer thins out as the camera crosses it
    float depth = lit;
    // as the camera nears a layer it stops dimming those below, over a wide window (camera from 2.5× to 1.02× the
    // layer's height: ~0.5 s even at the dive's top speed), so a crossing never flashes the layers beneath
    lit *= mix(1.0, 0.55, smoothstep(0.02, 0.6, above / max(uCam.y, 1e-4)));
    // at speed, each layer is also sampled a little above itself: it stretches along the fall axis (no streaks)
    for (int k = 0; k < 3; k++) {
      float lift = float(k) * uSpeed * LT[i];
      if (k > 0 && uSpeed < 0.02) break;
      float t = (y + lift - ro.y) / rd.y;
      if (t <= 0.0) continue;
      vec3 p = ro + rd * t;
      float aa = max(t * uPixAng, 1e-5);
      // a layer brightens only as it resolves (tracks well apart on screen): the descent opens dark and calm,
      // and each layer comes up as the camera approaches it
      float resolve = 1.0 - smoothstep(0.03, 0.09, aa / LP[i]); // only once tracks sit well apart: no shimmer at speed
      vec2 r = routing(p.xz, i, aa) * near * resolve * (k == 0 ? 1.0 : 0.15 / float(k));
      float al = max(r.x * 0.5, r.y * 0.9);                        // dim fill, fine bright outline
      vec3 c = vec3(LB[i] * depth) * (r.x * 0.1 + r.y * 1.6);
      if (i == NL - 2 && k == 0) {
        // the gate's contact, where the debug path lands: a small copper square on the poly
        float dc = max(abs(p.x), abs(p.z)) - 0.04;
        float fill = 1.0 - smoothstep(-aa, aa, dc), edge = 1.0 - smoothstep(0.0, aa * 1.3, abs(dc));
        // site: an outlined copper contact · trailer: a lit point (failure red, resolving to white)
        vec3 pc = mix(uCopper * (0.12 + 0.9 * edge), uContact * (0.75 + 0.25 * edge), uPointOn);
        c = mix(c, pc, max(fill, edge));
        al = max(al, max(fill * 0.8, edge));
      }
      col += (1.0 - acc) * c;
      acc += (1.0 - acc) * al;
    }
  }
  if (!pathDone) { col += (1.0 - acc) * uPathCol * path; acc += (1.0 - acc) * path; }
  // below everything: the substrate, near black
  col += (1.0 - acc) * vec3(0.006);
  // desktop: the layout dims behind the text column (the path itself never does)
  if (uFadeX > 0.0) col = mix(col * mix(0.3, 1.0, smoothstep(uFadeX - 0.12, uFadeX + 0.08, vUv.x)), col, path);
  // the trailer's point: a crisp disc and a short, soft falloff (one point of light, not a bloom)
  if (uDot.z > 0.0) {
    float r = length(gl_FragCoord.xy - uDot.xy);
    float core = 1.0 - smoothstep(uDot.z - 1.0, uDot.z + 1.0, r);
    float fall = exp(-max(0.0, r - uDot.z) / (uDot.z * 1.6)) * 0.35;
    col = mix(col, uPointCol, clamp(core + fall, 0.0, 1.0));
  }
  gl_FragColor = vec4(col * uFade, uFade); // premultiplied, over the (fading) die
}`;

const ONE = new Vector3(1, 1, 1);

export function createDescent() {
  const u = {
    uInvVP: { value: new Matrix4() },
    uCam: { value: new Vector3() },
    uFade: { value: 0 },
    uSpeed: { value: 0 },
    uPixAng: { value: 0.001 },
    uCopper: { value: new Vector3(0.578, 0.191, 0.044) }, // #C8793B, linear
    uPathCol: { value: new Vector3(0.578, 0.191, 0.044) },
    uPointCol: { value: new Vector3(1, 1, 1) },
    uPointOn: { value: 0 },
    uDot: { value: new Vector3(0, 0, 0) },
    uContact: { value: new Vector3(0.05, 0.05, 0.05) },
    uFadeX: { value: 0.42 },
  };
  const mat = new ShaderMaterial({
    uniforms: u,
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: FRAG,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    premultipliedAlpha: true,
  });
  const mesh = new Mesh(new PlaneGeometry(2, 2), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  mesh.visible = false;
  const view = new Matrix4(), vp = new Matrix4();
  return {
    mesh,
    /** trailer styling: the path's colour, and the contact as a lit point of a given colour (null = the site look) */
    /** trailer: a point of light at canvas px (x, y from the bottom), radius px (0 = off) */
    dot(x: number, y: number, r: number) {
      u.uDot.value.set(x, y, r);
    },
    /** trailer: the gate contact drawn dark (its point of light comes from dot()) */
    contactDark() {
      u.uPointOn.value = 1;
      u.uContact.value.set(0.05, 0.05, 0.05);
    },
    style(path: Vector3 | null, point: Vector3 | null) {
      u.uPathCol.value.copy(path ?? u.uCopper.value);
      u.uPointOn.value = 0;
      if (point) u.uPointCol.value.copy(point); // the colour of the trailer's point of light (dot())
    },
    /** camera in µm around the gate: same orientation and projection as the film camera, at `dist` µm from the gate */
    update(fade: number, proj: Matrix4, quat: Quaternion, dir: Vector3, distUm: number, speed: number, pixAng: number, fadeX: number) {
      u.uFadeX.value = fadeX;
      mesh.visible = fade > 0.001;
      if (!mesh.visible) return;
      u.uFade.value = fade;
      u.uCam.value.copy(dir).multiplyScalar(distUm);
      view.compose(u.uCam.value, quat, ONE).invert();
      vp.multiplyMatrices(proj, view);
      u.uInvVP.value.copy(vp).invert();
      u.uSpeed.value = speed;
      u.uPixAng.value = pixAng;
    },
  };
}
