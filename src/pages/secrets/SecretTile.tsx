import { ActionButton } from "../../actions";
import { ObjectMenu } from "../../actions/ObjectMenu";
import { formatTime } from "../../format";
import { Id } from "../../Id";
import { KindIcon, StatusIcon } from "../../icons";
import { readyState, shortVersion, sourceRefOf, sourceTitle } from "../../inventory";
import { secretHref } from "../../route";
import type { SecretSummary } from "../../types";
import { ProviderBadge } from "../../ui";
import { keysText, secretTone } from "./secretText";

const TILE_TONE = { ok: "safe", failed: "blocked", idle: "unknown", pending: "steps" } as const;

// One SyncedSecret as a tile. The title opens it, Sync and the menu stay on the card.
export function SecretTile({ secret, now }: { secret: SecretSummary; now: Date }) {
  const tone = secretTone(secret);
  const state = readyState(secret.ready, secret.reason);
  const version = secret.syncedVersions[0];
  const name = `${secret.namespace}/${secret.name}`;
  return (
    <li className={`obj-tile tone-${TILE_TONE[tone]}`}>
      <div className="obj-tile-head">
        <span className="obj-tile-icon" aria-hidden="true"><KindIcon kind="secret" /></span>
        <a className="obj-tile-link" href={secretHref(secret.namespace, secret.name)}><Id text={name} /></a>
        <StatusIcon tone={tone} />
      </div>
      <dl className="obj-facts">
        <div><dt>Status</dt><dd className={`state-${tone}`} title={state.label}>{state.label}</dd></div>
        <div><dt>Source</dt><dd className="source-line"><ProviderBadge provider={secret.sourceProvider} /><code title={sourceTitle(sourceRefOf(secret))}>{sourceTitle(sourceRefOf(secret))}</code></dd></div>
        <div><dt>Version</dt><dd>{version ? <code title={version.version}>{shortVersion(version.version)}</code> : <span className="quiet">Not synced yet</span>}</dd></div>
        <div><dt>Rollout</dt><dd>{secret.rollout}</dd></div>
        <div><dt>Last sync</dt><dd>{secret.lastSyncTime ? formatTime(secret.lastSyncTime, now) : <span className="quiet">Not yet</span>}</dd></div>
      </dl>
      <div className="obj-tile-foot">
        <span className="obj-foot-text">Writes <code>{secret.target}</code> · {keysText(secret)}</span>
        <span className="obj-actions">
          <ActionButton label="Sync" variant="quiet" request={{ action: "sync", kind: "SyncedSecret", namespace: secret.namespace, name: secret.name }} />
          <ObjectMenu kind="SyncedSecret" namespace={secret.namespace} name={secret.name} />
        </span>
      </div>
    </li>
  );
}
