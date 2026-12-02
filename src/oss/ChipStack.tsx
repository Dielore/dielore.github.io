// Open source · chip-01, exploded (lazy chunk; WebGL only on Home and here). Eleven IHP SG13G2 layers as thin slabs:
// monochrome, each with procedural routing in its own direction and pitch (placeholder geometry: layer names are
// from the PDK, the patterns are illustrative). Lit by a procedural studio environment (no HDR download); the
// passivated die top carries thin-film iridescence (iridescence moment 3 of 3).
// The page drives it: explode(p) from scroll, select(i) from hover / click / keyboard. Labels are DOM (the page
// positions them from project()). Render loop only while visible; steps DPR down if frames run slow.
import { useEffect, useRef } from "react";
import {
  BoxGeometry, CanvasTexture, ExtrudeGeometry, Path, Shape, Color, DirectionalLight, Group, LinearSRGBColorSpace, MathUtils, Mesh, MeshPhysicalMaterial,
  MeshStandardMaterial, HemisphereLight, PerspectiveCamera, Raycaster, RepeatWrapping, Scene, SRGBColorSpace, Vector2, Vector3, WebGLRenderer,
} from "three";

export type StackApi = {
  explode: (p: number) => void;
  select: (i: number | null) => void;
  /** screen position (canvas px) of each layer's label anchor (right edge, front) */
  anchors: () => { x: number; y: number }[];
  pick: (x: number, y: number) => number | null;
};

const SIZE = 10, T = 0.32; // slab size and thickness (illustrative units)
function pattern(i: number, n: number) {
  // monochrome routing: tracks in alternating directions, pitch shrinking toward the transistors, random breaks
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#29292c";
  g.fillRect(0, 0, 256, 256);
  if (i === 0 || i === n - 1) return c; // substrate / pad ring: plain (the ring is drawn by its own geometry)
  const pitch = 3 + (i / n) * 13, horizontal = i % 2 === 0;
  let s = i * 97.13;
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  g.fillStyle = "#b4b4ba";
  for (let k = 0; k * pitch < 256; k++) {
    let x = -r() * 40;
    while (x < 256) {
      const len = 15 + r() * 90, w = pitch * (0.35 + 0.2 * r());
      if (r() > 0.18) horizontal ? g.fillRect(x, k * pitch, len, w) : g.fillRect(k * pitch, x, w, len);
      x += len + pitch * (1 + r() * 2);
    }
  }
  return c;
}

