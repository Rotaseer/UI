import type { ReactNode } from "react";
import { StatusIcon } from "../icons";
import "./primitives.css";

export function StatusStrip({ label = "Status", children }: { label?: string; children: ReactNode }) {
  return <div className="status-strip" role="list" aria-label={label}>{children}</div>;
}

interface CardProps {
  title: string;
  label: string;
  tone: string;
  detail?: string;
}

// One tile of the strip: a title, a state word with its icon and one line of detail.
export function StatusCard({ title, label, tone, detail }: CardProps) {
  return (
    <div className={`status-card state-${tone}`} role="listitem">
      <span className="status-title">{title}</span>
      <span className="status-value"><StatusIcon tone={tone} />{label}</span>
      {detail && <span className="status-detail" title={detail}>{detail}</span>}
    </div>
  );
}
