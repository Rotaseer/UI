import { useId, useState, type ReactNode } from "react";
import { EditButton, RESTARTABLE } from "../actions";
import { ActionPanel, type ActionTarget } from "../actions/ActionPanel";
import { CliBlock } from "../actions/CliBlock";
import { convertEsoCommand, getVersionsCommand, putCommand, restartCommand, retireCommand, syncCommand } from "../actions/commands";
import { GuidedButton } from "../actions/GuidedButton";
import { KebabMenu, type KebabItem } from "../actions/KebabMenu";
import { useActionMode } from "../actions/useActionMode";
import { usePopover } from "../actions/usePopover";
import { refName } from "../format";
import { Icon, type IconName } from "../icons";
import type { Binding, Credential, Rotation } from "../types";
import { esoSyncCommands } from "../pages/credentials/targets";
import { retireCommandFor, useNewVersionSeen } from "./RotateStepper";
import "./credential.css";

interface Props {
  credential: Credential;
  rotation: Rotation | null;
  onRotate: () => void;
  onVerification: () => void;
  onRefresh?: () => void;
  refreshing?: boolean;
  receipt: string;
  onDownloadReceipt: () => void;
}

// The dashboard syncs SyncedSecrets. An ExternalSecret is synced in the terminal.
const SYNCABLE = ["SyncedSecret"];

const managedOf = (binding: Binding): string | undefined => (binding as { managedBy?: string }).managedBy ?? (binding.externalSecret as { managedBy?: string }).managedBy;

/** SyncedSecrets (or ExternalSecrets) behind the credential, with whether they hold the new version. */
export function syncTargets(credential: Credential, rotation: Rotation | null): ActionTarget[] {
  return credential.bindings
    .filter((binding) => binding.externalSecret.namespace && SYNCABLE.includes(binding.externalSecret.kind ?? ""))
    .map((binding) => {
      const ref = binding.externalSecret;
      const proof = rotation?.bindings.find((item) => refName(item.externalSecret) === refName(ref));
      const stale = !!rotation && proof?.status !== "updated";
      const failing = !!binding.syncState && !["healthy", "synced"].includes(binding.syncState.toLowerCase());
      return {
        kind: ref.kind ?? "SyncedSecret",
        namespace: ref.namespace ?? "",
        name: ref.name,
        state: stale || failing ? "Out of date" : "Up to date",
        note: failing ? `Sync is ${binding.syncState.toLowerCase()}.` : stale ? "Does not hold the new version yet." : undefined,
        managedBy: managedOf(binding),
      };
    });
}

/** Workloads that read the credential. Those with a pod on an old value are marked out of date. */
export function restartTargets(credential: Credential, rotation: Rotation | null): ActionTarget[] {
  const seen = new Map<string, ActionTarget>();
  for (const binding of credential.bindings) {
    for (const consumer of binding.consumers) {
      const workload = consumer.workload;
      if (!workload.namespace || !RESTARTABLE.includes(workload.kind) || seen.has(refName(workload))) continue;
      const proof = rotation?.consumers.find((item) => refName(item.workload) === refName(workload));
      const needs = proof ? proof.status !== "adopted" : false;
      seen.set(refName(workload), {
        kind: workload.kind,
        namespace: workload.namespace,
        name: workload.name,
        state: needs ? "Out of date" : "Up to date",
        note: proof && needs ? "Runs the old value." : consumer.reloadHint && consumer.reloadHint !== "none" ? `Reloads itself (${consumer.reloadHint}).` : undefined,
        managedBy: managedOf(binding),
      });
    }
  }
  return [...seen.values()];
}

function editTargets(credential: Credential): Array<{ kind: "SyncedSecret" | "SecretSource"; namespace: string; name: string }> {
  const list: Array<{ kind: "SyncedSecret" | "SecretSource"; namespace: string; name: string }> = [];
  for (const binding of credential.bindings) {
    const ref = binding.externalSecret;
    if (ref.kind === "SyncedSecret" && ref.namespace) list.push({ kind: "SyncedSecret", namespace: ref.namespace, name: ref.name });
  }
  const [kind, ...rest] = credential.key.storeRef.split("/");
  if (kind === "SecretSource" && rest.length === 2) list.push({ kind: "SecretSource", namespace: rest[0], name: rest[1] });
  return list;
}

interface ToolProps {
  icon?: IconName;
  label: string;
  onClick?: () => void;
  reason?: string;
  primary?: boolean;
  busy?: boolean;
  expanded?: boolean;
}

