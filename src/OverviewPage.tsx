import { useMemo, useState } from "react";
import { ActionButton } from "./actions";
import { ObjectMenu } from "./actions/ObjectMenu";
import { VERDICTS, formatTime, verdictLabel, verdictTone } from "./format";
import { StatusIcon } from "./icons";
import { Id } from "./Id";
import { buildOverview, readyBucket, readyState, sortSources, sourceTitle } from "./inventory";
import { CredentialMenu, CredentialSync, useActionPanel } from "./pages/credentials/CredentialActions";
import { AttentionTiles } from "./pages/overview/AttentionTiles";
import { attentionRows, attentionTiles, type AttentionRow, type PodFacts } from "./pages/overview/attention";
import { credentialHref, secretHref, secretsHref, sourceHref } from "./route";
import type { Credential, CredentialSummary, SecretSummary, Settings, SourceSummary } from "./types";

// The Overview lists this many rows at first, the button shows the rest.
const ATTENTION_ROWS = 12;
import { PageHead, plural } from "./ui";
import "./pages/overview/overview.css";

interface Props {
  sources: SourceSummary[];
  secrets: SecretSummary[];
  credentials: CredentialSummary[];
  settings?: Settings;
  now: Date;
  details?: Record<string, Credential>;
  facts?: Record<string, PodFacts>;
}

const bucketWords = { ready: "in sync", failing: "failing", unknown: "not reported yet" };

function RowActions({ row, details, openPanel }: { row: AttentionRow; details?: Record<string, Credential>; openPanel: ReturnType<typeof useActionPanel>["open"] }) {
  if (row.kind === "secret" && row.secret) {
    const { namespace, name } = row.secret;
    return (
      <span className="obj-actions">
        <ActionButton label="Sync" variant="quiet" request={{ action: "sync", kind: "SyncedSecret", namespace, name }} />
        <ObjectMenu kind="SyncedSecret" namespace={namespace} name={name} />
      </span>
    );
  }
  if (row.kind === "source" && row.source) {
    return (
      <span className="obj-actions">
        <a className="button small" href={row.href}>Open</a>
        <ObjectMenu kind={row.source.kind} namespace={row.source.namespace ?? ""} name={row.source.name} />
      </span>
    );
  }
  const summary = row.summaryRef;
  if (!summary) return <a className="button small" href={row.href}>Open</a>;
  const detail = details?.[summary.id];
  return (
    <span className="obj-actions">
      <CredentialSync summary={summary} detail={detail} openPanel={openPanel} />
      <CredentialMenu summary={summary} detail={detail} openPanel={openPanel} />
    </span>
  );
}

const KIND_LABEL = { credential: "Credential", secret: "SyncedSecret", source: "Source" } as const;

