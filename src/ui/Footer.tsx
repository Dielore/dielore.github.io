import { site } from "../content";
import { ExtLink } from "./links";
import { Lockup } from "./Logo";

export function Footer() {
  return (
    <footer className="footer">
      <div className="footer__in">
        <div className="footer__brand">
          <Lockup height={20} width={112} alt="dielore" />
          <span className="dl-label dl-label--footer">{site.site.footerTag}</span>
        </div>
        <ul className="footer__links">
          <li><ExtLink href={site.links.linkedinCompany}>LinkedIn</ExtLink></li>
          <li><ExtLink href={site.links.github}>GitHub</ExtLink></li>
          <li><ExtLink href={site.links.linkedinFounder}>Founder on LinkedIn</ExtLink></li>
          <li><a href={`mailto:${site.site.email}`}>{site.site.email}</a></li>
          {/* X: [FILL] handle goes here once it exists */}
        </ul>
      </div>
    </footer>
  );
}
