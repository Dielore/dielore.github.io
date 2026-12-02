import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { BrowserRouter } from "./router";
import "./styles/generated/tokens.css";
import "./styles/generated/bundle.css";
import "./styles/fonts.css";
import "./styles/site.css";
import "./styles/pages.css";
import { App } from "./App";
import { preload } from "./routes";
import { reducedMotion } from "./scroll";
import { hasWebGL2 } from "./world/store";
import { warmTextures } from "./world/texjob";

// Home: the 3D starts with the page, not after React: textures in their worker at once, its code right after the
// first paint.
if (location.pathname === "/" && !reducedMotion() && hasWebGL2()) {
  warmTextures();
  requestAnimationFrame(() => setTimeout(() => void Promise.all([import("./world/World"), import("detect-gpu")]).catch(() => undefined)));
}
await preload(location.pathname); // the prerendered page hydrates without suspending
const root = document.getElementById("root")!;
const tree = (
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>
);
if (root.firstElementChild) hydrateRoot(root, tree);
else createRoot(root).render(tree);
