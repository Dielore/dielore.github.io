// Generates all procedural textures off the main thread, so mounting the world never blocks scrolling or input.
import { dieMaps, ceramicNormal, contactShadow, layoutLayers } from "./texgen";

self.onmessage = (e: MessageEvent<{ die: number; layers: number }>) => {
  const { die, layers } = e.data;
  const m = dieMaps(die);
  const out = {
    die: m,
    ceramic: { size: 256, data: ceramicNormal(256) },
    shadow: { size: 256, data: contactShadow(256) },
    layers: { size: layers, data: layoutLayers(layers) },
  };
  const transfer = [m.albedo, m.normal, m.orm, m.thick, m.aniso, out.ceramic.data, out.shadow.data, out.layers.data].map((a) => a.buffer);
  (self as unknown as Worker).postMessage(out, transfer);
};
