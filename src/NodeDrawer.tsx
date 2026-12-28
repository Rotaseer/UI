import { useEffect, useState, type ReactNode } from "react";
import { ActionButton, EditButton, RESTARTABLE, fetchManifest } from "./actions";
import { CliBlock } from "./actions/CliBlock";
import { restartCommand, syncCommand } from "./actions/commands";
import { useActionMode } from "./actions/useActionMode";
import { simulateManifest } from "./demo/simulate";
import { formatTime, onRotation, readableTimes, readsAs, refName, rotationRunning, statusLabel } from "./format";
import { KindIcon, StatusIcon } from "./icons";
import { shortVersion } from "./inventory";
import type { NodeKind, NodeTarget } from "./mapData";
import { age, heldSince, podHealth, podTone, podValue, type PodRow } from "./pods";
import { secretHref, sourceHref } from "./route";
import { PodDrawer } from "./resources/PodDrawer";
import { SecretDrawer, secretInfoOf } from "./resources/SecretDrawer";
import type { Credential, ObjectRef, Rotation } from "./types";
import { SideDrawer } from "./ui/SideDrawer";
import { Tabs, tabPanelProps } from "./ui/Tabs";
import "./resources/resources.css";

export interface Selection {
  id: string;
  kind: NodeKind;
  target?: NodeTarget;
}

interface Props {
  selection: Selection;
  credential: Credential;
  rotation: Rotation | null;
  demo: boolean;
  now: Date;
  onClose: () => void;
  onShowPods: () => void;
}

type TabId = "node-summary" | "node-manifest" | "node-commands" | "node-actions";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="drawer-field"><dt>{label}</dt><dd>{children}</dd></div>;
}

function sourceLink(storeRef: string): string {
  const [kind, ...rest] = storeRef.split("/");
  if (kind === "ClusterSecretSource" && rest.length === 1) return sourceHref({ kind, name: rest[0] });
  if (kind === "SecretSource" && rest.length === 2) return sourceHref({ kind, namespace: rest[0], name: rest[1] });
  return "";
}

const lower = (kind: string) => kind.toLowerCase();
const ns = (ref: ObjectRef) => (ref.namespace ? ` -n ${ref.namespace}` : "");

