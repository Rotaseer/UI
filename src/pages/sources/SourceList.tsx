import { useMemo, useState } from "react";
import { EditButton } from "../../actions";
import { ObjectMenu } from "../../actions/ObjectMenu";
import { Id } from "../../Id";
import { StatusIcon } from "../../icons";
import { authLabel, providerName, readyState, sortSources } from "../../inventory";
import { secretsHref, sourceHref, sourceId } from "../../route";
import { FacetGroup, FilterSidebar, SearchField, ViewSwitch, usePersistedView } from "../../shell/ListKit";
import type { SourceSummary } from "../../types";
import { ProviderBadge, plural } from "../../ui";
import { NO_SOURCE_FILTERS, filterSources, scopeText, sourceCounts, sourceFacets, sourceTone, type SourceFilters } from "./sourceFilters";
import { SourceEdit } from "./SourceEdit";
import { SourceTile } from "./SourceTile";
import "./sources.css";

export const SOURCES_VIEW_KEY = "rotaseer.sources.view";

export function SourceList({ sources, namespaces }: { sources: SourceSummary[]; namespaces?: string[] }) {
  const [view, pick] = usePersistedView(SOURCES_VIEW_KEY, ["tiles", "list"] as const, "tiles");
  const [filters, setFilters] = useState<SourceFilters>(NO_SOURCE_FILTERS);
  const set = (patch: Partial<SourceFilters>) => setFilters((current) => ({ ...current, ...patch }));
  const shown = useMemo(() => filterSources(sources, filters), [sources, filters]);
  const facets = useMemo(() => sourceFacets(sources), [sources]);
  const counts = useMemo(() => sourceCounts(sources), [sources]);
  const filtered = JSON.stringify(filters) !== JSON.stringify(NO_SOURCE_FILTERS);

  return (
    <div className="sources-view list-view">
      <header className="page-head list-head">
        <div>
          <h1 tabIndex={-1}>Sources</h1>
          <p>Where the controller reads secrets and how it logs in.</p>
        </div>
        <div className="toolbar"><EditButton kind="SecretSource" namespaces={namespaces} variant="primary" /></div>
      </header>

      <div className="list-layout">
        <FilterSidebar>
          <FacetGroup title="Health" name="status" selected={filters.status} onPick={(status) => set({ status: status as SourceFilters["status"] })} options={[
            { value: "ready", label: "Ready", count: counts.ready },
            { value: "failing", label: "Failing", count: counts.failing },
            { value: "unknown", label: "Not reported", count: counts.unknown },
          ]} />
          <FacetGroup title="Provider" name="provider" selected={filters.provider} onPick={(provider) => set({ provider })} options={facets.provider.map((facet) => ({ value: facet.value, label: providerName(facet.value), count: facet.count }))} />
          <FacetGroup title="Scope" name="scope" selected={filters.scope} onPick={(scope) => set({ scope })} options={facets.scope.map((facet) => ({ value: facet.value, label: facet.label, count: facet.count }))} />
          <FacetGroup title="Auth" name="auth" selected={filters.auth} onPick={(auth) => set({ auth })} options={facets.auth.map((facet) => ({ value: facet.value, label: facet.label, count: facet.count }))} />
        </FilterSidebar>

        <div className="list-main">
          <div className="list-toolbar" role="search">
            <SearchField label="Search sources" value={filters.query} placeholder="Name, location or auth" onChange={(query) => set({ query })} />
            <ViewSwitch value={view} onChange={pick} options={[{ id: "tiles", label: "Tiles" }, { id: "list", label: "List" }]} />
            <span className="result-chip" role="status">{shown.length} of {plural(sources.length, "source")}</span>
            {filtered && <button type="button" className="button small clear" onClick={() => setFilters(NO_SOURCE_FILTERS)}>Clear filters</button>}
          </div>

          {shown.length === 0 ? (
            <div className="list-empty" role="status">
              <strong>{sources.length === 0 ? "No sources yet" : "No sources match"}</strong>
              <p>{sources.length === 0 ? "No sources found in the watched namespaces. Create a SecretSource or ClusterSecretSource to start syncing." : "Clear the filters to see every source."}</p>
              {sources.length > 0 && <button type="button" className="button small" onClick={() => setFilters(NO_SOURCE_FILTERS)}>Clear filters</button>}
            </div>
          ) : view === "tiles" ? (
            <ul className="obj-tiles">{shown.map((source) => <SourceTile key={sourceId(source)} source={source} />)}</ul>
          ) : (
            <div className="ops-table-wrap">
              <table className="ops-table src-table">
                <thead>
                  <tr><th scope="col" className="col-health"><span className="sr-only">Health</span></th><th scope="col">Source</th><th scope="col">Scope</th><th scope="col">Location</th><th scope="col">Auth</th><th scope="col">Status</th><th scope="col" className="num">Secrets</th><th scope="col" className="col-actions"><span className="sr-only">Actions</span></th></tr>
                </thead>
                <tbody>
                  {sortSources(shown).map((source) => {
                    const state = readyState(source.ready, source.reason);
                    return (
                      <tr key={sourceId(source)}>
                        <td className="col-health"><span className={`state-${sourceTone(source)}`}><StatusIcon tone={sourceTone(source)} /></span></td>
                        <td className="name-cell" data-label="Source"><span className="source-cell"><ProviderBadge provider={source.provider} /><a className="key-link" href={sourceHref(source)}><Id text={source.namespace ? `${source.namespace}/${source.name}` : source.name} /></a></span><span className="sub">{source.kind}</span></td>
                        <td data-label="Scope">{scopeText(source)}</td>
                        <td data-label="Location"><Id text={source.location || "Not set"} />{source.mount && <span className="sub">mount <code>{source.mount}</code></span>}</td>
                        <td data-label="Auth">{authLabel(source.authMethod)}</td>
                        <td data-label="Status"><span className={`row-status state-${sourceTone(source)}`}>{state.label}</span></td>
                        <td data-label="Secrets" className="num"><a href={secretsHref({ source: sourceId(source) })}>{source.syncedSecretCount}</a></td>
                        <td className="col-actions"><span className="obj-actions"><SourceEdit source={source} /><ObjectMenu kind={source.kind} namespace={source.namespace ?? ""} name={source.name} /></span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="list-foot">{shown.length} of {plural(sources.length, "source")}.</p>
        </div>
      </div>
    </div>
  );
}
