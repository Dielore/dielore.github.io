import { site, metaFor, normalizePath } from "./content";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

export function headTags(path: string): string {
  const m = metaFor(path);
  const p = normalizePath(path);
  const url = site.site.origin + (p === "/" || p === "/404" ? "/" : p + "/");
  const notFound = p === "/404";
  return [
    `<title>${esc(m.title)}</title>`,
    `<meta name="description" content="${esc(m.description)}">`,
    notFound ? `<meta name="robots" content="noindex">` : `<link rel="canonical" href="${url}">`,
    `<meta property="og:site_name" content="Dielore">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:title" content="${esc(m.title)}">`,
    `<meta property="og:description" content="${esc(m.description)}">`,
    ...(notFound ? [] : [`<meta property="og:url" content="${url}">`]),
    `<meta name="twitter:card" content="summary">`,
    `<script type="application/ld+json">${ld(p)}</script>`,
  ].join("\n    ");
}

/** Structured data: the organization on every page; the founder as a Person on About. Facts from content only. */
function ld(p: string) {
  const org = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: site.site.name,
    url: site.site.origin + "/",
    logo: site.site.origin + "/brand/dielore-symbol-white-on-ink.svg",
    email: site.site.email,
    description: site.site.descriptor,
    sameAs: [site.links.linkedinCompany, site.links.github],
  };
  const person = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: "Khush Satyaprakash Jaisinghani",
    jobTitle: "Founder",
    worksFor: { "@type": "Organization", name: site.site.name },
    affiliation: { "@type": "CollegeOrUniversity", name: "National Institute of Technology Warangal" }, // a current student, not an alumnus
    sameAs: [site.links.linkedinFounder],
  };
  return JSON.stringify(p === "/about" ? [org, person] : org).replace(/</g, "\\u003c");
}
