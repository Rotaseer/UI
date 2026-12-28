import { useEffect, useMemo, useState } from "react";
import { rotationState, verdictLabel, verdictTone } from "./format";
import { Id } from "./Id";
import { StatusIcon } from "./icons";
import { credentialHref } from "./route";
import type { Credential, CredentialSummary } from "./types";
import { ProviderBadge, plural } from "./ui";
import { BulkBar } from "./pages/credentials/BulkBar";
import { CredentialMenu, CredentialSync, useActionPanel, type PanelRequest } from "./pages/credentials/CredentialActions";
import {
  NO_CREDENTIAL_FILTERS, credentialLabels, facetOptions, filterCredentialList, isFiltered, rolloutsOf,
  type CredentialFilters, type FilterGroup,
} from "./pages/credentials/credentialFilters";
import { useFavorites } from "./pages/credentials/favorites";
import { type PodFacts } from "./pages/overview/attention";
import { FacetGroup, FilterSidebar, PodMeter, RowCheck, SearchField, SelectAll, StarButton, ViewSwitch, usePersistedView } from "./shell/ListKit";
import "./pages/credentials/credentials.css";

export function filterCredentials(items: CredentialSummary[], verdict: string, query: string): CredentialSummary[] {
  return filterCredentialList(items, { ...NO_CREDENTIAL_FILTERS, verdict: verdict === "all" ? "" : verdict, query });
}

export type SortKey = "urgency" | "name" | "source" | "consumers" | "pods";

export const SORTS: Array<{ value: SortKey; label: string }> = [
  { value: "urgency", label: "Most urgent first" },
  { value: "name", label: "Name" },
  { value: "source", label: "Source" },
  { value: "consumers", label: "Most consumers" },
  { value: "pods", label: "Most pods behind" },
];

const URGENCY: Record<string, number> = { BLOCKED: 0, UNKNOWN: 1, NEEDS_STEPS: 2, SAFE: 3 };

export function sortCredentials(items: CredentialSummary[], key: SortKey, facts?: Record<string, PodFacts>): CredentialSummary[] {
  const byName = (a: CredentialSummary, b: CredentialSummary) => a.displayName.localeCompare(b.displayName);
  const compare: Record<SortKey, (a: CredentialSummary, b: CredentialSummary) => number> = {
    urgency: (a, b) => Number(!!b.rotationState) - Number(!!a.rotationState) || (URGENCY[a.verdict] ?? 9) - (URGENCY[b.verdict] ?? 9),
    name: () => 0,
    source: (a, b) => a.key.storeRef.localeCompare(b.key.storeRef),
    consumers: (a, b) => b.consumerCount - a.consumerCount,
    pods: (a, b) => (facts?.[b.id]?.old ?? 0) - (facts?.[a.id]?.old ?? 0),
  };
  return [...items].sort((a, b) => compare[key](a, b) || byName(a, b));
}

// The verdict tone names, as the status icon tones.
export const iconTone = (verdict: string): string => ({ safe: "ok", steps: "pending", blocked: "failed" })[verdictTone(verdict)] ?? "idle";

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function rotationTone(state: string): string {
  if (state === "RETIRE_READY" || state === "VERIFIED") return "ok";
  if (state === "STALLED") return "failed";
  return "pending";
}

export function RotationChip({ state }: { state?: string }) {
  if (!state) return <span className="quiet">None seen</span>;
  return <span className={`rotation-chip rotation-${rotationTone(state)}`}><span className="sr-only">Rotation </span>{sentence(rotationState(state))}</span>;
}

// "Auto", "Manual", "Auto and Manual" or "Not known" while the detail loads. ESO has no rollout.
export function rolloutText(item: CredentialSummary, detail?: Credential): string {
  if (item.origin === "eso") return "Through ESO";
  if (!detail) return "Not known";
  const values = rolloutsOf(detail);
  return values.length ? values.join(" and ") : "Not set";
}

interface RowProps {
  item: CredentialSummary;
  label: string;
  detail?: Credential;
  facts?: PodFacts;
  starred: boolean;
  picked: boolean;
  onStar: () => void;
  onPick: (picked: boolean) => void;
  openPanel: (request: PanelRequest) => void;
}

const sourceName = (item: CredentialSummary) => item.key.storeRef.split("/").slice(1).join("/") || item.key.storeRef;

