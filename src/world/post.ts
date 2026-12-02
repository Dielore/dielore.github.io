// One composite pass (no post-processing library): the scene renders into a multisampled half-float target with
// depth; a single fullscreen shader then applies, in order: liquid-lens refraction (driven by the fluid's dye field),
// macro depth of field (depth-based circle of confusion, golden-angle gather), chromatic aberration at the lens rim only,
// a meniscus highlight, film grain, tone mapping, and dither against banding.
import {
  DepthTexture,
  HalfFloatType,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type Texture,
  type WebGLRenderer,
} from "three";

const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const FRAG = /* glsl */ `
uniform sampler2D tColor; uniform sampler2D tDepth; uniform sampler2D tMask; uniform sampler2D tDie;
uniform vec2 uRes; uniform float uNear; uniform float uFar; uniform float uFocus; uniform float uDofK; uniform float uDofMax;
uniform float uGrain; uniform float uTime; uniform float uRefract; uniform float uCA; uniform float uFluid; uniform float uRimLight;
uniform float uDpr;
varying vec2 vUv;

float linDepth(float d) { float z = d * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
float coc(vec2 uv) { float z = linDepth(texture2D(tDepth, uv).r); return clamp(abs(z - uFocus) / max(z, 1e-4) * uDofK, 0.0, uDofMax); }
float hash(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }

void main() {
  vec2 px = 1.0 / uRes;
  vec2 uv = vUv;
  vec2 off = vec2(0.0); vec2 g = vec2(0.0); float rim = 0.0; float lens = 0.0;
  if (uFluid > 0.5) {
    float s = 5.0 * uDpr; // a wider gradient stencil: a smoother rim normal, so the fringe never follows pixel noise
    float d = texture2D(tDie, uv).r; // the drop, projected from die UV space (only ever on the silicon)
    g = vec2(texture2D(tDie, uv + vec2(px.x * s, 0.0)).r - texture2D(tDie, uv - vec2(px.x * s, 0.0)).r,
             texture2D(tDie, uv + vec2(0.0, px.y * s)).r - texture2D(tDie, uv - vec2(0.0, px.y * s)).r);
    lens = smoothstep(0.3, 0.7, d);
    off = -g * uRefract * lens;              // a drop bends light most at its rim
    rim = clamp(length(g) * 2.2, 0.0, 1.0) * (1.0 - smoothstep(0.6, 0.85, d)) * smoothstep(0.25, 0.45, d); // a narrow band at the edge
  }
  vec2 suv = uv + off;

  // depth of field
  vec4 col = texture2D(tColor, suv);
  float c = coc(suv) * uDpr;
  if (TAPS > 0 && c > 0.6) {
    vec4 acc = col; float wsum = 1.0;
    for (int i = 0; i < TAPS; i++) {
      float fi = float(i) + 0.5;
      float r = sqrt(fi / float(TAPS)) * c;
      float a = fi * 2.39996;
      vec2 o = vec2(cos(a), sin(a)) * r * px;
      float tc = coc(suv + o) * uDpr;
      float w = smoothstep(r - 1.0, r + 1.0, tc + 0.5); // only gather from samples whose own blur reaches here
      acc += texture2D(tColor, suv + o) * w; wsum += w;
    }
    col = acc / wsum;
  }

  // chromatic aberration only where the drop's surface bends sharply
  if (rim > 0.01) {
    // each channel is an average of three taps along the bend, so fine layout under the rim never sparkles
    float r = (texture2D(tColor, uv + off * (1.0 + uCA * 0.5)).r + texture2D(tColor, uv + off * (1.0 + uCA)).r + texture2D(tColor, uv + off * (1.0 + uCA * 1.5)).r) / 3.0;
    float b = (texture2D(tColor, uv + off * (1.0 - uCA * 0.5)).b + texture2D(tColor, uv + off * (1.0 - uCA)).b + texture2D(tColor, uv + off * (1.0 - uCA * 1.5)).b) / 3.0;
    col.r = mix(col.r, r, rim); col.b = mix(col.b, b, rim);
    vec2 n = normalize(-g + 1e-6);
    col.rgb += rim * rim * uRimLight * max(0.0, dot(n, normalize(vec2(-0.55, 0.85)))) * col.a;
  }

  // film grain (luma-weighted), then tone map + output encoding, then dither
  float lum = dot(col.rgb, vec3(0.2126, 0.7152, 0.0722));
  float n = hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5;
  col.rgb += col.rgb * n * uGrain * (1.2 - lum);
  // colour is premultiplied (transparent ground): un-premultiply for tone mapping + sRGB, then re-premultiply,
  // otherwise the sRGB curve brightens anti-aliased edges into a halo on light grounds
  float a = col.a;
  gl_FragColor = vec4(col.rgb / max(a, 1e-4), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb += (hash(gl_FragCoord.yx + 7.0 + uTime) - 0.5) / 255.0;
  gl_FragColor = vec4(gl_FragColor.rgb * a, a);
}`;

