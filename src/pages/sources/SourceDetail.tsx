import { useState } from "react";
import { ActionButton, EditButton } from "../../actions";
import { ObjectMenu } from "../../actions/ObjectMenu";
import { ManagedBanner } from "../../shell/ManagedBanner";
import { useManifest } from "../../shell/useManifest";
import { Tabs, tabPanelProps } from "../../ui/Tabs";
import { credentialHref } from "../../route";
import { formatTime, verdictLabel, verdictTone } from "../../format";
import { Id } from "../../Id";
import { KindIcon, StatusIcon } from "../../icons";
import { authLabel, locationLabel, providerName, readyBucket, readyState, scopeLabel, secretsOfSource, sourceTitle } from "../../inventory";
import { secretHref, secretsHref, sourceId } from "../../route";
import type { CredentialSummary, ObjectRef, SecretSummary, SourceSummary } from "../../types";
import { Command, CopyButton, ProviderBadge, ReadyTag, plural } from "../../ui";
import { sourceTone } from "./sourceFilters";
import { SourceEdit } from "./SourceEdit";
import "./sources.css";

interface DetailProps {
  source: SourceSummary;
  secrets: SecretSummary[];
  credentials: CredentialSummary[];
  now: Date;
}

// The command that shows why a source is not ready.
export function describeCommand(source: ObjectRef): string {
  return source.kind === "ClusterSecretSource"
    ? `kubectl describe clustersecretsource ${source.name}`
    : `kubectl describe secretsource ${source.name} -n ${source.namespace}`;
}

// A credential is named after one source, but it groups every source on the same server. So a source also
// owns the credentials its own SyncedSecrets read: same remote key and provider, in a namespace the credential spans.
export function credentialsOfSource(credentials: CredentialSummary[], source: ObjectRef, secrets: SecretSummary[] = []): CredentialSummary[] {
  const id = sourceId(source);
  const mine = secretsOfSource(secrets, source);
  return credentials.filter((credential) => credential.key.storeRef === id
    || (credential.origin !== "eso" && mine.some((secret) => secret.sourceProvider === credential.key.provider
      && secret.remoteKeys.includes(credential.key.key) && credential.namespaces.includes(secret.namespace))));
}

type Tab = "secrets" | "credentials" | "details";

function StripCard({ title, tone, icon, value, detail }: { title: string; tone?: string; icon?: boolean; value: string; detail?: string }) {
  return (
    <div className={`status-card${tone ? ` state-${tone}` : ""}`} role="listitem">
      <span className="status-title">{title}</span>
      <span className="status-value">{icon && tone && <StatusIcon tone={tone} />}{value}</span>
      {detail && <span className="status-detail" title={detail}>{detail}</span>}
    </div>
  );
}

const TREE_LIMIT = 8;

function SourceTree({ source, using }: { source: SourceSummary; using: SecretSummary[] }) {
  const shown = using.slice(0, TREE_LIMIT);
  return (
    <section className="src-tree-panel" aria-label="Resource tree">
      <ul className="src-tree">
        <li>
          <span className={`node node-tone-${sourceTone(source)}`}>
            <span className="node-icon" aria-hidden="true"><KindIcon kind="store" /></span>
            <span className="node-body">
              <span className="node-name"><Id text={sourceTitle(source)} /></span>
              <span className="node-kind">{source.kind}</span>
            </span>
          </span>
          {shown.length > 0 && (
            <ul>
              {shown.map((secret) => {
                const tone = readyState(secret.ready, secret.reason).tone;
                return (
                  <li key={`${secret.namespace}/${secret.name}`} className={`edge-${tone}`}>
                    <a className={`node node-tone-${tone}`} href={secretHref(secret.namespace, secret.name)}>
                      <span className="node-icon" aria-hidden="true"><KindIcon kind="binding" /></span>
                      <span className="node-body">
                        <span className="node-name"><Id text={`${secret.namespace}/${secret.name}`} /></span>
                        <span className="node-kind">SyncedSecret</span>
                      </span>
                    </a>
                    <ul>
                      <li className={`edge-${tone}`}>
                        <span className={`node node-tone-${tone}`}>
                          <span className="node-icon" aria-hidden="true"><KindIcon kind="secret" /></span>
                          <span className="node-body">
                            <span className="node-name"><Id text={secret.target || secret.name} /></span>
                            <span className="node-kind">Secret in {secret.namespace}</span>
                          </span>
                        </span>
                      </li>
                    </ul>
                  </li>
                );
              })}
              {using.length > shown.length && (
                <li className="edge-idle"><a className="node node-more" href={secretsHref({ source: sourceId(source) })}><span className="node-body"><span className="node-name">{using.length - shown.length} more</span><span className="node-kind">Open in Secrets</span></span></a></li>
              )}
            </ul>
          )}
        </li>
      </ul>
      {using.length === 0 && <p className="empty">No SyncedSecret uses this source yet.</p>}
    </section>
  );
}

