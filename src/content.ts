import site from "../content/site.json";
import buildlog from "../content/buildlog.json";

export { site, buildlog };
export type RoutePath = keyof typeof site.meta;
export const KNOWN_ROUTES = Object.keys(site.meta).filter((p) => p !== "/404");

export function normalizePath(p: string): string {
  const clean = p.replace(/\/+$/, "") || "/";
  return KNOWN_ROUTES.includes(clean) ? clean : "/404";
}

export function metaFor(path: string) {
  return site.meta[normalizePath(path) as RoutePath];
}

export function mailto(subject: string, body = ""): string {
  const q = `subject=${encodeURIComponent(subject)}${body ? `&body=${encodeURIComponent(body)}` : ""}`;
  return `mailto:${site.site.email}?${q}`;
}
