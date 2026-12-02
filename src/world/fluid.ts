// Small GPU stable-fluids solver (semi-Lagrangian advection, vorticity confinement, Jacobi pressure).
// Drives the X-ray probe: the dye field is the lens mask, the velocity field gives it a liquid edge.
import {
  Camera,
  HalfFloatType,
  LinearFilter,
  Mesh,
  PlaneGeometry,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type Texture,
  type WebGLRenderer,
} from "three";

const VERT = /* glsl */ `
varying vec2 vUv; varying vec2 vL; varying vec2 vR; varying vec2 vT; varying vec2 vB;
uniform vec2 texelSize;
void main() {
  vUv = uv;
  vL = vUv - vec2(texelSize.x, 0.0); vR = vUv + vec2(texelSize.x, 0.0);
  vT = vUv + vec2(0.0, texelSize.y); vB = vUv - vec2(0.0, texelSize.y);
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const HEAD = `precision highp float;
varying vec2 vUv; varying vec2 vL; varying vec2 vR; varying vec2 vT; varying vec2 vB;\n`;

const FRAG = {
  splat: HEAD + `uniform sampler2D uTarget; uniform float aspect; uniform vec3 color; uniform vec2 point; uniform float radius; uniform float disc;
void main() {
  vec2 p = vUv - point; p.x *= aspect;
  vec3 base = texture2D(uTarget, vUv).xyz;
  if (disc > 0.5) { float d = 1.0 - smoothstep(radius * 0.82, radius, length(p)); gl_FragColor = vec4(max(base, color * d), 1.0); }
  else { float g = exp(-dot(p, p) / radius); gl_FragColor = vec4(base + color * g, 1.0); }
}`,
  advect: HEAD + `uniform sampler2D uVelocity; uniform sampler2D uSource; uniform vec2 velTexel; uniform float dt; uniform float dissipation;
void main() {
  vec2 coord = vUv - dt * texture2D(uVelocity, vUv).xy * velTexel;
  gl_FragColor = texture2D(uSource, coord) / (1.0 + dissipation * dt);
}`,
  divergence: HEAD + `uniform sampler2D uVelocity;
void main() {
  vec2 C = texture2D(uVelocity, vUv).xy;
  float L = texture2D(uVelocity, vL).x; float R = texture2D(uVelocity, vR).x;
  float T = texture2D(uVelocity, vT).y; float B = texture2D(uVelocity, vB).y;
  if (vL.x < 0.0) L = -C.x; if (vR.x > 1.0) R = -C.x; if (vT.y > 1.0) T = -C.y; if (vB.y < 0.0) B = -C.y;
  gl_FragColor = vec4(0.5 * (R - L + T - B), 0.0, 0.0, 1.0);
}`,
  curl: HEAD + `uniform sampler2D uVelocity;
void main() {
  float L = texture2D(uVelocity, vL).y; float R = texture2D(uVelocity, vR).y;
  float T = texture2D(uVelocity, vT).x; float B = texture2D(uVelocity, vB).x;
  gl_FragColor = vec4(0.5 * (R - L - T + B), 0.0, 0.0, 1.0);
}`,
  vorticity: HEAD + `uniform sampler2D uVelocity; uniform sampler2D uCurl; uniform float curl; uniform float dt;
void main() {
  float L = texture2D(uCurl, vL).x; float R = texture2D(uCurl, vR).x;
  float T = texture2D(uCurl, vT).x; float B = texture2D(uCurl, vB).x; float C = texture2D(uCurl, vUv).x;
  vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
  force /= length(force) + 0.0001; force *= curl * C; force.y *= -1.0;
  vec2 vel = texture2D(uVelocity, vUv).xy + force * dt;
  gl_FragColor = vec4(clamp(vel, -1000.0, 1000.0), 0.0, 1.0);
}`,
  pressure: HEAD + `uniform sampler2D uPressure; uniform sampler2D uDivergence;
void main() {
  float L = texture2D(uPressure, vL).x; float R = texture2D(uPressure, vR).x;
  float T = texture2D(uPressure, vT).x; float B = texture2D(uPressure, vB).x;
  gl_FragColor = vec4((L + R + B + T - texture2D(uDivergence, vUv).x) * 0.25, 0.0, 0.0, 1.0);
}`,
  gradient: HEAD + `uniform sampler2D uPressure; uniform sampler2D uVelocity;
