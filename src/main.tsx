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