// One credential as a tile. The title link covers the card, the buttons sit above it.
export function CredentialTile({ item, label, detail, facts, starred, picked, onStar, onPick, openPanel }: RowProps) {
  const tone = verdictTone(item.verdict);
  return (
    <li className={`obj-tile tone-${tone}${picked ? " is-picked" : ""}`}>
      <div className="obj-tile-head">
        <RowCheck checked={picked} label={`Select ${label}`} onChange={onPick} />
        <a className="obj-tile-link" href={credentialHref(item.id)}><Id text={item.displayName} /></a>
        {item.origin === "eso" && <span className="eso-tag" title="Syncs through External Secrets Operator">ESO</span>}
        <StarButton on={starred} name={label} onToggle={onStar} />
        <StatusIcon tone={iconTone(item.verdict)} />
      </div>
      <dl className="obj-facts">
        <div><dt>Source</dt><dd className="source-line" title={item.key.storeRef}><ProviderBadge provider={item.key.provider} /><code>{sourceName(item)}</code></dd></div>
        <div><dt>Rotate now</dt><dd title={verdictLabel(item.verdict)}><span className="verdict-tag">{verdictLabel(item.verdict)}</span></dd></div>
        <div><dt>Rotation</dt><dd><RotationChip state={item.rotationState} /></dd></div>
        <div><dt>Pods</dt><dd><PodMeter facts={facts} consumers={item.consumerCount} /></dd></div>
        <div><dt>Rollout</dt><dd title={rolloutText(item, detail)}>{rolloutText(item, detail)}</dd></div>
        <div><dt>Namespaces</dt><dd className="mono" title={item.namespaces.join(", ")}>{item.namespaces.length ? item.namespaces.join(", ") : "None"}</dd></div>
      </dl>
      {item.reason && <p className="obj-note" title={item.reason}>{item.reason}</p>}
      <div className="obj-tile-foot">
        <span className="obj-foot-text">{plural(item.bindingCount, "SyncedSecret")} · {plural(item.consumerCount, "consumer")}</span>
        <span className="obj-actions">
          <CredentialSync summary={item} label={label} detail={detail} openPanel={openPanel} />
          <CredentialMenu summary={item} label={label} detail={detail} openPanel={openPanel} />
        </span>
      </div>
    </li>
  );
}

function CredentialRow({ item, label, detail, facts, starred, picked, onStar, onPick, openPanel }: RowProps) {
  const tone = iconTone(item.verdict);
  return (
    <tr className={picked ? "is-picked" : undefined}>
      <td className="col-check"><RowCheck checked={picked} label={`Select ${label}`} onChange={onPick} /></td>
      <td className="col-star"><StarButton on={starred} name={label} onToggle={onStar} /></td>
      <td className="col-health"><span className={`state-${tone}`}><StatusIcon tone={tone} /><span className="sr-only">{verdictLabel(item.verdict)}</span></span></td>
      <td className="name-cell" data-label="Remote key">
        <a className="key-link" href={credentialHref(item.id)}><Id text={item.displayName} /></a>
        {item.origin === "eso" && <> <span className="eso-tag">ESO</span></>}
        {item.reason && <span className="sub clip" title={item.reason}>{item.reason}</span>}
      </td>
      <td data-label="Source"><span className="source-cell" title={item.key.storeRef}><ProviderBadge provider={item.key.provider} /><code>{sourceName(item)}</code></span></td>
      <td className="clip" data-label="Namespaces" title={item.namespaces.join(", ")}>{item.namespaces.length ? item.namespaces.map((ns) => <code key={ns} className="ns">{ns}</code>) : "None"}</td>
      <td data-label="Pods"><PodMeter facts={facts} consumers={item.consumerCount} /></td>
      <td data-label="Rollout">{rolloutText(item, detail)}</td>
      <td data-label="Rotation"><RotationChip state={item.rotationState} /></td>
      <td data-label="Rotate now"><span className={`verdict-tag tone-${verdictTone(item.verdict)}`}>{verdictLabel(item.verdict)}</span></td>
      <td className="col-actions">
        <span className="obj-actions">
          <CredentialSync summary={item} label={label} detail={detail} openPanel={openPanel} />
          <CredentialMenu summary={item} label={label} detail={detail} openPanel={openPanel} />
        </span>
      </td>
    </tr>
  );
}

