// Main-thread side: asks the worker for texture data and wraps it in three.js DataTextures.
import { DataTexture, LinearMipmapLinearFilter, LinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, SRGBColorSpace, UnsignedByteType } from "three";
import { rawTextures } from "./texjob";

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

export function generateTextures(size: number): Promise<WorldTextures> {
  return rawTextures(size).then(({ die, ceramic, shadow, layers }) => ({
    albedo: tex(die.albedo, die.size, true),
    normal: tex(die.normal, die.size, false),
    orm: tex(die.orm, die.size, false),
    thick: tex(die.thick, die.size, false),
    aniso: tex(die.aniso, die.size, false),
    ceramicNormal: tex(ceramic.data, ceramic.size, false, true),
    shadow: tex(shadow.data, shadow.size, false),
    layers: tex(layers.data, layers.size, false), // palette written as-is (see World.tsx), so no colour conversion
  }));
}
