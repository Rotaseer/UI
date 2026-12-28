import { useMemo, useState } from "react";
import { ActionButton, EditButton } from "../../actions";
import { ObjectMenu } from "../../actions/ObjectMenu";
import { formatTime } from "../../format";
import { Id } from "../../Id";
import { StatusIcon } from "../../icons";
import {
  filterSecrets, readyState, secretCounts, secretFacets, shortVersion, sortSecretsBy, sourceRefOf, sourceTitle,
  type SecretSortKey,
} from "../../inventory";
import { NO_FILTERS, secretHref, secretsHref, sourceHref, type SecretFilters } from "../../route";
import type { SecretSummary } from "../../types";
import { ProviderBadge, plural } from "../../ui";
import { EMPTY_TEXT, secretTone } from "./secretText";
import { SearchField, ViewSwitch } from "../../shell/ListKit";
import { SecretFilterSidebar } from "./SecretFilterSidebar";
import { SecretTile } from "./SecretTile";
import "./secrets.css";

export const SECRETS_VIEW_KEY = "rotaseer.secrets.view";

const SORTS: Array<{ key: SecretSortKey; label: string }> = [
  { key: "status", label: "Status" },
  { key: "name", label: "Name" },
  { key: "source", label: "Source" },
  { key: "version", label: "Version" },
  { key: "changed", label: "Last change" },
];

interface Props {
  secrets: SecretSummary[];
  filters: SecretFilters;
  now: Date;
  namespaces?: string[];
  onFilters?: (filters: SecretFilters) => void;
}

function replaceHash(filters: SecretFilters) {
  window.location.replace(secretsHref(filters));
}

// Dates start with the newest, everything else A to Z.
const firstDir = (key: SecretSortKey): "asc" | "desc" => (key === "changed" ? "desc" : "asc");

function readView(): "tiles" | "list" {
  try { return window.localStorage.getItem(SECRETS_VIEW_KEY) === "list" ? "list" : "tiles"; } catch { return "tiles"; }
}

export function SecretList({ secrets, filters, now, namespaces, onFilters = replaceHash }: Props) {
  const [view, setView] = useState<"tiles" | "list">(readView);
  const [provider, setProvider] = useState("");
  const [sort, setSort] = useState<{ key: SecretSortKey; dir: "asc" | "desc" }>({ key: "status", dir: "asc" });
  const pick = (next: "tiles" | "list") => {
    setView(next);
    try { window.localStorage.setItem(SECRETS_VIEW_KEY, next); } catch { /* storage off */ }
  };
  const change = (patch: Partial<SecretFilters>) => onFilters({ ...filters, ...patch });
  const facets = useMemo(() => secretFacets(secrets), [secrets]);
  const providers = useMemo(() => [...new Set(secrets.map((item) => item.sourceProvider))].sort(), [secrets]);
  const counts = useMemo(() => secretCounts(secrets, filters, provider), [secrets, filters, provider]);
  const shown = useMemo(
    () => sortSecretsBy(filterSecrets(secrets, filters).filter((item) => !provider || item.sourceProvider === provider), sort.key, sort.dir),
    [secrets, filters, provider, sort],
  );
  const active = Boolean(filters.source || filters.namespace || filters.ready || filters.rollout || filters.query || provider);
  const clear = () => {
    setProvider("");
    onFilters({ ...NO_FILTERS });
  };
  const header = (key: SecretSortKey, label: string) => {
    const current = sort.key === key;
    return (
      <th scope="col" aria-sort={current ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
        <button type="button" className="sort-head" onClick={() => setSort({ key, dir: current ? (sort.dir === "asc" ? "desc" : "asc") : firstDir(key) })}>
          {label}<span aria-hidden="true">{current ? (sort.dir === "asc" ? " \u2191" : " \u2193") : ""}</span>
        </button>
      </th>
    );
  };

  return (
    <div className="secrets-view list-view">
      <header className="page-head list-head">
        <div>
          <h1 tabIndex={-1}>Secrets</h1>
          <p>Every SyncedSecret in the watched namespaces, with its source and the Secret it writes.</p>
        </div>
        <div className="toolbar"><EditButton kind="SyncedSecret" namespaces={namespaces} variant="primary" /></div>
      </header>

      <div className="list-layout">
        <SecretFilterSidebar facets={facets} counts={counts} filters={filters} provider={provider} providers={providers} onFilters={change} onProvider={setProvider} />

        <div className="list-main secrets-main">
          <div className="list-toolbar" role="search">
            <SearchField label="Search SyncedSecrets" value={filters.query} placeholder="Name, namespace or remote key" onChange={(query) => change({ query })} />
            <label className="select">
              <select name="sort" aria-label="Sort by" value={sort.key} onChange={(event) => { const next = event.target.value as SecretSortKey; setSort({ key: next, dir: firstDir(next) }); }}>
                {SORTS.map((item) => <option key={item.key} value={item.key}>Sort: {item.label}</option>)}
              </select>
            </label>
            <ViewSwitch value={view} onChange={pick} options={[{ id: "tiles", label: "Tiles" }, { id: "list", label: "List" }]} />
            <span className="result-chip" role="status">{shown.length} of {plural(secrets.length, "SyncedSecret")}</span>
            {active && <button type="button" className="button small clear" onClick={clear}>Clear filters</button>}
          </div>

          {shown.length === 0 ? (
            <div className="list-empty" role="status">
              <strong>{secrets.length === 0 ? "No SyncedSecrets yet" : "No SyncedSecrets match"}</strong>
              <p>{secrets.length === 0 ? EMPTY_TEXT.noSecrets : EMPTY_TEXT.noMatch}</p>
              {secrets.length > 0 && <button type="button" className="button small" onClick={clear}>Clear filters</button>}
            </div>
          ) : view === "tiles" ? (
            <ul className="obj-tiles">{shown.map((secret) => <SecretTile key={`${secret.namespace}/${secret.name}`} secret={secret} now={now} />)}</ul>
          ) : (
            <div className="ops-table-wrap" tabIndex={0} role="region" aria-label="SyncedSecrets table">
              <table className="ops-table secrets-table">
                <thead>
                  <tr>
                    <th scope="col" className="col-health"><span className="sr-only">Health</span></th>
                    {header("name", "SyncedSecret")}
                    {header("status", "Status")}
                    {header("source", "Source")}
                    <th scope="col" className="num">Keys</th>
                    <th scope="col">Rollout</th>
                    {header("version", "Version")}
                    {header("changed", "Last sync")}
                    <th scope="col" className="col-actions"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((secret) => <SecretRow key={`${secret.namespace}/${secret.name}`} secret={secret} now={now} />)}
                </tbody>
              </table>
            </div>
          )}
          <p className="list-foot">{shown.length} of {plural(secrets.length, "SyncedSecret")}.</p>
        </div>
      </div>
    </div>
  );
}