export function SourceDetail({ source, secrets, credentials, now }: DetailProps) {
  const using = secretsOfSource(secrets, source);
  const linked = credentialsOfSource(credentials, source, secrets);
  const failing = using.filter((secret) => readyBucket(secret.ready) === "failing").length;
  const state = readyState(source.ready, source.reason);
  const tone = state.tone;
  const notReady = source.ready !== "True";
  const describe = describeCommand(source);

  const [tab, setTab] = useState<Tab>("secrets");
  const managed = useManifest(source.kind, source.namespace ?? "", source.name);
  const tabs: Array<{ id: Tab; label: string; count?: number }> = [
    { id: "secrets", label: "Secrets", count: using.length },
    { id: "credentials", label: "Credentials", count: linked.length },
    { id: "details", label: "Details" },
  ];
  const panel = (id: Tab) => tabPanelProps(id, tab);

  return (
    <article className="app-view source-view">
      <header className="src-detail-head">
        <div className="src-detail-title">
          <div className="app-title">
            <ProviderBadge provider={source.provider} />
            <h1 tabIndex={-1}><code>{sourceTitle(source)}</code></h1>
            <span className={`src-health tone-${tone}`}><StatusIcon tone={tone} /></span>
            <ReadyTag ready={source.ready} reason={source.reason} />
          </div>
          <div className="toolbar">
            <SourceEdit source={source} variant="primary" />
            <CopyButton text={describe} label="Copy describe command" />
          </div>
        </div>
        <p className="src-detail-sub">{source.kind} for {providerName(source.provider)}. {source.namespace ? `Only SyncedSecrets in ${source.namespace} can use it.` : "SyncedSecrets in any watched namespace can use it."}</p>
      </header>

      <div className="status-strip src-strip" role="list" aria-label="Status">
        <StripCard title="Health" tone={tone} icon value={notReady ? state.label : "Ready"} detail={source.reason ? state.label : undefined} />
        <StripCard title="Provider" value={providerName(source.provider)} detail={`${locationLabel(source.provider)}: ${source.location || "Not set"}`} />
        <StripCard title="Auth" value={authLabel(source.authMethod)} />
        <StripCard title="Scope" value={scopeLabel(source.kind)} detail={source.namespace} />
        <StripCard title="Usage" tone={failing ? "failed" : using.length ? "ok" : undefined} value={plural(using.length, "SyncedSecret")} detail={`${failing} failing`} />
        {notReady && (
          <div className="status-card state-failed callout-failed src-failure" role="listitem">
            <span className="status-title">{source.ready === "False" ? "The controller cannot read from this source" : "The controller has not checked this source yet"}</span>
            <span className="status-detail src-wrap">{using.length > 0 ? `${plural(using.length, "SyncedSecret")} ${using.length === 1 ? "keeps its" : "keep their"} last value until it is ready. ` : ""}The server does not read condition messages. Describe the source to see them.</span>
            <Command text={describe} />
          </div>
        )}
      </div>

      <SourceTree source={source} using={using} />

      <ManagedBanner owner={managed.step === "ready" ? managed.managed : undefined} object={sourceTitle(source)} />

      <Tabs tabs={tabs} value={tab} onChange={setTab} label="Views" />

      <div {...panel("secrets")}>
        {using.length === 0 ? <p className="empty src-empty">No SyncedSecret uses this source yet.</p> : (
          <div className="ops-table-wrap">
            <table className="ops-table src-secrets-table">
              <thead><tr><th scope="col" className="col-health"><span className="sr-only">Health</span></th><th scope="col">SyncedSecret</th><th scope="col">Remote keys</th><th scope="col">Rollout</th><th scope="col">Last change</th><th scope="col">Status</th><th scope="col" className="col-actions"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {using.map((secret) => {
                  const secretTone = readyState(secret.ready, secret.reason).tone;
                  return (
                    <tr key={`${secret.namespace}/${secret.name}`}>
                      <td className="col-health"><span className={`state-${secretTone}`}><StatusIcon tone={secretTone} /></span></td>
                      <td data-label="SyncedSecret"><a className="key-link" href={secretHref(secret.namespace, secret.name)}><Id text={`${secret.namespace}/${secret.name}`} /></a></td>
                      <td data-label="Remote keys"><span className="remote-keys">{secret.remoteKeys.map((key) => <code key={key} className="ns">{key}</code>)}</span></td>
                      <td data-label="Rollout">{secret.rollout}</td>
                      <td data-label="Last change">{secret.lastChangeTime ? formatTime(secret.lastChangeTime, now) : "Not seen"}</td>
                      <td data-label="Status"><ReadyTag ready={secret.ready} reason={secret.reason} /></td>
                      <td className="col-actions">
                        <span className="obj-actions">
                          <ActionButton label="Sync" variant="quiet" request={{ action: "sync", kind: "SyncedSecret", namespace: secret.namespace, name: secret.name }} />
                          <EditButton kind="SyncedSecret" namespace={secret.namespace} name={secret.name} />
                          <ObjectMenu kind="SyncedSecret" namespace={secret.namespace} name={secret.name} />
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div {...panel("credentials")}>
        {linked.length === 0 ? <p className="empty src-empty">No credentials read through this source yet.</p> : (
          <div className="ops-table-wrap">
            <table className="ops-table">
              <thead><tr><th scope="col">Credential</th><th scope="col">Provider</th><th scope="col">Rotate now</th></tr></thead>
              <tbody>
                {linked.map((credential) => (
                  <tr key={credential.id}>
                    <td data-label="Credential"><a className="key-link" href={credentialHref(credential.id)}><Id text={credential.key.key} /></a></td>
                    <td data-label="Provider"><ProviderBadge provider={credential.key.provider} /></td>
                    <td data-label="Rotation"><span className={`verdict-tag tone-${verdictTone(credential.verdict)}`}>{verdictLabel(credential.verdict)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div {...panel("details")}>
        <dl className="src-details">
          <div><dt>Provider</dt><dd><ProviderBadge provider={source.provider} full /></dd></div>
          <div><dt>{locationLabel(source.provider)}</dt><dd><Id text={source.location || "Not set"} /></dd></div>
          {source.mount && <div><dt>KV v2 mount</dt><dd><code>{source.mount}</code></dd></div>}
          <div><dt>Kind</dt><dd>{source.kind}</dd></div>
          <div><dt>Auth</dt><dd>{authLabel(source.authMethod)}</dd></div>
          <div><dt>Scope</dt><dd>{scopeLabel(source.kind)}{source.namespace && <> <code>{source.namespace}</code></>}</dd></div>
          <div><dt>Status</dt><dd><ReadyTag ready={source.ready} reason={source.reason} /></dd></div>
        </dl>
      </div>
    </article>
  );
}
