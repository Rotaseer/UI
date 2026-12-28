import type { ReactNode } from "react";
import { StatusIcon } from "../icons";
import "./primitives.css";

export interface Crumb {
  label: ReactNode;
  href?: string;
}

interface Props {
  title: ReactNode;
  crumbs?: Crumb[];
  status?: { tone: string; label: string };
  toolbar?: ReactNode;
  children?: ReactNode;
}

// The head of a page: breadcrumbs, the h1, a status chip and a slot for toolbar buttons.
export function PageHeader({ title, crumbs, status, toolbar, children }: Props) {
  return (
    <header className="ui-page-header">
      {crumbs && crumbs.length > 0 && (
        <nav className="ui-crumbs" aria-label="Breadcrumb">
          <ol>
            {crumbs.map((crumb, index) => {
              const last = index === crumbs.length - 1;
              return (
                <li key={index} aria-current={last ? "page" : undefined}>
                  {crumb.href && !last ? <a href={crumb.href}>{crumb.label}</a> : <span>{crumb.label}</span>}
                </li>
              );
            })}
          </ol>
        </nav>
      )}
      <div className="ui-page-title">
        <h1 tabIndex={-1}>{title}</h1>
        {status && <span className={`ui-chip state-${status.tone}`}><StatusIcon tone={status.tone} />{status.label}</span>}
        {toolbar && <div className="ui-toolbar" role="toolbar" aria-label="Actions">{toolbar}</div>}
      </div>
      {children && <p className="ui-page-sub">{children}</p>}
    </header>
  );
}
