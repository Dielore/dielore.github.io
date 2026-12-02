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
import { lite } from "./lite";

// Home: the 3D starts with the page, not after React: textures in their worker at once, its code right after the
// first paint.
if (!lite && location.pathname === "/" && !reducedMotion() && hasWebGL2()) {
  warmTextures();
  requestAnimationFrame(() => setTimeout(() => void Promise.all([import("./world/World"), import("detect-gpu")]).catch(() => undefined)));
}
// the prerendered page hydrates without suspending (no top-level await; a failed chunk still hydrates)
void preload(location.pathname)
  .catch(() => undefined)
  .then(() => {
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
  });