function SummaryView({ rows, ...shared }: { rows: CredentialSummary[] } & Omit<ListShared, "view">) {
  const groups = ["BLOCKED", "UNKNOWN", "NEEDS_STEPS", "SAFE"].map((verdict) => ({ verdict, items: rows.filter((item) => item.verdict === verdict) })).filter((group) => group.items.length > 0);
  return (
    <div className="cred-summary">
      {groups.map(({ verdict, items }) => (
        <section key={verdict} className={`cred-group tone-${verdictTone(verdict)}`} aria-label={verdictLabel(verdict)}>
          <h2><StatusIcon tone={iconTone(verdict)} />{verdictLabel(verdict)}<span className="count">{plural(items.length, "credential")}</span></h2>
          <ul>
            {items.map((item) => {
              const picked = shared.selected.has(item.id);
              return (
                <li key={item.id} className={`cred-line${picked ? " is-picked" : ""}`}>
                  <RowCheck checked={picked} label={`Select ${shared.labels[item.id] ?? item.displayName}`} onChange={(next) => shared.onPick(item.id, next)} />
                  <span><a className="key-link" href={credentialHref(item.id)}><Id text={item.displayName} /></a>{item.origin === "eso" && <> <span className="eso-tag">ESO</span></>}</span>
                  <span className="why" title={item.reason}>{item.reason ?? rotationLabelOf(item)}</span>
                  <PodMeter facts={shared.facts?.[item.id]} consumers={item.consumerCount} />
                  <span className="obj-actions">
                    <CredentialSync summary={item} label={shared.labels[item.id]} detail={shared.details?.[item.id]} openPanel={shared.openPanel} />
                    <CredentialMenu summary={item} label={shared.labels[item.id]} detail={shared.details?.[item.id]} openPanel={shared.openPanel} />
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

const rotationLabelOf = (item: CredentialSummary) => (item.rotationState ? `Rotation: ${rotationState(item.rotationState)}` : "No rotation seen");

interface ListShared {
  view: "tiles" | "list" | "summary";
  labels: Record<string, string>;
  details?: Record<string, Credential>;
  facts?: Record<string, PodFacts>;
  selected: Set<string>;
  onPick: (id: string, picked: boolean) => void;
  openPanel: (request: PanelRequest) => void;
}

interface Props {
  items: CredentialSummary[];
  details?: Record<string, Credential>;
  facts?: Record<string, PodFacts>;
  initialVerdict?: string;
  initialFilters?: Partial<CredentialFilters>;
}

const VIEWS = ["tiles", "list", "summary"] as const;
export const CREDENTIALS_VIEW_KEY = "rotaseer.credentials.view";

const GROUPS: Array<{ group: FilterGroup; title: string }> = [
  { group: "verdict", title: "Rotate now" },
  { group: "state", title: "Rotation" },
  { group: "pods", title: "Pods" },
  { group: "provider", title: "Provider" },
  { group: "source", title: "Source" },
  { group: "namespace", title: "Namespace" },
  { group: "rollout", title: "Rollout" },
  { group: "origin", title: "Origin" },
];

export function CredentialList({ items, details, facts, initialVerdict = "all", initialFilters }: Props) {
  const [view, setView] = usePersistedView<"tiles" | "list" | "summary">(CREDENTIALS_VIEW_KEY, VIEWS, "tiles");
  const [filters, setFilters] = useState<CredentialFilters>({ ...NO_CREDENTIAL_FILTERS, verdict: initialVerdict === "all" ? "" : initialVerdict, ...initialFilters });
  const [sort, setSort] = useState<SortKey>("urgency");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const favorites = useFavorites();
  const panel = useActionPanel();
  const context = useMemo(() => ({ details, facts, starred: favorites.ids }), [details, facts, favorites.ids]);
  const set = (patch: Partial<CredentialFilters>) => setFilters((current) => ({ ...current, ...patch }));
  const shown = useMemo(() => sortCredentials(filterCredentialList(items, filters, context), sort, facts), [items, filters, context, sort, facts]);
  const labels = useMemo(() => credentialLabels(items), [items]);
  // A filter or search can hide a ticked row. Drop it, so the bulk bar only acts on what is shown.
  useEffect(() => {
    setSelected((current) => {
      const visible = new Set(shown.map((item) => item.id));
      const kept = [...current].filter((id) => visible.has(id));
      return kept.length === current.size ? current : new Set(kept);
    });
  }, [shown]);
  const pickedShown = shown.filter((item) => selected.has(item.id));
  const pick = (id: string, picked: boolean) => setSelected((current) => {
    const next = new Set(current);
    if (picked) next.add(id); else next.delete(id);
    return next;
  });
  const shared: ListShared = { view, labels, details, facts, selected, onPick: pick, openPanel: panel.open };
  const starCount = items.filter((item) => favorites.ids.has(item.id)).length;
  const row = (item: CredentialSummary): RowProps => ({
    item, label: labels[item.id], detail: details?.[item.id], facts: facts?.[item.id], starred: favorites.ids.has(item.id), picked: selected.has(item.id),
    onStar: () => favorites.toggle(item.id), onPick: (picked) => pick(item.id, picked), openPanel: panel.open,
  });

  return (
    <div className="list-view credential-list">
      <header className="page-head list-head">
        <div>
          <h1 tabIndex={-1}>Credentials</h1>
          <p>Each one is a remote key, with the SyncedSecrets, workloads and pods that read it.</p>
        </div>
      </header>

      <BulkBar selected={items.filter((item) => selected.has(item.id))} details={details} openPanel={panel.open} onClear={() => setSelected(new Set())} />

      <div className="list-layout">
        <FilterSidebar>
          {GROUPS.map(({ group, title }) => (
            <FacetGroup key={group} title={title} name={group} selected={filters[group]} onPick={(value) => set({ [group]: value } as Partial<CredentialFilters>)} options={facetOptions(items, filters, context, group)} />
          ))}
        </FilterSidebar>

        <div className="list-main">
          <div className="list-toolbar" role="search">
            <span className="pick-all"><SelectAll total={shown.length} picked={pickedShown.length} label="Select all shown credentials" onChange={(all) => setSelected((current) => { const next = new Set(current); for (const item of shown) { if (all) next.add(item.id); else next.delete(item.id); } return next; })} /></span>
            <SearchField label="Search credentials" value={filters.query} placeholder="Key, source or namespace" onChange={(query) => set({ query })} />
            <label className="select">
              <select name="sort" value={sort} onChange={(event) => setSort(event.target.value as SortKey)} aria-label="Sort by">
                {SORTS.map((option) => <option key={option.value} value={option.value}>Sort: {option.label}</option>)}
              </select>
            </label>
            <button type="button" className="star-filter" aria-pressed={filters.starred} onClick={() => set({ starred: !filters.starred })}>Starred {starCount}</button>
            <ViewSwitch value={view} onChange={setView} options={[{ id: "tiles", label: "Tiles" }, { id: "list", label: "List" }, { id: "summary", label: "Summary" }]} />
            <span className="result-chip" role="status">{shown.length} of {items.length}</span>
            {isFiltered(filters) && <button type="button" className="button small clear" onClick={() => setFilters(NO_CREDENTIAL_FILTERS)}>Clear filters</button>}
          </div>

          {shown.length === 0 ? (
            <div className="list-empty" role="status">
              <strong>{items.length === 0 ? "No credentials yet" : "No credentials match"}</strong>
              <p>{items.length === 0 ? "Rotaseer lists the remote keys that SyncedSecrets, or imported ExternalSecrets, read in the watched namespaces." : "Clear a filter or change the search."}</p>
              {items.length > 0 && <button type="button" className="button small" onClick={() => setFilters(NO_CREDENTIAL_FILTERS)}>Clear filters</button>}
            </div>
          ) : view === "tiles" ? (
            <ul className="obj-tiles">{shown.map((item) => <CredentialTile key={item.id} {...row(item)} />)}</ul>
          ) : view === "summary" ? (
            <SummaryView rows={shown} {...shared} />
          ) : (
            <div className="ops-table-wrap" tabIndex={0} role="region" aria-label="Credentials table">
              <table className="ops-table credentials">
                <thead>
                  <tr>
                    <th scope="col" className="col-check"><span className="sr-only">Select</span></th>
                    <th scope="col" className="col-star"><span className="sr-only">Favorite</span></th>
                    <th scope="col" className="col-health"><span className="sr-only">Health</span></th>
                    <th scope="col">Remote key</th><th scope="col">Source</th><th scope="col">Namespaces</th><th scope="col">Pods</th><th scope="col">Rollout</th><th scope="col">Rotation</th><th scope="col">Rotate now</th>
                    <th scope="col" className="col-actions"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>{shown.map((item) => <CredentialRow key={item.id} {...row(item)} />)}</tbody>
              </table>
            </div>
          )}
          <p className="list-foot">{shown.length} of {plural(items.length, "credential")}. Starred credentials are kept in this browser only.</p>
        </div>
      </div>
      {panel.element}
    </div>
  );
}
