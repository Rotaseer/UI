import type { NodeKind, TreeFilter } from "../mapData";
import { NO_FILTER } from "../mapData";
import "./resources.css";

export const ZOOM_STEPS = [0.6, 0.8, 1, 1.2];

interface Props {
  filter: TreeFilter;
  onFilter: (filter: TreeFilter) => void;
  kinds: Array<{ kind: NodeKind; label: string }>;
  zoom: number;
  onZoom: (zoom: number) => void;
  onFit?: () => void;
  matched: number;
  total: number;
}

// Search, a kind select, "only failing" and zoom for the resource tree.
export function TreeFilters({ filter, onFilter, kinds, zoom, onZoom, onFit, matched, total }: Props) {
  const active = filter.query !== "" || filter.kind !== "all" || filter.onlyFailing;
  const index = ZOOM_STEPS.indexOf(zoom);
  const step = (direction: 1 | -1) => onZoom(ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, Math.max(0, (index < 0 ? 2 : index) + direction))]);
  return (
    <div className="tree-filters" role="search" aria-label="Filter the resource tree">
      <label className="tree-search">
        <span className="sr-only">Search the tree by name</span>
        <input type="search" name="tree-query" value={filter.query} placeholder="Search by name" onChange={(event) => onFilter({ ...filter, query: event.target.value })} />
      </label>
      <label className="tree-kind">
        <span className="sr-only">Show one kind</span>
        <select name="tree-kind" value={filter.kind} onChange={(event) => onFilter({ ...filter, kind: event.target.value as TreeFilter["kind"] })}>
          <option value="all">All kinds</option>
          {kinds.map((item) => <option key={item.kind} value={item.kind}>{item.label}</option>)}
        </select>
      </label>
      <button type="button" className={`tree-toggle${filter.onlyFailing ? " on" : ""}`} aria-pressed={filter.onlyFailing} onClick={() => onFilter({ ...filter, onlyFailing: !filter.onlyFailing })}>
        Only failing
      </button>
      {active && <button type="button" className="tree-clear" onClick={() => onFilter(NO_FILTER)}>Clear</button>}
      <p className="tree-count" role="status" aria-live="polite">{active ? `${matched} of ${total} match` : `${total} ${total === 1 ? "object" : "objects"}`}</p>
      <div className="tree-zoom" role="group" aria-label="Zoom">
        <button type="button" onClick={() => step(-1)} disabled={index === 0} aria-label="Zoom out" title="Zoom out">-</button>
        <button type="button" className="tree-zoom-value" onClick={() => onZoom(1)} aria-label={`Zoom ${Math.round(zoom * 100)} percent. Reset to 100.`} title="Reset zoom">{Math.round(zoom * 100)}%</button>
        {onFit && <button type="button" className="tree-fit" onClick={onFit} aria-label="Fit the tree to the width" title="Fit the tree to the width">Fit</button>}
        <button type="button" onClick={() => step(1)} disabled={index === ZOOM_STEPS.length - 1} aria-label="Zoom in" title="Zoom in">+</button>
      </div>
    </div>
  );
}
