import { useId, type ReactNode } from "react";
import "./primitives.css";

interface Props {
  title: ReactNode;
  actions?: ReactNode;
  sub?: ReactNode;
  id?: string;
  children: ReactNode;
}

export function Panel({ title, actions, sub, id, children }: Props) {
  const heading = useId();
  return (
    <section className="panel ui-panel" id={id} aria-labelledby={heading}>
      <div className="panel-head">
        <h2 id={heading}>{title}</h2>
        {actions}
      </div>
      {sub && <p className="panel-sub">{sub}</p>}
      {children}
    </section>
  );
}
