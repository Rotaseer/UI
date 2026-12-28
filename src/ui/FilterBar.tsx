import type { ReactNode } from "react";
import "./primitives.css";

interface Props {
  label: string;
  query: string;
  onQuery: (value: string) => void;
  placeholder?: string;
  onClear?: () => void;
  children?: ReactNode;
}

// A search box, extra controls such as selects, and a Clear button that shows only when something is set.
export function FilterBar({ label, query, onQuery, placeholder, onClear, children }: Props) {
  return (
    <div className="filter-bar ui-filter-bar" role="search" aria-label={label}>
      <label className="search">
        <span className="field-label">Search</span>
        <input type="search" name="query" value={query} onChange={(event) => onQuery(event.target.value)} placeholder={placeholder} />
      </label>
      {children}
      {onClear && <button type="button" className="button clear" onClick={onClear}>Clear filters</button>}
    </div>
  );
}

export function SelectField({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: Array<{ value: string; label: string }> }) {
  return (
    <label className="select">
      <span className="field-label">{label}</span>
      <select name="filter" value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}