export type PostParams = { scissor?: { y: number; w: number; h: number }; near: number; far: number; focus: number; dofK: number; dofMax: number; grain: number; time: number; refract: number; ca: number; fluid: boolean; rimLight: number; mask: Texture | null; dpr: number };

export class Post {
  private rt: WebGLRenderTarget;
  private scene = new Scene();
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mat: ShaderMaterial;
  private dieRt = new WebGLRenderTarget(4, 4);
  private dieMat = new ShaderMaterial({
    uniforms: { uMask: { value: null as Texture | null } },
    vertexShader: `varying vec2 vUv; varying float vUp; void main() { vUv = uv; vUp = normal.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    // (the die's top face, or the closed lid's, which carries the die's UVs; outside the die's footprint there is no drop)
    fragmentShader: `uniform sampler2D uMask; varying vec2 vUv; varying float vUp; void main() { vec2 k = step(vec2(0.0), vUv) * step(vUv, vec2(1.0)); gl_FragColor = vec4(texture2D(uMask, vUv).r * step(0.5, vUp) * k.x * k.y, 1.0, 0.0, 1.0); }`,
  });
  constructor(samples: number, taps: number) {
    this.rt = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples, depthTexture: new DepthTexture(4, 4) });
    this.mat = new ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      defines: { TAPS: taps },
      toneMapped: true,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      premultipliedAlpha: true,
      uniforms: {
        tColor: { value: this.rt.texture }, tDepth: { value: this.rt.depthTexture }, tMask: { value: null }, tDie: { value: this.dieRt.texture },
        uRes: { value: new Vector2(4, 4) }, uNear: { value: 0.1 }, uFar: { value: 100 }, uFocus: { value: 1 },
        uDofK: { value: 0 }, uDofMax: { value: 0 }, uGrain: { value: 0 }, uTime: { value: 0 }, uRefract: { value: 0 },
        uCA: { value: 0 }, uFluid: { value: 0 }, uRimLight: { value: 0 }, uDpr: { value: 1 },
      },
    });
    const q = new Mesh(new PlaneGeometry(2, 2), this.mat);
    q.frustumCulled = false;
    this.scene.add(q);
  }
  /** Compiles the scene's programs for the target they really render into (a render target, not the screen: tone
   *  mapping and output encoding differ, so they are different programs), plus the composite. With
   *  KHR_parallel_shader_compile this never blocks the main thread. */
  compile(gl: WebGLRenderer, scene: Scene, camera: Camera) {
    gl.setRenderTarget(this.rt);
    const a = gl.compileAsync(scene, camera); // programs are created synchronously here, for this target
    gl.setRenderTarget(this.dieRt);
    const die = new Scene().add(Object.assign(new Mesh(new PlaneGeometry(1, 1), this.dieMat), { frustumCulled: false }));
    const b = gl.compileAsync(die, camera);
    gl.setRenderTarget(null);
    return Promise.all([a, b, gl.compileAsync(this.scene, this.cam)]);
  }
  setSize(w: number, h: number) {
    if (this.rt.width !== w || this.rt.height !== h) {
      this.rt.setSize(w, h);
      this.dieRt.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
    }
    this.mat.uniforms.uRes.value.set(w, h);
  }
  render(gl: WebGLRenderer, scene: Scene, camera: Camera, p: PostParams) {
    const u = this.mat.uniforms;
    u.uNear.value = p.near; u.uFar.value = p.far; u.uFocus.value = p.focus; u.uDofK.value = p.dofK; u.uDofMax.value = p.dofMax;
    u.uGrain.value = p.grain; u.uTime.value = p.time; u.uRefract.value = p.refract; u.uCA.value = p.ca;
    u.uFluid.value = p.fluid && p.mask ? 1 : 0; u.tMask.value = p.mask; u.uRimLight.value = p.rimLight; u.uDpr.value = p.dpr;
    gl.setClearColor(0x000000, 0);
    if (p.fluid) {
      // die-only coverage (layer 1), half resolution, so the liquid lens is confined to the silicon
      const prevMask = camera.layers.mask, prevOverride = scene.overrideMaterial;
      camera.layers.set(1);
      this.dieMat.uniforms.uMask.value = p.mask;
      scene.overrideMaterial = this.dieMat;
      gl.setRenderTarget(this.dieRt);
      gl.clear();
      gl.render(scene, camera);
      camera.layers.mask = prevMask;
      scene.overrideMaterial = prevOverride;
    }
    gl.setRenderTarget(this.rt);
    gl.clear();
    gl.render(scene, camera);
    gl.setRenderTarget(null);
    gl.setScissorTest(false);
    gl.clear();
    if (p.scissor) {
      // clip the composite to the pinned hero so nothing draws behind the chapters that follow it
      gl.setScissor(0, p.scissor.y, p.scissor.w, p.scissor.h);
      gl.setScissorTest(true);
    }
    gl.render(this.scene, this.cam);
    gl.setScissorTest(false);
  }
  dispose() {
    this.rt.dispose();
    this.dieRt.dispose();
    this.dieMat.dispose();
    this.mat.dispose();
  }
}