// The side panel for one node of the tree: its fields, its state and what you can do with it.
export function NodeDrawer({ selection, credential, rotation, now, onClose, onShowPods }: Props) {
  const [tab, setTab] = useState<TabId>("node-summary");
  useEffect(() => setTab("node-summary"), [selection.id]);
  const target = selection.target ?? {};
  const binding = target.binding !== undefined ? credential.bindings[target.binding] : undefined;

  // Secrets and pods have their own drawers.
  if (selection.kind === "secret" && binding) {
    return <SecretDrawer secret={secretInfoOf(binding, rotation)} now={now} onClose={onClose} />;
  }
  if (selection.kind === "pod" && binding && target.pod && target.workload) {
    const workload = target.workload;
    const consumer = binding.consumers.find((item) => item.workload.kind === workload.kind && refName(item.workload) === refName(workload) && item.mode !== "volume")
      ?? binding.consumers.find((item) => refName(item.workload) === refName(workload));
    const since = heldSince(binding, rotation);
    const value = consumer ? podValue(target.pod, consumer, since) : "unknown";
    const row: PodRow = { pod: target.pod, workload, binding, value, health: podHealth(target.pod), tone: podTone(target.pod, value), since };
    return <PodDrawer row={row} rotation={rotation} now={now} onClose={onClose} />;
  }
  let kindLabel = "";
  let title = "";
  let where = "";
  let tone = "idle";
  let state = "";
  let fields: ReactNode = null;
  let commands: string[] = [];
  let actions: ReactNode = null;
  let manifest: { kind: string; namespace: string; name: string } | undefined;
  const equivalents: Array<{ label: string; command: string; output: string }> = [];

  if (selection.kind === "store") {
    kindLabel = "Remote key";
    title = credential.key.key;
    const link = sourceLink(credential.key.storeRef);
    tone = rotation ? "ok" : "idle";
    state = rotation ? (rotation.retire.recommended ? "Old version can retire" : rotationRunning(rotation.state) ? "Rotation in progress" : "Rotation verified") : "No rotation seen";
    fields = (
      <>
        <Field label="Source">{link ? <a href={link}><code>{credential.key.storeRef}</code></a> : <code>{credential.key.storeRef}</code>}</Field>
        <Field label="Provider"><code>{credential.key.provider}</code></Field>
        {(credential.key.location || credential.key.region) && <Field label="Location"><code>{credential.key.location || credential.key.region}</code></Field>}
        {credential.key.mount && <Field label="Mount"><code>{credential.key.mount}</code></Field>}
        {credential.properties.length > 0 && <Field label="Properties">{credential.properties.map((item) => <code key={item} className="ns">{item}</code>)}</Field>}
        {rotation?.newVersion && <Field label="New version"><code title={rotation.newVersion}>{shortVersion(rotation.newVersion)}</code> since {formatTime(rotation.t0, now)}</Field>}
        {rotation?.oldVersion && <Field label="Old version"><code title={rotation.oldVersion}>{shortVersion(rotation.oldVersion)}</code></Field>}
        {credential.producers.length > 0 && <Field label="Written by">{credential.producers.map((item) => <code key={refName(item)} className="ns">{refName(item)}</code>)}</Field>}
        <Field label="Stale window">{credential.plan.maxStaleWindow || "Not known"}</Field>
      </>
    );
    const [kind, ...rest] = credential.key.storeRef.split("/");
    if (rest.length) commands = [`kubectl get ${lower(kind)} ${rest[rest.length - 1]}${rest.length === 2 ? ` -n ${rest[0]}` : ""} -o wide`];
    if (kind === "SecretSource" && rest.length === 2) {
      manifest = { kind, namespace: rest[0], name: rest[1] };
      actions = <EditButton kind="SecretSource" namespace={rest[0]} name={rest[1]} />;
    }
  } else if (selection.kind === "cluster" && target.parent) {
    kindLabel = "ClusterExternalSecret";
    title = target.parent.name;
    const children = credential.bindings.filter((item) => item.parent && refName(item.parent) === refName(target.parent!));
    state = `Owns ${children.length}`;
    fields = <Field label="Creates">{children.map((item) => <code key={refName(item.externalSecret)} className="ns">{refName(item.externalSecret)}</code>)}</Field>;
    commands = [`kubectl get clusterexternalsecret ${target.parent.name}`];
  } else if (selection.kind === "external" && binding) {
    const ref = binding.externalSecret;
    kindLabel = ref.kind || "ExternalSecret";
    title = ref.name;
    where = ref.namespace ?? "";
    const sync = binding.syncState?.toLowerCase() ?? "";
    tone = sync === "failed" ? "failed" : sync === "healthy" || sync === "synced" ? "ok" : "idle";
    state = sync === "failed" ? `Sync failing${binding.syncReason ? `, ${binding.syncReason}` : ""}` : sync === "healthy" || sync === "synced" ? "Synced" : sync ? `Sync ${sync}` : "Not reported";
    fields = (
      <>
        <Field label="Writes Secret">{ref.namespace ? <a href={secretHref(ref.namespace, ref.name)}><code>{binding.targetSecret}</code></a> : <code>{binding.targetSecret}</code>}</Field>
        <Field label="Refresh">{binding.refreshPolicy}{binding.refreshPolicy === "Periodic" && <>, every <code>{binding.refreshInterval || "?"}</code></>}</Field>
        {binding.rollout && <Field label="Rollout">{binding.rollout === "Auto" ? "Auto, restarts consumers after a change" : "Manual"}</Field>}
        {binding.syncedVersion && <Field label="Version"><code title={binding.syncedVersion}>{shortVersion(binding.syncedVersion)}</code>{binding.syncedAt && <> since {formatTime(binding.syncedAt, now)}</>}</Field>}
        {binding.previousVersion && <Field label="Previous"><code title={binding.previousVersion}>{shortVersion(binding.previousVersion)}</code></Field>}
        {binding.versionPin && <Field label="Pinned to"><code>{binding.versionPin}</code></Field>}
        <Field label="Last sync">{formatTime(binding.lastSyncTime, now)}</Field>
        {binding.parent && <Field label="Owner"><code>ClusterExternalSecret/{binding.parent.name}</code></Field>}
      </>
    );
    commands = [`kubectl describe ${lower(kindLabel)} ${ref.name}${ns(ref)}`];
    if (ref.namespace) {
      actions = (
        <>
          <ActionButton label="Sync now" request={{ action: "sync", kind: kindLabel, namespace: ref.namespace, name: ref.name }} />
          {kindLabel === "SyncedSecret" && <EditButton kind="SyncedSecret" namespace={ref.namespace} name={ref.name} />}
        </>
      );
      equivalents.push({ label: "Sync now", ...syncCommand(kindLabel, ref.namespace, ref.name) });
      if (kindLabel === "SyncedSecret") manifest = { kind: kindLabel, namespace: ref.namespace, name: ref.name };
    }
  } else if ((selection.kind === "workload" || selection.kind === "more") && binding && target.workload) {
    const workload = target.workload;
    const consumers = binding.consumers.filter((item) => item.workload.kind === workload.kind && refName(item.workload) === refName(workload));
    const first = consumers[0];
    kindLabel = workload.kind;
    title = workload.name;
    where = workload.namespace ?? "";
    const proof = rotation?.consumers.find((item) => item.workload.kind === workload.kind && refName(item.workload) === refName(workload));
    const effect = first ? onRotation(first, binding.rollout) : undefined;
    tone = proof ? (proof.status === "adopted" ? "ok" : proof.status === "failed_check" ? "failed" : "pending") : first && !first.rolloutComplete && RESTARTABLE.includes(workload.kind) ? "pending" : "idle";
    state = proof ? `${statusLabel(proof.status)}, grade ${proof.grade}` : first?.rolloutComplete ? "Rolled out" : RESTARTABLE.includes(workload.kind) ? "Rolling out" : workload.kind;
    const pods = first?.pods ?? [];
    fields = (
      <>
        <Field label="Reads it as">{consumers.map((item) => <span key={`${item.mode}:${item.container ?? ""}`} className="drawer-line">{readsAs(item)}</span>)}</Field>
        {effect && <Field label="On rotation">{effect.text}</Field>}
        {first?.reloadHint && first.reloadHint !== "none" && <Field label="Reload">{first.reloadHint === "reloader" ? "Reloader" : first.reloadHint === "hot" ? "App reloads the file" : first.reloadHint}</Field>}
        {first?.verifyUrl && <Field label="App check"><code>{first.verifyUrl}</code></Field>}
        {first?.oldestReadyPodStart && <Field label="Oldest pod">{formatTime(first.oldestReadyPodStart, now)}</Field>}
        <Field label="Pods">
          {pods.length === 0 ? "None reported" : (
            <ul className="drawer-pods">
              {pods.map((pod) => <li key={pod.name}><StatusIcon tone={podHealth(pod).tone} /><code>{pod.name}</code><span className="sub-inline">{podHealth(pod).label}, {age(pod.startedAt, now)}</span></li>)}
            </ul>
          )}
          {pods.length > 0 && <button type="button" className="link-button" onClick={onShowPods}>Open the Pods tab</button>}
        </Field>
        {proof && <Field label="Evidence"><ul className="evidence">{proof.evidence.map((line) => <li key={line}>{readableTimes(line, now)}</li>)}</ul></Field>}
      </>
    );
    commands = RESTARTABLE.includes(workload.kind)
      ? [`kubectl rollout status ${lower(workload.kind)}/${workload.name}${ns(workload)}`, `kubectl rollout restart ${lower(workload.kind)}/${workload.name}${ns(workload)}`]
      : [`kubectl describe ${lower(workload.kind)} ${workload.name}${ns(workload)}`];
    if (workload.namespace && RESTARTABLE.includes(workload.kind)) {
      actions = <ActionButton label="Restart" request={{ action: "restart", kind: workload.kind, namespace: workload.namespace, name: workload.name }} />;
      equivalents.push({ label: "Restart", ...restartCommand(workload.kind, workload.namespace, workload.name) });
    }
  }

  const tabs: Array<{ id: TabId; label: string }> = [{ id: "node-summary", label: "Summary" }];
  if (manifest) tabs.push({ id: "node-manifest", label: "Manifest" });
  tabs.push({ id: "node-commands", label: "Commands" }, { id: "node-actions", label: "Actions" });
  const current = tabs.some((item) => item.id === tab) ? tab : "node-summary";

  return (
    <SideDrawer focusKey={selection.id} tone={tone} icon={<KindIcon kind={selection.kind} />} kind={<>{kindLabel}{where && <> in <code>{where}</code></>}</>} title={<code>{title}</code>} onClose={onClose}>
      {state && <p className={`drawer-state state-${tone}`}><StatusIcon tone={tone} />{state}</p>}
      <Tabs label="Details" value={current} onChange={setTab} tabs={tabs} />
      <div className="drawer-pane" {...tabPanelProps("node-summary", current)}>
        <dl className="drawer-fields">{fields}</dl>
      </div>
      {manifest && (
        <div className="drawer-pane" {...tabPanelProps("node-manifest", current)}>
          {current === "node-manifest" && <ManifestView {...manifest} />}
        </div>
      )}
      <div className="drawer-pane" {...tabPanelProps("node-commands", current)}>
        {commands.length > 0 ? commands.map((command) => <CliBlock key={command} command={command} />) : <p className="drawer-empty">No command for this object.</p>}
        <p className="drawer-note">Logs are not offered here. They can hold values.</p>
      </div>
      <div className="drawer-pane" {...tabPanelProps("node-actions", current)}>
        <ActionsPane actions={actions} equivalents={equivalents} />
      </div>
    </SideDrawer>
  );
}

