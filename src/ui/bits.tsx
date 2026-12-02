import type { ReactNode } from "react";
import { Typed } from "../motion";

export const Label = ({ children, strong, className = "" }: { children: ReactNode; strong?: boolean; className?: string }) => (
  <span className={`dl-label${strong ? " dl-label--strong" : ""} ${className}`}>
    {typeof children === "string" ? <Typed text={children} /> : children}
  </span>
);

export type Status = "dev" | "planned" | "pass" | "fail";
const statusClass: Record<Status, string> = { dev: "dl-pill--dev", planned: "dl-pill--planned", pass: "dl-pill--pass", fail: "dl-pill--fail" };
export const Pill = ({ status, children }: { status: Status; children: ReactNode }) => (
  <span className={`dl-pill ${statusClass[status]}`}>{children}</span>
);

export const Still = ({ label }: { label: string }) => (
  <div className="still" role="img" aria-label={label}>
    <Label>{label}</Label>
  </div>
);
