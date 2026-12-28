import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActionButton, EditButton, RESTARTABLE } from "../../actions";
import { CliBlock } from "../../actions/CliBlock";
import { describeCommand } from "../../actions/commands";
import { ObjectMenu } from "../../actions/ObjectMenu";
import { GuidedButton } from "../../actions/GuidedButton";
import { useActionMode } from "../../actions/useActionMode";
import { formatTime, onRotation, readsAs, refName, verdictLabel, verdictTone } from "../../format";
import { Id } from "../../Id";
import { KindIcon, StatusIcon } from "../../icons";
import { consumersOf, findSource, providerName, readyState, shortVersion, sourceRefOf, sourceTitle, type Tone } from "../../inventory";
import { credentialHref, sourceHref } from "../../route";
import type { Binding, Consumer, Credential, CredentialSummary, SecretSummary, SourceSummary } from "../../types";
import { NO_VALUE_NOTE, SecretDrawer, secretInfoOf } from "../../resources/SecretDrawer";
import { ManagedBanner } from "../../shell/ManagedBanner";
import { useManifest } from "../../shell/useManifest";
import { Command, ProviderBadge, ReadyTag, plural } from "../../ui";
import { closesOnEscape } from "../../ui/SideDrawer";
import { Tabs, tabPanelProps } from "../../ui/Tabs";
import { EMPTY_TEXT, calloutFor, healthLabel, rolloutText, secretTone, syncLabel } from "./secretText";
import "./secrets.css";

interface Props {
  secret: SecretSummary;
  sources: SourceSummary[];
  credentials: CredentialSummary[];
  found: Array<{ credential: Credential; binding: Binding }>;
  now: Date;
}

type TabId = "summary" | "consumers" | "secret" | "manifest" | "history";

interface TreeNode {
  id: string;
  icon: string;
  title: string;
  kind: string;
  tone: Tone;
  chip: string;
  fields: Array<[string, string]>;
  command?: string;
  href?: string;
  linkText?: string;
  drawer?: boolean;
}

const EFFECT_TONE = { ok: "ok", act: "pending", blocked: "failed" } as const;
const TREE_LIMIT = 6;

function StatusCard({ title, tone, label, detail }: { title: string; tone: Tone; label: string; detail: string }) {
  return (
    <div className={`status-card state-${tone}`} role="listitem">
      <span className="status-title">{title}</span>
      <span className="status-value"><StatusIcon tone={tone} />{label}</span>
      <span className="status-detail" title={detail}>{detail}</span>
    </div>
  );
}

function sourceTone(source: SourceSummary | undefined): Tone {
  if (!source) return "failed";
  return readyState(source.ready, source.reason).tone;
}

// The inline panel under the tree. Focus moves to its heading, Escape closes it and focus goes back to the node.
function NodePanel({ id, label, onClose, children }: { id: string; label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("[data-panel-heading]")?.focus();
    const listen = (event: KeyboardEvent) => { if (closesOnEscape(event)) close.current(); };
    document.addEventListener("keydown", listen);
    return () => {
      document.removeEventListener("keydown", listen);
      const opener = document.querySelector<HTMLElement>(`[data-node-id="${id}"]`);
      if (opener && document.activeElement && (document.activeElement === document.body || ref.current?.contains(document.activeElement))) opener.focus();
    };
  }, [id]);
  return <aside ref={ref} className="node-panel" aria-label={label}>{children}</aside>;
}