export function OverviewPage({ sources, secrets, credentials, settings, now, details, facts }: Props) {
  const overview = useMemo(() => buildOverview(sources, secrets, credentials), [sources, secrets, credentials]);
  const input = useMemo(() => ({ credentials, secrets, sources, facts }), [credentials, secrets, sources, facts]);
  const tiles = useMemo(() => attentionTiles(input), [input]);
  const rows = useMemo(() => attentionRows(input).map((row) => ({ ...row, summaryRef: row.credentialId ? credentials.find((item) => item.id === row.credentialId) : undefined })), [input, credentials]);
  const [allRows, setAllRows] = useState(false);
  const shownRows = allRows ? rows : rows.slice(0, ATTENTION_ROWS);
  const panel = useActionPanel();
  const { sync } = overview;
  const share = (count: number) => (sync.total ? `${(count / sync.total) * 100}%` : "0");
  const imported = credentials.filter((item) => item.origin === "eso");
  const readySources = sources.filter((item) => item.ready === "True").length;

  return (
    <>
      <PageHead title="Overview">
        What needs you now. {plural(sync.total, "synced secret")} from {plural(sources.length, "source")} in {plural(settings?.namespaces.length ?? overview.namespaces.length, "namespace")}. Values are never shown.
      </PageHead>

      <AttentionTiles tiles={tiles} />

      <div className="ov-grid">
        <div>
          <section className="ov-panel" aria-labelledby="ov-attention">
            <header>
              <h2 id="ov-attention">Needs attention</h2>
              {rows.length > 0 && <span className="count-pill" role="img" aria-label={`${plural(rows.length, "item")} need attention`}>{rows.length}</span>}
            </header>
            {rows.length === 0 ? (
              <div className="attn-empty" role="status">
                <StatusIcon tone="ok" />
                <p><strong>Nothing needs you right now.</strong>Every source is ready, every SyncedSecret syncs and no rotation is waiting.</p>
              </div>
            ) : (
              <ul className="attn-list">
                {shownRows.map((row) => (
                  <li key={row.key} className={`attn-row attn-${row.tone}`}>
                    <span className="attn-status"><StatusIcon tone={row.tone} />{row.status}</span>
                    <div className="attn-main">
                      <a href={row.href}><Id text={row.title} /></a><span className="kind">{KIND_LABEL[row.kind]}</span>
                      <p className="attn-why" title={row.why}>{row.why}</p>
                    </div>
                    <RowActions row={row} details={details} openPanel={panel.open} />
                  </li>
                ))}
              </ul>
            )}
            {rows.length > ATTENTION_ROWS && (
              <footer className="attn-more">
                <button type="button" className="button small" aria-expanded={allRows} onClick={() => setAllRows((value) => !value)}>
                  {allRows ? `Show the first ${ATTENTION_ROWS}` : `Show all ${rows.length}`}
                </button>
              </footer>
            )}
          </section>

          <section className="ov-panel" aria-labelledby="ov-secrets">
            <header>
              <h2 id="ov-secrets">Synced secrets</h2>
              <a href="#/secrets">All {sync.total}</a>
            </header>
            <div className="ov-body">
              <div className="ov-sync-bar" role="img" aria-label={`${sync.ready} in sync, ${sync.failing} failing, ${sync.unknown} not reported yet`}>
                <span className="seg-ok" style={{ width: share(sync.ready) }} />
                <span className="seg-failed" style={{ width: share(sync.failing) }} />
                <span className="seg-idle" style={{ width: share(sync.unknown) }} />
              </div>
              <ul className="ov-legend">
                {(["ready", "failing", "unknown"] as const).map((bucket) => (
                  <li key={bucket} className={`legend-${bucket}`}><a href={secretsHref({ ready: bucket })}><strong>{sync[bucket]}</strong> {bucketWords[bucket]}</a></li>
                ))}
              </ul>
            </div>
            <ul className="ov-list ov-body" aria-label="Synced secrets by namespace">
              {[...secrets].sort((a, b) => a.namespace.localeCompare(b.namespace) || a.name.localeCompare(b.name)).map((secret) => {
                const tone = readyState(secret.ready, secret.reason).tone;
                return (
                  <li key={`${secret.namespace}/${secret.name}`}>
                    <StatusIcon tone={tone} /><span className="sr-only">{bucketWords[readyBucket(secret.ready)]}, </span>
                    <a href={secretHref(secret.namespace, secret.name)}><Id text={`${secret.namespace}/${secret.name}`} /></a>
                    <span className="push">{secret.lastChangeTime ? `changed ${formatTime(secret.lastChangeTime, now)}` : "no change seen"}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>

        <div>
          <section className="ov-panel" aria-labelledby="ov-sources">
            <header>
              <h2 id="ov-sources">Sources</h2>
              <a href="#/sources">{readySources} of {sources.length} ready</a>
            </header>
            {sources.length === 0 ? <p className="ov-body ov-note">No SecretSource or ClusterSecretSource in scope.</p> : (
              <ul className="ov-list ov-body">
                {sortSources(sources).map((source) => {
                  const state = readyState(source.ready, source.reason);
                  return (
                    <li key={`${source.kind}/${sourceTitle(source)}`}>
                      <StatusIcon tone={state.tone} /><span className="sr-only">{state.label}, </span>
                      <a href={sourceHref(source)} title={sourceTitle(source)}><Id text={sourceTitle(source)} /></a>
                      <span className="push">{plural(source.syncedSecretCount, "secret")}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="ov-panel" aria-labelledby="ov-readiness">
            <header>
              <h2 id="ov-readiness">Can I rotate now?</h2>
              <a href="#/credentials">All {credentials.length}</a>
            </header>
            <div className="ov-body">
              <ul className="ov-verdicts">
                {VERDICTS.map((verdict) => (
                  <li key={verdict} className={`tone-${verdictTone(verdict)}`}>
                    <a className="verdict-tag" href={`#/credentials?verdict=${verdict}`}>{verdictLabel(verdict)}</a>
                    <strong>{overview.verdicts[verdict] ?? 0}</strong>
                  </li>
                ))}
              </ul>
              {imported.length > 0 && (
                <p className="ov-note">
                  {plural(imported.length, "credential")} still {imported.length === 1 ? "syncs" : "sync"} through External Secrets Operator:{" "}
                  {imported.map((item, index) => <span key={item.id}>{index > 0 && ", "}<a href={credentialHref(item.id)}><code>{item.displayName}</code></a></span>)}.
                  {" "}Move them with <code>rotaseer convert eso</code>.
                </p>
              )}
              {settings?.observedAt && <p className="ov-note">Observed at {formatTime(settings.observedAt, now)}.</p>}
            </div>
          </section>
        </div>
      </div>
      {panel.element}
    </>
  );
}
