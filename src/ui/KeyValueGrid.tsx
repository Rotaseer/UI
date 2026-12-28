import type { ReactNode } from "react";
import "./primitives.css";

export interface KeyValue {
  label: string;
  value: ReactNode;
}

// Label and value pairs in a responsive grid. Items without a value are skipped.
export function KeyValueGrid({ items, label }: { items: KeyValue[]; label?: string }) {
  return (
    <dl className="ui-kv" aria-label={label}>
      {items.filter((item) => item.value !== undefined && item.value !== null && item.value !== false && item.value !== "").map((item) => (
        <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>
      ))}
    </dl>
  );
}