// One button of the row. A disabled one keeps its place and tooltip, and still answers a click.
function Tool({ icon, label, onClick, reason, primary, busy, expanded }: ToolProps) {
  return (
    <button type="button" className={`button small tool${primary ? " tool-primary" : ""}${reason ? " is-disabled" : ""}`} aria-disabled={reason ? true : undefined} aria-expanded={expanded}
      title={reason || label} onClick={reason && !onClick ? undefined : onClick} data-busy={busy || undefined}>
      {icon && <Icon name={icon} />}<span>{label}</span>
    </button>
  );
}

function Guide({ title, action, targets }: { title: string; action: "sync" | "restart"; targets: ActionTarget[] }) {
  const mode = useActionMode();
  const shown = targets.slice(0, 5);
  return (
    <>
      <p className="pop-title">{title}</p>
      <p className="pop-caption">
        {mode.reason}{mode.mode === "signed-out" && <> <a href="/auth/login">Sign in</a>.</>}{mode.mode === "off" && <> <a href="#/scope">Turn actions on</a>.</>} Or run this in your terminal.
      </p>
      {shown.map((target) => {
        const cmd = action === "sync" ? syncCommand(target.kind, target.namespace, target.name) : restartCommand(target.kind, target.namespace, target.name);
        return <CliBlock key={`${target.kind}:${target.namespace}/${target.name}`} label={`${target.kind} ${target.name}`} command={cmd.command} output={cmd.output} />;
      })}
      {targets.length > shown.length && <p className="pop-caption">and {targets.length - shown.length} more with the same command.</p>}
    </>
  );
}

// Sync and Restart. With actions on they open the panel. Otherwise the same button shows the terminal command.
function PanelTool({ icon, label, action, targets, emptyReason, terminal }: { icon: IconName; label: string; action: "sync" | "restart"; targets: ActionTarget[]; emptyReason: string; terminal?: { reason: string; commands: string[] } }) {
  const mode = useActionMode();
  const [panel, setPanel] = useState(false);
  const { open, setOpen, style, triggerRef, popRef } = usePopover<HTMLButtonElement>({ width: 440 });
  const id = useId();
  const empty = targets.length === 0;
  const terminalOnly = empty && !!terminal && terminal.commands.length > 0;
  const reason = terminalOnly ? terminal.reason : empty ? emptyReason : mode.enabled ? undefined : mode.reason;
  const click = () => {
    if (terminalOnly) { setOpen(!open); return; }
    if (empty) return;
    if (mode.enabled) setPanel(true);
    else setOpen(!open);
  };
  return (
    <>
      <button ref={triggerRef} type="button" className={`button small tool${reason ? " is-disabled" : ""}`} aria-disabled={reason ? true : undefined} aria-haspopup="dialog" aria-expanded={open || panel}
        aria-controls={open ? id : undefined} title={reason || `${label} ${targets.length}`} onClick={click}>
        <Icon name={icon} /><span>{label}</span>
      </button>
      {open && (
        <div id={id} ref={popRef} className="pop" style={style} role="dialog" aria-label={label}>
          {terminalOnly ? (
            <>
              <p className="pop-title">{label}</p>
              <p className="pop-caption">{terminal.reason} Run this in your terminal.</p>
              <CliBlock label="Terminal" command={terminal.commands.join("\n")} />
            </>
          ) : <Guide title={label} action={action} targets={targets} />}
        </div>
      )}
      {panel && <ActionPanel title={label} action={action} targets={targets} onClose={() => setPanel(false)} />}
    </>
  );
}

