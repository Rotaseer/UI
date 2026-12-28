import type { KeyboardEvent, ReactNode } from "react";
import "./primitives.css";

export interface TabItem<T extends string = string> {
  id: T;
  label: ReactNode;
  count?: number;
}

interface Props<T extends string> {
  tabs: Array<TabItem<T>>;
  value: T;
  onChange: (id: T) => void;
  label: string;
}

// Button ids are tab-button-<id> and the panels they control are tab-<id>.
export function tabPanelProps(id: string, active: string) {
  return { id: `tab-${id}`, role: "tabpanel", "aria-labelledby": `tab-button-${id}`, hidden: active !== id };
}

// Roving tabindex: only the selected tab is in the tab order, arrows move between tabs.
export function Tabs<T extends string>({ tabs, value, onChange, label }: Props<T>) {
  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    onChange(tabs[next].id);
    document.getElementById(`tab-button-${tabs[next].id}`)?.focus();
  };
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {tabs.map((item, index) => (
        <button key={item.id} type="button" role="tab" id={`tab-button-${item.id}`} aria-controls={`tab-${item.id}`} aria-selected={value === item.id}
          tabIndex={value === item.id ? 0 : -1} className="tab" onClick={() => onChange(item.id)} onKeyDown={(event) => move(event, index)}>
          {item.label}{item.count !== undefined && <span className="tab-count">{item.count}</span>}
        </button>
      ))}
    </div>
  );
}