function SecretRow({ secret, now }: { secret: SecretSummary; now: Date }) {
  const source = sourceRefOf(secret);
  const version = secret.syncedVersions[0];
  const tone = secretTone(secret);
  const label = readyState(secret.ready, secret.reason).label;
  return (
    <tr>
      <td className="col-health"><span className={`state-${tone}`}><StatusIcon tone={tone} /><span className="sr-only">{label}</span></span></td>
      <td className="name-cell" data-label="SyncedSecret"><a className="key-link" href={secretHref(secret.namespace, secret.name)}><Id text={`${secret.namespace}/${secret.name}`} /></a><span className="sub">writes Secret <code>{secret.target}</code></span></td>
      <td data-label="Status"><span className={`row-status state-${tone}`}>{label}</span></td>
      <td data-label="Source"><span className="source-cell"><ProviderBadge provider={secret.sourceProvider} /><a href={sourceHref(source)}><Id text={sourceTitle(source)} /></a></span></td>
      <td className="num" data-label="Keys" title={secret.remoteKeys.join(", ")}>{secret.keyCount === 0 && secret.dataFromCount > 0 ? <>{secret.dataFromCount} <span className="quiet">whole</span></> : <>{secret.keyCount}{secret.dataFromCount > 0 && <span className="quiet"> +{secret.dataFromCount} whole</span>}</>}</td>
      <td data-label="Rollout">{secret.rollout}</td>
      <td data-label="Version">{version ? <><code title={version.version}>{shortVersion(version.version)}</code>{secret.syncedVersions.length > 1 && <span className="quiet"> +{secret.syncedVersions.length - 1}</span>}</> : <span className="quiet">Not synced yet</span>}</td>
      <td data-label="Last sync">{secret.lastSyncTime ? formatTime(secret.lastSyncTime, now) : <span className="quiet">Not yet</span>}</td>
      <td className="col-actions">
        <span className="obj-actions">
          <ActionButton label="Sync" variant="quiet" request={{ action: "sync", kind: "SyncedSecret", namespace: secret.namespace, name: secret.name }} />
          <ObjectMenu kind="SyncedSecret" namespace={secret.namespace} name={secret.name} />
        </span>
      </td>
    </tr>
  );
}