/** A square frame (the pad ring), extruded: outer and inner side lengths, thickness. */
function frameGeo(outer: number, inner: number, t: number) {
  const o = outer / 2, n = inner / 2;
  const sh = new Shape([new Vector2(-o, -o), new Vector2(o, -o), new Vector2(o, o), new Vector2(-o, o)]);
  sh.holes.push(new Path([new Vector2(-n, -n), new Vector2(-n, n), new Vector2(n, n), new Vector2(n, -n)]));
  const g = new ExtrudeGeometry(sh, { depth: t, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  g.translate(0, -t / 2, 0);
  return g;
}

export default function ChipStack({ layers, onReady, onFail, api }: { layers: string[]; onReady: () => void; onFail: () => void; api: { current: StackApi | null } }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current!;
    // our own context (one call; null without WebGL, then the SVG stack is shown instead)
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("webgl2", { antialias: true, alpha: true, powerPreference: "high-performance" });
    if (!ctx) return onFail();
    const gl = new WebGLRenderer({ canvas, context: ctx, antialias: true, alpha: true });
    gl.debug.checkShaderErrors = import.meta.env.DEV;
    gl.setClearColor(0x000000, 0);
    gl.domElement.style.cssText = "display:block;width:100%;height:100%";
    el.appendChild(gl.domElement);
    let dprCap = Math.min(1.5, window.devicePixelRatio || 1);
    const size = () => {
      gl.setPixelRatio(dprCap);
      gl.setSize(el.clientWidth, el.clientHeight, false);
      cam.aspect = el.clientWidth / Math.max(1, el.clientHeight);
      // narrow stages: the stack sits left of centre so its labels fit beside it
      const shift = el.clientWidth < 560 ? el.clientWidth * 0.17 : 0;
      cam.setViewOffset(el.clientWidth, el.clientHeight, shift, 0, el.clientWidth, el.clientHeight);
      cam.updateProjectionMatrix();
    };
    const scene = new Scene();
    // a small studio rig (no environment map to prefilter): a soft sky/ground fill, a key from the front left, a rim
    const key = new DirectionalLight(0xffffff, 2.2);
    key.position.set(-6, 10, 8);
    const rim = new DirectionalLight(0xffffff, 1.4);
    rim.position.set(8, 6, -10);
    scene.add(key, rim, new HemisphereLight(0xffffff, 0x202022, 0.9));
    const cam = new PerspectiveCamera(28, 1, 0.1, 200);
    const stack = new Group();
    scene.add(stack);
    const n = layers.length;
    const lin = (v: number) => new Color().setRGB(v, v, v, LinearSRGBColorSpace);
    const slabs: Mesh[] = [];
    const makeSlab = (name: string, i: number) => {
      const top = i === n - 2; // TopMetal2 sits under the passivation; the substrate is the die body
      const tex = new CanvasTexture(pattern(i, n));
      tex.colorSpace = SRGBColorSpace;
      tex.wrapS = tex.wrapT = RepeatWrapping;
      tex.anisotropy = 4;
      const face = i === 0
        ? Object.assign(new MeshPhysicalMaterial({ color: lin(0.05), roughness: 0.18, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05, iridescence: 0.85, iridescenceIOR: 1.8 }), { iridescenceThicknessMinimum: 200, iridescenceThicknessMaximum: 700 })
        : new MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.35, transparent: true, opacity: top ? 0.96 : 0.92 });
      const side = new MeshStandardMaterial({ color: lin(0.08), roughness: 0.6, metalness: 0.3 });
      const ring = name === "pad ring";
      const m = ring
        ? new Mesh(frameGeo(SIZE * 1.1, SIZE * 0.9, T * 0.8), new MeshStandardMaterial({ color: lin(0.5), roughness: 0.35, metalness: 0.6 }))
        : new Mesh(new BoxGeometry(SIZE, i === 0 ? T * 2.4 : T, SIZE), [side, side, face, side, side, side]);
      m.userData.i = i;
      stack.add(m);
      slabs.push(m);
      gl.initTexture(tex);
    };
    const ray = new Raycaster();
    let explode = 0, sel: number | null = null, selS = 0, view = 0;
    const base = (i: number) => (i === 0 ? -T * 0.7 : i * T * 1.05);
    api.current = {
      explode: (p) => {
        explode = p;
      },
      select: (i) => {
        sel = i;
      },
      anchors: () =>
        slabs.map((m, i) => {
          // beside the stack: the right-most projected corner of this layer, its height on screen
          let best = { x: -1e9, y: 0 };
          for (const [cx, cz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
            const v = new Vector3((cx * SIZE) / 2, i === 0 ? T * 1.2 : T / 2, (cz * SIZE) / 2).add(m.position).applyMatrix4(stack.matrixWorld).project(cam);
            const x = ((v.x + 1) / 2) * el.clientWidth;
            if (x > best.x) best = { x, y: ((1 - v.y) / 2) * el.clientHeight };
          }
          return best;
        }),
      pick: (x, yy) => {
        ray.setFromCamera(new Vector2((x / el.clientWidth) * 2 - 1, -(yy / el.clientHeight) * 2 + 1), cam);
        const hit = ray.intersectObjects(slabs, true)[0];
        let o = hit?.object;
        while (o && o.userData.i === undefined) o = o.parent!;
        return o ? (o.userData.i as number) : null;
      },
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(el);

    let raf = 0, last = 0, visible = true, ready = false, slow = 0, built = false, alive = true;
    const io = new IntersectionObserver((es) => {
      visible = es.some((e) => e.isIntersecting);
      cancelAnimationFrame(raf);
      if (visible && built) raf = requestAnimationFrame(frame);
    });
    io.observe(el);
    // setup in small steps, one per frame (never a long task while the visitor scrolls): a small prefiltered studio
    // environment, then one layer per frame, then the shaders compile in parallel before the first frame is drawn
    const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
    (async () => {
      await nextFrame();
      if (!alive) return;
      for (let i = 0; i < n; i++) {
        await nextFrame();
        if (!alive) return;
        makeSlab(layers[i], i);
      }
      await gl.compileAsync(scene, cam).catch(() => undefined);
      if (!alive) return;
      built = true;
      if (visible) raf = requestAnimationFrame(frame);
    })();
    const t0 = performance.now();
    function frame(now: number) {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      if (last && now - last > 22) slow++;
      else slow = Math.max(0, slow - 1);
      if (slow > 45 && dprCap > 1) { dprCap = 1; size(); slow = 0; } // step down at once, even at rest
      last = now;
      const time = (now - t0) / 1000;
      selS += ((sel === null ? 0 : 1) - selS) * Math.min(1, dt * 5);
      view += (explode - view) * Math.min(1, dt * 8);
      slabs.forEach((m, i) => {
        m.position.y = base(i) + view * i * 0.95;
        // the selected layer slides out toward the viewer; the others recede a little
        const on = sel === i ? selS : 0;
        m.position.x = on * 2.2;
        m.position.z = on * 2.2;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mt) => "opacity" in mt && (mt.opacity = sel === null || sel === i ? 0.94 : MathUtils.lerp(0.94, 0.3, selS)));
      });
      // camera: a calm three-quarter view with a slow orbit; it rises as the stack opens
      const h = 3 + view * (n * 0.95) * 0.5;
      const a = 0.78 + Math.sin(time * 0.12) * 0.12;
      const d = 30 + view * 16;
      cam.position.set(Math.sin(a) * d, h + 12 + view * 6, Math.cos(a) * d);
      cam.lookAt(0, h, 0);
      stack.updateMatrixWorld();
      gl.render(scene, cam);
      if (!ready) {
        ready = true;
        onReady();
      }
      raf = requestAnimationFrame(frame);
    }
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      api.current = null;
      gl.dispose();
      gl.domElement.remove();
    };
  }, [layers, onReady, api]);
  return <div ref={host} className="stack3d__canvas" aria-hidden="true" />;
}