// What you can do with the object, and the terminal command for each, so a server with actions off still has a way.
function ActionsPane({ actions, equivalents }: { actions: ReactNode; equivalents: Array<{ label: string; command: string; output: string }> }) {
  const mode = useActionMode();
  if (!actions && equivalents.length === 0) return <p className="drawer-empty">Nothing to run on this object. Change its owner instead.</p>;
  return (
    <>
      {actions && <div className="drawer-actions">{actions}</div>}
      {!mode.enabled && mode.reason && <p className="drawer-note">{mode.reason}</p>}
      {mode.mode === "simulated" && <p className="drawer-note">Simulated. Nothing runs.</p>}
      {equivalents.map((item) => <CliBlock key={item.label} label={item.label} command={item.command} output={item.output} />)}
    </>
  );
}

// The SyncedSecret or SecretSource as the server holds it. It carries names and settings, never a value.
function ManifestView({ kind, namespace, name }: { kind: string; namespace: string; name: string }) {
  const mode = useActionMode();
  const [state, setState] = useState<{ text?: string; error?: string }>({});
  useEffect(() => {
    let cancelled = false;
    setState({});
    if (mode.mode === "live" || mode.mode === "simulated") {
      const load = mode.mode === "simulated" ? Promise.resolve(simulateManifest(kind, namespace, name)) : fetchManifest(kind, namespace, name);
      load.then((found) => {
        if (cancelled) return;
        const text = typeof found === "string" ? found : found.manifest;
        setState(text ? { text } : { error: "The manifest could not be loaded. You may not have access to it." });
      }).catch(() => { if (!cancelled) setState({ error: "The manifest could not be loaded." }); });
    }
    return () => { cancelled = true; };
  }, [mode.mode, kind, namespace, name]);
  const command = `kubectl get ${kind.toLowerCase()} ${name} -n ${namespace} -o yaml`;
  if (mode.mode !== "live" && mode.mode !== "simulated") {
    return (
      <>
        <p className="drawer-note">{mode.mode === "signed-out" ? "Sign in to load it here, or run this in your terminal." : "Run this in your terminal."}</p>
        <CliBlock command={command} />
      </>
    );
  }
  if (state.error) return <><p className="drawer-note" role="alert">{state.error}</p><CliBlock command={command} /></>;
  if (!state.text) return <p className="drawer-empty" role="status">Loading the manifest</p>;
  return <pre className="manifest-view" tabIndex={0} aria-label={`${kind} manifest`}>{state.text}</pre>;
}
