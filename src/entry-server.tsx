import { renderToString } from "react-dom/server";
import { StaticRouter } from "./router";
import { App } from "./App";
import { headTags } from "./head";
import { KNOWN_ROUTES } from "./content";
import { registerPages } from "./routes";
import Home from "./pages/Home";
import HowItWorks from "./pages/HowItWorks";
import OpenSource from "./pages/OpenSource";
import Log from "./pages/Log";
import About from "./pages/About";
import Contact from "./pages/Contact";
import NotFound from "./pages/NotFound";

registerPages({ "/": Home, "/how-it-works": HowItWorks, "/open-source": OpenSource, "/log": Log, "/about": About, "/contact": Contact, "/404": NotFound });

export function render(path: string) {
  const html = renderToString(
    <StaticRouter location={path}>
      <App />
    </StaticRouter>,
  );
  return { html, head: headTags(path) };
}

export const routes = [...KNOWN_ROUTES, "/404"];
