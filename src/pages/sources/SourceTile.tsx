import { ObjectMenu } from "../../actions/ObjectMenu";
import { Id } from "../../Id";
import { KindIcon, StatusIcon } from "../../icons";
import { authLabel, readyState } from "../../inventory";
import { secretsHref, sourceHref, sourceId } from "../../route";
import type { SourceSummary } from "../../types";
import { ProviderBadge, plural } from "../../ui";
import { scopeText, sourceTone, tileTone } from "./sourceFilters";
import { SourceEdit } from "./SourceEdit";
import "./sources.css";

// One source as a tile: provider, health, location and secret count, with Edit and a menu on the card.
export function SourceTile({ source }: { source: SourceSummary }) {
  const state = readyState(source.ready, source.reason);
  const title = source.namespace ? `${source.namespace}/${source.name}` : source.name;
  return (
    <li className={`obj-tile source-tile tone-${tileTone(source)}`}>
      <div className="obj-tile-head">
        <span className="obj-tile-icon" aria-hidden="true"><KindIcon kind="store" /></span>
        <a className="obj-tile-link" href={sourceHref(source)}><Id text={title} /></a>
        <span className={`state-${sourceTone(source)}`}><StatusIcon tone={sourceTone(source)} /><span className="sr-only">{state.label}</span></span>
      </div>
      <dl className="obj-facts">
        <div><dt>Provider</dt><dd><ProviderBadge provider={source.provider} full /></dd></div>
        <div><dt>Kind</dt><dd>{source.kind}</dd></div>
        <div><dt>Location</dt><dd title={source.location}>{source.location || "Not set"}</dd></div>
        <div><dt>Scope</dt><dd>{scopeText(source)}</dd></div>
        <div><dt>Auth</dt><dd>{authLabel(source.authMethod)}</dd></div>
        <div><dt>Status</dt><dd className={`state-${sourceTone(source)}`}>{state.label}</dd></div>
      </dl>
      <div className="obj-tile-foot">
        <a className="obj-foot-text" href={secretsHref({ source: sourceId(source) })}>{plural(source.syncedSecretCount, "secret")}</a>
        <span className="obj-actions"><SourceEdit source={source} /><ObjectMenu kind={source.kind} namespace={source.namespace ?? ""} name={source.name} /></span>
      </div>
    </li>
  );
}