function EditTool({ credential }: { credential: Credential }) {
  const mode = useActionMode();
  const { open, setOpen, style, triggerRef, popRef } = usePopover<HTMLButtonElement>({ width: 520 });
  const id = useId();
  const targets = editTargets(credential);
  const reason = targets.length === 0 ? "Nothing here to edit. This credential has no SyncedSecret." : mode.enabled ? undefined : mode.reason;
  return (
    <>
      <button ref={triggerRef} type="button" className={`button small tool${reason ? " is-disabled" : ""}`} aria-disabled={reason ? true : undefined} aria-haspopup="dialog" aria-expanded={open}
        aria-controls={open ? id : undefined} title={reason || "Edit a manifest"} onClick={() => targets.length > 0 && setOpen(!open)}>
        <Icon name="edit" /><span>Edit</span>
      </button>
      {open && (
        <div id={id} ref={popRef} className="pop" style={style} role="dialog" aria-label="Edit">
          <p className="pop-title">Edit</p>
          <p className="pop-caption">{mode.enabled ? "Opens the manifest with a diff first. Nothing is applied before you confirm." : `${mode.reason}. The same edit in a terminal is kubectl edit.`}</p>
          <ul className="edit-list">
            {targets.map((target) => (
              <li key={`${target.kind}:${target.namespace}/${target.name}`}>
                <span className="edit-name"><span className="step-target-kind">{target.kind}</span> <code title={`${target.namespace}/${target.name}`}>{target.namespace}/{target.name}</code></span>
                <EditButton kind={target.kind} namespace={target.namespace} name={target.name} onClosed={() => { setOpen(false); triggerRef.current?.focus(); }} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

function copyText(text: string) {
  void navigator.clipboard?.writeText(text);
}

function ActionsChip(): ReactNode {
  const mode = useActionMode();
  if (mode.mode === "live") return <span className="actions-chip chip-live" title={`Runs as ${mode.user}`}>Runs as {mode.user}</span>;
  // The app bar and the caption under the toolbar already say the session is simulated.
  if (mode.mode === "simulated") return null;
  if (mode.mode === "signed-out") return <a className="actions-chip chip-off" href="/auth/login">Sign in to run actions</a>;
  return <a className="actions-chip chip-off" href="#/scope" title={mode.reason}>Actions off</a>;
}

// Argo CD style row: always there, same order, every button visible with the reason when it cannot run.
export function CredentialToolbar({ credential, rotation, onRotate, onVerification, onRefresh, refreshing, receipt, onDownloadReceipt }: Props) {
  const seen = useNewVersionSeen(credential, rotation);
  const sync = syncTargets(credential, rotation);
  const restart = restartTargets(credential, rotation);
  const put = putCommand({ source: credential.key.storeRef, key: credential.key.key });
  const retire = credential.plan.steps.find((step) => step.kind === "retire");
  const retireText = retireCommandFor(retire?.command || retireCommand(credential.key.provider, rotation?.oldVersion ?? "", credential.key.key).command, rotation?.oldVersion ?? "");
  const allowed = !!rotation?.retire.recommended;
  const blockers = allowed ? [] : rotation ? (rotation.retire.blockers.length ? rotation.retire.blockers : ["The proof does not allow it yet."]) : ["No rotation seen yet."];
  const versions = getVersionsCommand({ source: credential.key.storeRef, key: credential.key.key });
  const imported = credential.origin === "eso";

  const items: KebabItem[] = [
    { label: "Copy receipt", onSelect: () => copyText(receipt), disabledReason: rotation ? undefined : "No rotation seen yet." },
    { label: "Download receipt", onSelect: onDownloadReceipt, disabledReason: rotation ? undefined : "No rotation seen yet." },
    { label: "Copy get-versions command", command: versions.command },
  ];
  if (imported) {
    for (const binding of credential.bindings) {
      const ref = binding.externalSecret;
      if (ref.kind === "ExternalSecret" && ref.namespace) items.push({ label: `Convert ${ref.name} from ESO`, command: convertEsoCommand(ref.namespace, ref.name).command });
    }
  }

  return (
    <div className="cred-toolbar" role="toolbar" aria-label="Credential actions">
      <GuidedButton label="Write new version" icon="terminal" command={put} why="Only the CLI writes a value. Save it to new-value.json on your machine first. The dashboard never takes a value."
        watch={{ done: seen, waiting: "Waiting for syncedVersion to change", doneText: "New version seen" }} />
      <PanelTool icon="sync" label="Sync" action="sync" targets={sync} emptyReason="No SyncedSecret to sync." terminal={{ reason: "This credential syncs through ESO.", commands: esoSyncCommands(credential) }} />
      <PanelTool icon="restart" label="Restart consumers" action="restart" targets={restart} emptyReason="No workload reads this value." />
      <EditTool credential={credential} />
      <Tool label="Rotate" primary onClick={onRotate} />
      <Tool icon="refresh" label={refreshing ? "Refreshing" : "Refresh"} onClick={onRefresh} reason={onRefresh ? undefined : "Refresh from the top bar."} busy={refreshing} />
      <Tool label="Verification" onClick={onVerification} />
      <span className="tool-pair">
        <GuidedButton label="Retire" icon="terminal" command={{ command: retireText, output: "" }} locked={allowed ? false : blockers}
          why="This disables the old version. It does not delete it, so you can undo it." />
        <KebabMenu label="More credential actions" items={items} />
      </span>
      <span className="toolbar-end"><ActionsChip /></span>
    </div>
  );
}