void main() {
  float L = texture2D(uPressure, vL).x; float R = texture2D(uPressure, vR).x;
  float T = texture2D(uPressure, vT).x; float B = texture2D(uPressure, vB).x;
  gl_FragColor = vec4(texture2D(uVelocity, vUv).xy - vec2(R - L, T - B), 0.0, 1.0);
}`,
  scale: HEAD + `uniform sampler2D uTex; uniform float value; void main() { gl_FragColor = value * texture2D(uTex, vUv); }`,
  // The drop: an area-preserving ellipse stretched along its velocity, its surface displaced by the flow (wobble,
  // trailing) plus a short dye tail. Soft edge so its gradient can drive refraction.
  lens: HEAD + `uniform sampler2D uVelocity; uniform sampler2D uDye; uniform vec2 center; uniform float radius; uniform vec2 vel;
uniform float aspect; uniform float wob; uniform float time; uniform vec2 velTexel; uniform float on;
void main() {
  vec2 p = vUv - center; p.x *= aspect;
  vec2 v = texture2D(uVelocity, vUv).xy * velTexel; v.x *= aspect;
  vec2 disp = v * wob;
  disp *= min(1.0, radius * 0.18 / max(length(disp), 1e-6)); // the flow ripples the surface; it never tears the drop
  p -= disp;
  float sp = length(vel);
  vec2 dir = sp > 1e-5 ? vel / sp : vec2(1.0, 0.0);
  float st = 1.0 + min(sp * 1.6, 0.55);
  vec2 q = vec2(dot(p, dir) / st, dot(p, vec2(-dir.y, dir.x)) * sqrt(st));
  q.x += radius * min(sp * 0.9, 0.25) * (q.x < 0.0 ? 0.6 : 0.0); // fuller at the leading edge, tapering behind
  float a = atan(q.y, q.x);
  float r = radius * (1.0 + 0.035 * sin(a * 3.0 + time * 2.1) + 0.025 * sin(a * 5.0 - time * 1.4));
  float d = length(q) - r;
  float drop = 1.0 - smoothstep(-radius * 0.1, radius * 0.1, d);
  float tail = smoothstep(0.55, 1.0, texture2D(uDye, vUv).r) * 0.62; // a short tapering smear behind the drop
  gl_FragColor = vec4(max(drop, tail) * on, 0.0, 0.0, 1.0);
}`,
};

type Pass = keyof typeof FRAG;

class Double {
  read: WebGLRenderTarget;
  write: WebGLRenderTarget;
  constructor(w: number, h: number) {
    this.read = rt(w, h);
    this.write = rt(w, h);
  }
  swap() {
    [this.read, this.write] = [this.write, this.read];
  }
  dispose() {
    this.read.dispose();
    this.write.dispose();
  }
}
function rt(w: number, h: number) {
  return new WebGLRenderTarget(w, h, { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
}

export type Splat = { x: number; y: number; dx: number; dy: number; lens: number; r?: number };

export class FluidSim {
  private gl: WebGLRenderer;
  private scene = new Scene();
  private cam = new Camera();
  private quad: Mesh;
  private mats: Record<Pass, ShaderMaterial>;
  private vel!: Double;
  private dye!: Double;
  private pres!: Double;
  private div!: WebGLRenderTarget;
  private curlRt!: WebGLRenderTarget;
  private simTexel = new Vector2();
  private dyeTexel = new Vector2();
  private aspect = 1;
  private lensRt!: WebGLRenderTarget;
  constructor(gl: WebGLRenderer, private simRes: number, private dyeRes: number) {
    this.gl = gl;
    this.mats = Object.fromEntries(
      (Object.keys(FRAG) as Pass[]).map((k) => [k, new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG[k], uniforms: {}, depthTest: false, depthWrite: false })]),
    ) as Record<Pass, ShaderMaterial>;
    this.quad = new Mesh(new PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  /** Compiles every pass for a render target (how they really run), without blocking where the GPU allows it. */
  compile() {
    const s = new Scene();
    for (const m of Object.values(this.mats)) {
      const q = new Mesh(this.quad.geometry, m);
      q.frustumCulled = false;
      s.add(q);
    }
    const prev = this.gl.getRenderTarget();
    this.gl.setRenderTarget(this.div);
    const p = this.gl.compileAsync(s, this.cam);
    this.gl.setRenderTarget(prev);
    return p;
  }

  resize(width: number, height: number) {
    this.aspect = width / height;
    const dims = (res: number) => (this.aspect >= 1 ? [Math.round(res * this.aspect), res] : [res, Math.round(res / this.aspect)]);
    const [sw, sh] = dims(this.simRes);
    const [dw, dh] = dims(this.dyeRes);
    this.dispose();
    this.vel = new Double(sw, sh);
    this.pres = new Double(sw, sh);
    this.dye = new Double(dw, dh);
    this.div = rt(sw, sh);
    this.lensRt = rt(dw, dh);
    this.curlRt = rt(sw, sh);
    this.simTexel.set(1 / sw, 1 / sh);
    this.dyeTexel.set(1 / dw, 1 / dh);
  }

  /** The lens mask (drop + tail), screen space. */
  get texture(): Texture {
    return this.lensRt.texture;
  }

  private run(pass: Pass, target: WebGLRenderTarget, uniforms: Record<string, unknown>, texel = this.simTexel) {
    const m = this.mats[pass];
    // Mutate in place: three keeps a reference to the uniforms object from first compile.
    (m.uniforms.texelSize ??= { value: texel }).value = texel;
    for (const [k, v] of Object.entries(uniforms)) (m.uniforms[k] ??= { value: v }).value = v;
    this.quad.material = m;
    this.gl.setRenderTarget(target);
    this.gl.render(this.scene, this.cam);
  }

  step(dt: number, splats: Splat[], lensRadius: number, drop: { x: number; y: number; vx: number; vy: number; on: number; time: number; r: number }) {
    const gl = this.gl;
    const prev = gl.getRenderTarget();
    const auto = gl.autoClear;
    gl.autoClear = false;
    for (const s of splats) {
      this.run("splat", this.vel.write, { uTarget: this.vel.read.texture, aspect: this.aspect, color: new Vector3(s.dx, s.dy, 0), point: new Vector2(s.x, s.y), radius: s.r ?? 0.0009, disc: 0 });
      this.vel.swap();
      if (s.lens > 0) {
        this.run("splat", this.dye.write, { uTarget: this.dye.read.texture, aspect: this.aspect, color: new Vector3(s.lens, s.lens, s.lens), point: new Vector2(s.x, s.y), radius: lensRadius, disc: 1 }, this.dyeTexel);
        this.dye.swap();
      }
    }
    this.run("curl", this.curlRt, { uVelocity: this.vel.read.texture });
    this.run("vorticity", this.vel.write, { uVelocity: this.vel.read.texture, uCurl: this.curlRt.texture, curl: 20, dt });
    this.vel.swap();
    this.run("divergence", this.div, { uVelocity: this.vel.read.texture });
    this.run("scale", this.pres.write, { uTex: this.pres.read.texture, value: 0.8 });
    this.pres.swap();
    for (let i = 0; i < 16; i++) {
      this.run("pressure", this.pres.write, { uPressure: this.pres.read.texture, uDivergence: this.div.texture });
      this.pres.swap();
    }
    this.run("gradient", this.vel.write, { uPressure: this.pres.read.texture, uVelocity: this.vel.read.texture });
    this.vel.swap();
    this.run("advect", this.vel.write, { uVelocity: this.vel.read.texture, uSource: this.vel.read.texture, velTexel: this.simTexel, dt, dissipation: 0.9 });
    this.vel.swap();
    this.run("advect", this.dye.write, { uVelocity: this.vel.read.texture, uSource: this.dye.read.texture, velTexel: this.simTexel, dt, dissipation: 7.0 }, this.dyeTexel);
    this.dye.swap();
    this.run("lens", this.lensRt, {
      uVelocity: this.vel.read.texture, uDye: this.dye.read.texture, center: new Vector2(drop.x, drop.y), radius: drop.r,
      vel: new Vector2(drop.vx * this.aspect, drop.vy), aspect: this.aspect, wob: 0.06, time: drop.time, velTexel: this.simTexel, on: drop.on,
    }, this.dyeTexel);
    gl.setRenderTarget(prev);
    gl.autoClear = auto;
  }

  dispose() {
    this.vel?.dispose();
    this.dye?.dispose();
    this.pres?.dispose();
    this.div?.dispose();
    this.curlRt?.dispose();
    this.lensRt?.dispose();
  }
}
