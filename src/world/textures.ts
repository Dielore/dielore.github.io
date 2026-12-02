// Main-thread side: asks the worker for texture data and wraps it in three.js DataTextures.
import { DataTexture, LinearMipmapLinearFilter, LinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, SRGBColorSpace, UnsignedByteType } from "three";
import type { Maps } from "./texgen";

export { DIE_MM, padPositions } from "./texgen";

function tex(data: Uint8Array, size: number, srgb: boolean, repeat = false) {
  const t = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

export type WorldTextures = {
  albedo: DataTexture;
  normal: DataTexture;
  orm: DataTexture;
  thick: DataTexture;
  aniso: DataTexture;
  ceramicNormal: DataTexture;
  shadow: DataTexture;
  layers: DataTexture;
};

export function generateTextures(dieSize: number, layerSize: number): Promise<WorldTextures> {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL("./texture.worker.ts", import.meta.url), { type: "module" });
    w.onerror = (e) => reject(e);
    w.onmessage = (e: MessageEvent<{ die: Maps; ceramic: { size: number; data: Uint8Array }; shadow: { size: number; data: Uint8Array }; layers: { size: number; data: Uint8Array } }>) => {
      const { die, ceramic, shadow, layers } = e.data;
      w.terminate();
      resolve({
        albedo: tex(die.albedo, die.size, true),
        normal: tex(die.normal, die.size, false),
        orm: tex(die.orm, die.size, false),
        thick: tex(die.thick, die.size, false),
        aniso: tex(die.aniso, die.size, false),
        ceramicNormal: tex(ceramic.data, ceramic.size, false, true),
        shadow: tex(shadow.data, shadow.size, false),
        layers: tex(layers.data, layers.size, false), // palette written as-is (see World.tsx), so no colour conversion
      });
    };
    w.postMessage({ die: dieSize, layers: layerSize });
  });
}
