// Chapters 2–3: the storm. One trail = one failing test (842), K particles per trail by quality tier.
// Analytic, not simulated: every particle's position is a function of (seed, story t, ambient time), so scrubbing the
// scroll backwards replays exactly. Trails rise out of the die surface, flip to fail red when their test fails during
// the night, settle into the three signature clusters (412 / 273 / 157) with a slight spring overshoot, then cluster 1
// turns copper (the one highlight) and collapses to a point: the entrance of the debug path.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, NormalBlending, Points, ShaderMaterial, Vector3 } from "three";
import { TRAILS, N_TRAILS, CLUSTER_POS, NIGHT_T0, NIGHT_T1 } from "./stormData";

void AdditiveBlending; // never additive: crisp, no glow (Brand: data particles)

const VERT = /* glsl */ `
attribute vec3 aSeed;  // x, z (mm on the die), phase
attribute vec2 aInfo;  // fail time (0..1 of the night), cluster index
attribute float aK;    // 0 = head of the trail … 1 = tail
uniform float uT; uniform float uTime; uniform float uSize; uniform float uDpr;
uniform vec3 uC0; uniform vec3 uC1; uniform vec3 uC2;
uniform vec3 uIdle; uniform vec3 uFail; uniform vec3 uHi; uniform float uFadeX;
varying vec3 vCol; varying float vA;

vec3 flow(vec2 s, float ph, float tau) {
  float a = tau * 0.9 + ph * 6.2831;
  float x = s.x + 0.5 * sin(a + s.y * 1.3) + 0.22 * sin(tau * 0.41 + ph * 11.0);
  float z = s.y + 0.5 * cos(a * 0.83 + s.x * 1.1) + 0.22 * cos(tau * 0.37 + ph * 7.0);
  float y = 0.16 + 0.24 * (0.5 + 0.5 * sin(tau * 0.6 + ph * 17.0));
  return vec3(x, y, z);
}
float easeOutBack(float x) { float c1 = 1.15; float c3 = c1 + 1.0; float u = x - 1.0; return 1.0 + c3 * u * u * u + c1 * u * u; }

void main() {
  float t = uT;
  float ph = aSeed.z;
  float emerge = smoothstep(0.105 + ph * 0.035, 0.15 + ph * 0.035, t);
  float tau = t * 28.0 + uTime * 0.12;
  vec3 head = flow(aSeed.xy, ph, tau);
  vec3 storm = flow(aSeed.xy, ph, tau - aK * 0.55);
  vec3 surface = vec3(aSeed.x + (storm.x - head.x) * 0.2, 0.004, aSeed.y + (storm.z - head.z) * 0.2);
  vec3 p = mix(surface, storm, emerge);

  int c = int(aInfo.y + 0.5);
  vec3 cc = c == 0 ? uC0 : (c == 1 ? uC1 : uC2);
  // radius independent of angle (and uniform over a disc): a correlated radius lays the trails out as spiral arms,
  // which read as a pinwheel symbol mid-collapse. Never let a cluster form a figure.
  float ang = ph * 6.2831 + tau * 0.12;
  float rad = 0.1 + 0.3 * sqrt(fract(sin(ph * 91.73 + 4.1) * 43758.5453));
  vec3 orbit = cc + vec3(cos(ang) * rad, 0.1 + 0.2 * fract(ph * 3.7), sin(ang) * rad) + (storm - head) * 0.3;
  float m = easeOutBack(smoothstep(0.24, 0.32, t));
  p = mix(p, orbit, m);

  float collapse = smoothstep(0.36, 0.41, t);
  if (c == 0) p = mix(p, uC0 + vec3(0.0, 0.03, 0.0), collapse);

  float night = clamp((t - ${NIGHT_T0.toFixed(3)}) / ${(NIGHT_T1 - NIGHT_T0).toFixed(3)}, 0.0, 1.0);
  vec3 col = mix(uIdle, uFail, step(aInfo.x, night));
  float hi = smoothstep(0.31, 0.33, t);
  float a = smoothstep(0.1, 0.115, t) * (1.0 - aK * 0.65);
  if (c == 0) col = mix(col, uHi, hi);
  else a *= mix(1.0, 0.4, hi) * (1.0 - collapse);

  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  // keep the text column clear: trails fade out behind the headline (desktop)
  float sx = gl_Position.x / gl_Position.w * 0.5 + 0.5;
  if (uFadeX > 0.0 && c != 0) a *= smoothstep(uFadeX - 0.1, uFadeX + 0.06, sx);
  vCol = col; vA = a;
  float pulse = c == 0 ? 1.0 + collapse * (4.5 + 0.8 * sin(uTime * 2.2)) : 1.0;
  gl_PointSize = uSize * uDpr * pulse;
}`;

const FRAG = /* glsl */ `
varying vec3 vCol; varying float vA;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  if (dot(d, d) > 0.25 || vA < 0.01) discard;
  gl_FragColor = vec4(vCol, vA);
}`;

export function createStorm(perTrail: number) {
  const n = N_TRAILS * perTrail;
  const seed = new Float32Array(n * 3), info = new Float32Array(n * 2), k = new Float32Array(n), pos = new Float32Array(n * 3);
  let i = 0;
  for (let tr = 0; tr < N_TRAILS; tr++) {
    const T = TRAILS[tr];
    for (let j = 0; j < perTrail; j++, i++) {
      seed.set([T.x, T.z, T.ph], i * 3);
      info.set([T.tf, T.cluster], i * 2);
      k[i] = perTrail > 1 ? j / (perTrail - 1) : 0;
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3)); // unused (positions are analytic) but required
  g.setAttribute("aSeed", new BufferAttribute(seed, 3));
  g.setAttribute("aInfo", new BufferAttribute(info, 2));
  g.setAttribute("aK", new BufferAttribute(k, 1));
  const c = (x: number, z: number, y = 0.2) => new Vector3(x, y, z);
  const mat = new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: NormalBlending,
    uniforms: {
      uT: { value: 0 },
      uTime: { value: 0 },
      uSize: { value: perTrail > 100 ? 1.6 : perTrail > 10 ? 2.0 : 3.0 },
      uDpr: { value: 1 },
      uFadeX: { value: 0.4 },
      uC0: { value: c(...CLUSTER_POS[0]) },
      uC1: { value: c(...CLUSTER_POS[1]) },
      uC2: { value: c(...CLUSTER_POS[2]) },
      uIdle: { value: new Color("#9A9AA0") },
      uFail: { value: new Color("#F0565B") },
      uHi: { value: new Color("#C8793B") },
    },
  });
  const points = new Points(g, mat);
  points.frustumCulled = false;
  points.visible = false;
  return {
    points,
    update(t: number, time: number, dpr: number, fadeX: number) {
      mat.uniforms.uFadeX.value = fadeX;
      points.visible = t > 0.1 && t < 0.74;
      mat.uniforms.uT.value = t;
      mat.uniforms.uTime.value = time;
      mat.uniforms.uDpr.value = dpr;
    },
    clusterWorld(i: number) {
      return c(CLUSTER_POS[i][0], CLUSTER_POS[i][1], 0.45);
    },
  };
}