export function SecretDetail({ secret, sources, credentials, found, now }: Props) {
  const sourceRef = sourceRefOf(secret);
  const source = findSource(sources, sourceRef);
  const consumers = consumersOf(found);
  const linked = [...new Map(found.map(({ credential }) => [credential.id, credential])).values()];
  const [tab, setTab] = useState<TabId>("summary");
  const [selected, setSelected] = useState<string | null>(null);
  const [drawer, setDrawer] = useState(false);
  const tone = secretTone(secret);
  const callout = calloutFor(secret);
  const rolloutOff = secret.reason === "RolloutDisabled";
  const refresh = secret.refreshInterval || "1h";
  const mode = useActionMode();
  const manifest = useManifest("SyncedSecret", secret.namespace, secret.name);
  // The list sends who manages the object. The manifest says the same once actions are on.
  const managedBy = secret.managedBy ?? (manifest.step === "ready" ? manifest.managed : undefined);
  const first = found[0]?.binding;
  const info = { ...secretInfoOf(first ?? ({ externalSecret: { kind: "SyncedSecret", namespace: secret.namespace, name: secret.name }, targetSecret: secret.target, consumers: [] } as unknown as Binding), null, managedBy), name: secret.target, namespace: secret.namespace, owner: { kind: "SyncedSecret", namespace: secret.namespace, name: secret.name }, keyCount: secret.keyCount, dataFromCount: secret.dataFromCount, heldVersion: secret.syncedVersions[0]?.version, syncedAt: secret.syncedVersions[0]?.syncedAt, rollout: secret.rollout };

  const tabs: Array<{ id: TabId; label: string; count?: number }> = [
    { id: "summary", label: "Overview" },
    { id: "consumers", label: "Consumers", count: consumers.length },
    { id: "secret", label: "Secret metadata", count: secret.keyCount + secret.dataFromCount },
    { id: "manifest", label: "Manifest" },
    { id: "history", label: "History", count: secret.syncedVersions.length },
  ];

  const workloadNodes: TreeNode[] = consumers.map(({ consumer, binding }, index) => {
    const effect = onRotation(consumer, binding.rollout);
    return {
      id: `workload-${index}`,
      icon: "workload",
      title: refName(consumer.workload),
      kind: consumer.workload.kind,
      tone: EFFECT_TONE[effect.tone],
      chip: effect.tone === "ok" ? "Picks it up" : effect.tone === "act" ? "Needs restart" : "Cannot restart",
      fields: [["Reads as", readsAs(consumer)], ["On rotation", effect.text], ["Pods", consumer.pods ? String(consumer.pods.length) : "Not known"]],
    };
  });
  const nodes: TreeNode[] = [
    {
      id: "source",
      icon: "store",
      title: sourceTitle(sourceRef),
      kind: source ? providerName(source.provider) : "Source not found",
      tone: sourceTone(source),
      chip: source ? readyState(source.ready, source.reason).label : "Not found",
      fields: [["Kind", sourceRef.kind], ["Provider", providerName(secret.sourceProvider)]],
      href: sourceHref(sourceRef),
      linkText: "Open the source",
    },
    {
      id: "synced",
      icon: "external",
      title: `${secret.namespace}/${secret.name}`,
      kind: "SyncedSecret",
      tone,
      chip: healthLabel(secret),
      fields: [["Refresh", `Every ${refresh}`], ["Last sync", secret.lastSyncTime ? formatTime(secret.lastSyncTime, now) : "Not yet"], ["Remote keys", String(secret.remoteKeys.length)]],
      command: `kubectl describe syncedsecret ${secret.name} -n ${secret.namespace}`,
    },
    {
      id: "secret",
      icon: "secret",
      title: secret.target,
      kind: "Secret",
      tone: secret.reason === "TargetNotOwned" ? "failed" : tone,
      chip: secret.reason === "TargetNotOwned" ? "Not managed" : secret.keyCount === 0 && secret.dataFromCount > 0 ? plural(secret.dataFromCount, "whole object") : plural(secret.keyCount, "entry", "entries"),
      fields: [["Namespace", secret.namespace], ["Data entries", String(secret.keyCount)], ["Last change", secret.lastChangeTime ? formatTime(secret.lastChangeTime, now) : "Not yet"]],
      command: `kubectl get secret ${secret.target} -n ${secret.namespace} -o jsonpath={.metadata.ownerReferences}`,
      drawer: true,
    },
  ];
  const shownWorkloads = workloadNodes.slice(0, TREE_LIMIT);
  const hidden = workloadNodes.length - shownWorkloads.length;
  const picked = [...nodes, ...workloadNodes].find((item) => item.id === selected);

  const nodeButton = (node: TreeNode) => (
    <li key={node.id}>
      <button type="button" data-node-id={node.id} className={`node node-tone-${node.tone}${selected === node.id ? " selected" : ""}`} aria-pressed={selected === node.id} onClick={() => setSelected(selected === node.id ? null : node.id)}>
        <span className="node-icon" aria-hidden="true"><KindIcon kind={node.icon} /></span>
        <span className="node-body">
          <span className="node-name">{node.title}</span>
          <span className="node-kind">{node.kind}</span>
          <span className="node-chip"><StatusIcon tone={node.tone} /><span className="node-chip-text">{node.chip}</span></span>
        </span>
      </button>
    </li>
  );

  return (
    <article className="secret-detail app-view">
      <header className="answer app-head">
        <div className="title-row">
          <div className="app-title">
            <span className="app-icon" aria-hidden="true"><KindIcon kind="secret" /></span>
            <h1 tabIndex={-1}><code>{secret.namespace}/{secret.name}</code></h1>
            <ReadyTag ready={secret.ready} reason={secret.reason} />
            {linked.length > 0 && (
              <span className="secret-chips" role="group" aria-labelledby="secret-credentials">
                <span id="secret-credentials" className="sr-only">Credential</span>
                {linked.map((credential) => {
                  const item = credentials.find((entry) => entry.id === credential.id);
                  const verdict = item?.verdict ?? credential.plan?.verdict ?? "UNKNOWN";
                  return (
                    <a key={credential.id} className="secret-chip" href={credentialHref(credential.id)} title={`Rotate now: ${verdictLabel(verdict)}`}>
                      <KindIcon kind="store" /><Id text={credential.displayName} /><span className={`verdict-tag tone-${verdictTone(verdict)}`}>{verdictLabel(verdict)}</span>
                    </a>
                  );
                })}
              </span>
            )}
          </div>
          <div className="toolbar" role="toolbar" aria-label="Actions">
            <ActionButton label="Sync now" variant="primary" request={{ action: "sync", kind: "SyncedSecret", namespace: secret.namespace, name: secret.name }} />
            <EditButton kind="SyncedSecret" namespace={secret.namespace} name={secret.name} />
            <GuidedButton label="Describe command" icon="terminal" command={describeCommand("SyncedSecret", secret.namespace, secret.name)} />
            <button type="button" className="button small" onClick={() => window.dispatchEvent(new Event("rotaseer:refresh"))}>Refresh</button>
          </div>
        </div>
      </header>

      <div className="status-strip" role="list" aria-label="Status">
        <StatusCard title="Health" tone={tone} label={healthLabel(secret)} detail={secret.reason ? readyState(secret.ready, secret.reason).label : "No reason reported"} />
        <StatusCard title="Sync" tone={secret.syncedVersions.length > 0 && tone === "ok" ? "ok" : tone === "failed" ? "failed" : "idle"} label={syncLabel(secret)} detail={secret.lastSyncTime ? `Last sync ${formatTime(secret.lastSyncTime, now)}` : "Not synced yet"} />
        <StatusCard title="Source" tone={sourceTone(source)} label={source ? readyState(source.ready, source.reason).label : "Not found"} detail={`${providerName(secret.sourceProvider)}, ${sourceTitle(sourceRef)}`} />
        <StatusCard title="Rollout" tone={rolloutOff ? "pending" : secret.rollout === "Auto" ? "ok" : "idle"} label={rolloutOff ? "Turned off" : secret.rollout} detail={secret.rollout === "Auto" ? "Restarts workloads after a sync" : "Restarts nothing"} />
      </div>

      <ManagedBanner owner={managedBy} object={`SyncedSecret ${secret.namespace}/${secret.name}`} />
      <Tabs tabs={tabs} value={tab} onChange={setTab} label="Views" />

      <section {...tabPanelProps("summary", tab)}>
        {callout && (
          <div className={`callout callout-${callout.tone === "pending" ? "idle" : callout.tone}`} role="note">
            <p><strong>{callout.title}</strong> {callout.text}</p>
            {callout.command && <pre className="inline-command"><code>{callout.command}</code></pre>}
          </div>
        )}
        <div className="secret-tree-wrap map">
          <div className="secret-tree" aria-label="Resource tree">
            <ul className="tree-col">{nodeButton(nodes[0])}</ul>
            <span className="tree-link" aria-hidden="true" />
            <ul className="tree-col">{nodeButton(nodes[1])}</ul>
            <span className="tree-link" aria-hidden="true" />
            <ul className="tree-col">{nodeButton(nodes[2])}</ul>
            <span className="tree-link" aria-hidden="true" />
            <ul className="tree-col">
              {shownWorkloads.map(nodeButton)}
              {shownWorkloads.length === 0 && <li className="tree-empty">No workload reads it</li>}
              {hidden > 0 && <li><button type="button" className="node node-more" onClick={() => setTab("consumers")}><span className="node-body"><span className="node-name">{hidden} more</span><span className="node-kind">Open the consumers tab</span></span></button></li>}
            </ul>
          </div>
        </div>
        {picked && (
          <NodePanel id={picked.id} label={`${picked.kind} ${picked.title}`} onClose={() => setSelected(null)}>
            <div className="node-panel-head">
              <span className={`node-panel-kind state-${picked.tone}`}><StatusIcon tone={picked.tone} />{picked.kind}</span>
              <h3 className="node-panel-title" tabIndex={-1} data-panel-heading><Id text={picked.title} /></h3>
              <button type="button" className="button small" onClick={() => setSelected(null)}>Close</button>
            </div>
            <dl className="node-panel-fields">
              {picked.fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>
            {picked.href && <a className="button small" href={picked.href}>{picked.linkText}</a>}
            {picked.drawer && <button type="button" className="button small" onClick={() => setDrawer(true)}>Open Secret details</button>}
            {picked.command && <Command text={picked.command} label="Command" />}
          </NodePanel>
        )}
        <div className="secret-cards">
          <div className="secret-card"><h3>Rollout</h3><p>{rolloutText(secret.rollout)}</p></div>
          <dl className="secret-card secret-facts">
            <div><dt>Target Secret</dt><dd><code>{secret.target}</code></dd></div>
            <div><dt>Source</dt><dd className="source-cell"><ProviderBadge provider={secret.sourceProvider} /><a href={sourceHref(sourceRef)}><Id text={sourceTitle(sourceRef)} /></a>{!source && <span className="problem">Source not found</span>}</dd></div>
            <div><dt>Refresh</dt><dd>Every <code>{refresh}</code></dd></div>
            <div><dt>Last sync</dt><dd>{secret.lastSyncTime ? formatTime(secret.lastSyncTime, now) : "Not yet"}</dd></div>
            <div><dt>Last change</dt><dd>{secret.lastChangeTime ? formatTime(secret.lastChangeTime, now) : "Not yet"}</dd></div>
            {linked.length === 0 && <div><dt>Credential</dt><dd>{EMPTY_TEXT.noCredential}</dd></div>}
          </dl>
        </div>
      </section>

      <section {...tabPanelProps("consumers", tab)}>
        {consumers.length === 0 ? <p className="empty">{EMPTY_TEXT.noConsumers}</p> : (
          <div className="ops-table-wrap">
            <table className="ops-table consumers-table">
              <thead><tr><th scope="col">Workload</th><th scope="col">Kind</th><th scope="col">Mode</th><th scope="col">On rotation</th><th scope="col" className="num">Pods</th><th scope="col" className="col-actions"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {consumers.map(({ consumer, binding }) => <ConsumerRow key={`${refName(consumer.workload)}:${consumer.container ?? ""}:${consumer.mode}`} consumer={consumer} rollout={binding.rollout} namespace={secret.namespace} />)}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section {...tabPanelProps("secret", tab)}>
        <div className="secret-meta">
          <dl className="secret-card secret-facts">
            <div><dt>Secret</dt><dd><code>{secret.target}</code> in <code>{secret.namespace}</code></dd></div>
            <div><dt>Keys</dt><dd>{plural(secret.keyCount, "data entry", "data entries")}{secret.dataFromCount > 0 && `, ${plural(secret.dataFromCount, "whole object")} split into keys`}</dd></div>
            <div><dt>Held version</dt><dd>{info.heldVersion ? <code title={info.heldVersion}>{shortVersion(info.heldVersion)}</code> : <span className="quiet">Not synced yet</span>}</dd></div>
            <div><dt>Previous version</dt><dd>{first?.previousVersion ? <code title={first.previousVersion}>{shortVersion(first.previousVersion)}</code> : <span className="quiet">None seen</span>}</dd></div>
            <div><dt>Synced at</dt><dd>{info.syncedAt ? formatTime(info.syncedAt, now) : <span className="quiet">Not seen</span>}</dd></div>
            <div><dt>Owner</dt><dd><code>SyncedSecret/{secret.name}</code></dd></div>
            <div><dt>Managed by</dt><dd>{managedBy ? `${managedBy}. Change it in Git.` : "Rotaseer only"}</dd></div>
            <div><dt>Rollout</dt><dd>{secret.rollout}</dd></div>
          </dl>
          <div className="secret-card">
            <h3>What this page cannot show</h3>
            <p>{NO_VALUE_NOTE}</p>
            <button type="button" className="button small" onClick={() => setDrawer(true)}>Open Secret details</button>
          </div>
        </div>
        {secret.remoteKeys.length === 0 ? <p className="empty">{EMPTY_TEXT.noKeys}</p> : (
          <div className="ops-table-wrap">
            <table className="ops-table">
              <thead><tr><th scope="col">Remote key</th><th scope="col">Synced version</th><th scope="col">Synced at</th></tr></thead>
              <tbody>
                {secret.remoteKeys.map((key) => {
                  const version = secret.syncedVersions.find((item) => item.key === key);
                  return (
                    <tr key={key}>
                      <td data-label="Remote key"><code>{key}</code></td>
                      <td data-label="Version">{version ? <code className="version" title={version.version}>{shortVersion(version.version)}</code> : <span className="quiet">Not synced yet</span>}</td>
                      <td data-label="Synced at">{version?.syncedAt ? formatTime(version.syncedAt, now) : <span className="quiet">Not seen</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section {...tabPanelProps("manifest", tab)}>
        <p className="panel-note">The SyncedSecret manifest, as the API server holds it. Rotaseer never reads the Secret it writes.</p>
        {manifest.step === "ready" && manifest.manifest ? (
          <pre className="manifest" tabIndex={0} aria-label="SyncedSecret manifest"><code>{manifest.manifest}</code></pre>
        ) : manifest.step === "loading" ? <p className="loading" role="status">Loading the manifest</p> : (
          <>
            <p className="secret-note">{manifest.step === "off" ? mode.reason : "The manifest could not be read with your access."}</p>
            <CliBlock label="Get the manifest" command={`kubectl get syncedsecret ${secret.name} -n ${secret.namespace} -o yaml`} output={`apiVersion: rotaseer.io/v1alpha1`} />
          </>
        )}
      </section>

      <section {...tabPanelProps("history", tab)}>
        <p className="panel-note">The versions this SyncedSecret has written. Put an old value back with <code>rotaseer put</code>. A version is never deleted for you.</p>
        {secret.syncedVersions.length === 0 ? <p className="empty">This SyncedSecret has not written a version yet.</p> : (
          <div className="ops-table-wrap">
            <table className="ops-table">
              <thead><tr><th scope="col">Remote key</th><th scope="col">Version</th><th scope="col">Synced at</th></tr></thead>
              <tbody>
                {secret.syncedVersions.map((version) => (
                  <tr key={`${version.key}:${version.version}`}>
                    <td data-label="Remote key"><code>{version.key}</code></td>
                    <td data-label="Version"><code title={version.version}>{shortVersion(version.version)}</code></td>
                    <td data-label="Synced at">{version.syncedAt ? formatTime(version.syncedAt, now) : <span className="quiet">Not seen</span>}</td>
                  </tr>
                ))}
                {found.filter(({ binding }) => binding.previousVersion).map(({ binding }) => (
                  <tr key={`previous:${binding.previousVersion}`}>
                    <td data-label="Remote key"><span className="quiet">Before the last change</span></td>
                    <td data-label="Version"><code title={binding.previousVersion}>{shortVersion(binding.previousVersion)}</code></td>
                    <td data-label="Synced at"><span className="quiet">Previous version</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <ul className="history-events">
          <li><strong>Last sync</strong> {secret.lastSyncTime ? formatTime(secret.lastSyncTime, now) : "Not yet"}</li>
          <li><strong>Last change</strong> {secret.lastChangeTime ? formatTime(secret.lastChangeTime, now) : "Not yet"}</li>
          {first?.lastUpdatedEvent && <li><strong>Updated event</strong> {formatTime(first.lastUpdatedEvent, now)}</li>}
        </ul>
      </section>
      {drawer && <SecretDrawer secret={info} now={now} onClose={() => setDrawer(false)} />}
    </article>
  );
}

function ConsumerRow({ consumer, rollout, namespace }: { consumer: Consumer; rollout?: string; namespace: string }) {
  const effect = onRotation(consumer, rollout);
  const tone = EFFECT_TONE[effect.tone];
  return (
    <tr>
      <td data-label="Workload"><Id strong text={refName(consumer.workload)} />{consumer.container && <span className="sub">container {consumer.container}</span>}</td>
      <td data-label="Kind">{consumer.workload.kind}</td>
      <td data-label="Mode"><code>{consumer.mode}</code></td>
      <td data-label="On rotation"><span className={`row-status state-${tone}`} title={effect.text}><StatusIcon tone={tone} />{effect.tone === "ok" ? "Picks it up" : effect.tone === "act" ? "Needs restart" : "Cannot restart"}</span><span className="sub">{effect.text}</span></td>
      <td data-label="Pods" className="num">{consumer.pods ? consumer.pods.length : <span className="quiet">Not known</span>}</td>
      <td className="col-actions">
        <span className="obj-actions">
          {RESTARTABLE.includes(consumer.workload.kind) && (
            <ActionButton label="Restart" request={{ action: "restart", kind: consumer.workload.kind, namespace: consumer.workload.namespace ?? namespace, name: consumer.workload.name }} />
          )}
          <ObjectMenu kind={consumer.workload.kind} namespace={consumer.workload.namespace ?? namespace} name={consumer.workload.name} />
        </span>
      </td>
    </tr>
  );
}
