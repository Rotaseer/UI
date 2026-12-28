import "./shell.css";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { StatusIcon } from "../icons";
import { plural } from "../ui";
import type { PodFacts } from "../pages/overview/attention";

// Small pieces every list page shares: a side filter group, a view switch, a star,
// a pod meter and a persisted view choice. Styles are in shell.css.

export interface FacetOption { value: string; label: string; count: number }

// One choice per group. A second click on the same box clears it.
export function FacetGroup({ title, name, options, selected, onPick }: { title: string; name: string; options: FacetOption[]; selected: string; onPick: (value: string) => void }) {
  if (options.length === 0) return null;
  return (
    <fieldset className="facet">
      <legend>{title}</legend>
      {options.map((option) => {
        const checked = selected === option.value;
        const idle = option.count === 0 && !checked;
        return (
          <label key={option.value} className={`facet-option${idle ? " is-empty" : ""}`}>
            <input type="checkbox" name={name} value={option.value} checked={checked} disabled={idle} onChange={() => onPick(checked ? "" : option.value)} />
            <span className="facet-label" title={option.label}>{option.label}</span>
            <span className="facet-count">{option.count}</span>
          </label>
        );
      })}
    </fieldset>
  );
}

export function ViewSwitch<T extends string>({ value, options, onChange }: { value: T; options: Array<{ id: T; label: string }>; onChange: (value: T) => void }) {
  return (
    <div className="view-switch" role="group" aria-label="View">
      {options.map((option) => (
        <button key={option.id} type="button" className="button small" aria-pressed={value === option.id} onClick={() => onChange(option.id)}>{option.label}</button>
      ))}
    </div>
  );
}

// Remembers the chosen view in local storage and falls back when the stored word is not allowed.
export function usePersistedView<T extends string>(key: string, allowed: readonly T[], fallback: T): [T, (value: T) => void] {
  const [view, setView] = useState<T>(() => {
    try {
      const stored = window.localStorage.getItem(key);
      return allowed.includes(stored as T) ? (stored as T) : fallback;
    } catch { return fallback; }
  });
  const pick = (next: T) => {
    setView(next);
    try { window.localStorage.setItem(key, next); } catch { /* storage off */ }
  };
  return [view, pick];
}

export function StarButton({ on, name, onToggle }: { on: boolean; name: string; onToggle: () => void }) {
  return (
    <button type="button" className={`star${on ? " is-on" : ""}`} aria-pressed={on} aria-label={`${on ? "Unstar" : "Star"} ${name}`} title={on ? "Remove from favorites" : "Add to favorites"} onClick={onToggle}>
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.5l-3.8 2 .7-4.3-3.1-3 4.3-.6z" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /></svg>
    </button>
  );
}

// "14 of 16 pods on the new value", with a bar. Says so when no pod has a known value age.
export function PodMeter({ facts, consumers }: { facts?: PodFacts; consumers?: number }) {
  if (!facts) return <span className="quiet">Reading pods</span>;
  if (facts.tracked === 0) return <span className="quiet">{consumers ? "No pod value age yet" : "No consumers"}</span>;
  const ratio = Math.round((facts.current / facts.tracked) * 100);
  const text = `${facts.current} of ${plural(facts.tracked, "pod")} on the new value`;
  return (
    <span className={`pod-meter${facts.old > 0 ? " is-behind" : ""}`} title={text}>
      <span className="pod-meter-bar" aria-hidden="true"><span style={{ width: `${ratio}%` }} /></span>
      <span className="pod-meter-text">{facts.old > 0 && <StatusIcon tone="pending" />}{text}</span>
    </span>
  );
}

export function RowCheck({ checked, label, onChange }: { checked: boolean; label: string; onChange: (checked: boolean) => void }) {
  return <input type="checkbox" name="select-row" className="row-check" checked={checked} aria-label={label} onChange={(event) => onChange(event.target.checked)} />;
}

// A select all box that shows a dash when only some rows are picked.
export function SelectAll({ total, picked, label, onChange }: { total: number; picked: number; label: string; onChange: (all: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = picked > 0 && picked < total; }, [picked, total]);
  return <input ref={ref} type="checkbox" name="select-all" className="row-check" checked={total > 0 && picked === total} disabled={total === 0} aria-label={label} onChange={(event) => onChange(event.target.checked)} />;
}

export function SearchField({ label, value, placeholder, onChange }: { label: string; value: string; placeholder: string; onChange: (value: string) => void }) {
  return (
    <label className="search">
      <span className="sr-only">{label}</span>
      <input type="search" name="query" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} />
    </label>
  );
}

export function FilterSidebar({ children }: { children: ReactNode }) {
  return <aside className="facets" aria-label="Filters">{children}</aside>;
}
