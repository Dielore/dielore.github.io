import type { MouseEvent, ReactNode } from "react";
import { useSlit } from "../slit";
import { preload } from "../routes";

type Common = { children: ReactNode; className?: string };

/** Internal link: real <a href>, navigates through the slit. */
export function SlitLink({ to, children, className, ...rest }: Common & { to: string } & React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  const { go } = useSlit();
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(to);
  };
  return (
    <a href={to} className={className} onClick={onClick} onMouseEnter={() => preload(to)} onFocus={() => preload(to)} onTouchStart={() => preload(to)} {...rest}>
      {children}
    </a>
  );
}

/** External link. A null href renders a visible [FILL] placeholder instead of a guessed URL. */
export function ExtLink({ href, children, className }: Common & { href: string | null }) {
  if (!href) {
    return (
      <span className={`${className ?? ""} is-fill`}>
        {children} <span className="fill-tag">[FILL]</span>
      </span>
    );
  }
  return (
    <a href={href} className={className} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}
