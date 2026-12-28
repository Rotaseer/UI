import type { ReactNode } from "react";
import { nowDate } from "../clock";
import { ActionButton } from "../actions";
import { CliBlock } from "../actions/CliBlock";
import { describeCommand, syncCommand } from "../actions/commands";
import { formatTime, refName } from "../format";
import { KindIcon, StatusIcon } from "../icons";
import { shortVersion } from "../inventory";
import { keysText } from "../pages/secrets/secretText";
import { heldSince } from "../pods";
import { sourceHref } from "../route";
import type { Binding, ObjectRef, Rotation } from "../types";
import { SideDrawer } from "../ui/SideDrawer";
import "./resources.css";

// What the dashboard knows about one target Secret. Names, versions and times only.
export interface SecretInfo {
  name: string;
  namespace: string;
  owner?: ObjectRef; // the SyncedSecret that writes it
  managedBy?: string; // Argo CD, Flux or Helm, when known
  keyCount?: number;
  dataFromCount?: number; // whole objects read through dataFrom
  heldVersion?: string;
  syncedAt?: string;
  previousVersion?: string;
  rollout?: string; // Auto or Manual
  consumers?: Array<{ kind: string; name: string; namespace?: string }>;
}

interface Props {
  secret: SecretInfo;
  now?: Date;
  onClose: () => void;
  onOpenOwner?: (owner: ObjectRef) => void;
}

export const NO_VALUE_NOTE = "Values are not shown. The server cannot read Secrets.";

// The Secret a binding writes, as the drawer wants it.
export function secretInfoOf(binding: Binding, rotation: Rotation | null, managedBy = binding.managedBy): SecretInfo {
  const ref = binding.externalSecret;
  const proof = rotation?.bindings.find((item) => refName(item.externalSecret) === refName(ref));
  const seen = new Set<string>();
  const consumers = binding.consumers.flatMap((item) => {
    const key = `${item.workload.kind}/${refName(item.workload)}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ kind: item.workload.kind, name: item.workload.name, namespace: item.workload.namespace }];
  });
  return {
    name: binding.targetSecret, namespace: ref.namespace ?? "", owner: ref, managedBy,
    heldVersion: (rotation ? proof?.version : undefined) || binding.syncedVersion,
    syncedAt: heldSince(binding, rotation), previousVersion: binding.previousVersion, rollout: binding.rollout, consumers,
  };
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="drawer-field"><dt>{label}</dt><dd>{children}</dd></div>;
}

export function SecretDrawer({ secret, now = nowDate(), onClose, onOpenOwner }: Props) {
  const owner = secret.owner;
  const syncable = owner?.kind === "SyncedSecret" && !!owner.namespace;
  const version = (value: string | undefined) => (value ? <code title={value}>{shortVersion(value)}</code> : "Not reported");
  const describe = describeCommand("Secret", secret.namespace, secret.name);
  const sync = owner ? syncCommand(owner.kind || "SyncedSecret", owner.namespace ?? "", owner.name) : undefined;
  const ownerLink = owner?.kind === "SyncedSecret" || !owner ? "" : owner.kind === "SecretSource" ? sourceHref({ kind: owner.kind, namespace: owner.namespace, name: owner.name }) : "";
  return (
    <SideDrawer focusKey={`secret:${secret.namespace}/${secret.name}`} tone="idle" icon={<KindIcon kind="secret" />}
      kind={<>Secret{secret.namespace && <> in <code>{secret.namespace}</code></>}</>} title={<code>{secret.name}</code>} onClose={onClose}>
      <p className="drawer-state state-idle"><StatusIcon tone="idle" />{secret.heldVersion ? `Holds version ${shortVersion(secret.heldVersion)}` : "Version not reported"}</p>
      {syncable && owner && (
        <div className="drawer-actions">
          <ActionButton label="Sync now" request={{ action: "sync", kind: "SyncedSecret", namespace: owner.namespace!, name: owner.name }} />
        </div>
      )}
      <dl className="drawer-fields">
        <Field label="Name"><code>{secret.name}</code></Field>
        <Field label="Namespace">{secret.namespace ? <code>{secret.namespace}</code> : "Not known"}</Field>
        <Field label="Managed by">{secret.managedBy ? `${secret.managedBy}. Change it in Git.` : "Not reported"}</Field>
        <Field label="Owner">
          {owner ? (onOpenOwner
            ? <button type="button" className="link-button" onClick={() => onOpenOwner(owner)}><code>{owner.kind || "SyncedSecret"}/{owner.name}</code></button>
            : ownerLink ? <a href={ownerLink}><code>{owner.kind}/{owner.name}</code></a> : <code>{owner.kind || "SyncedSecret"}/{owner.name}</code>) : "No owner known"}
        </Field>
        <Field label="Keys">{secret.keyCount === undefined ? "Not reported" : <span className="secret-keys">{keysText({ keyCount: secret.keyCount, dataFromCount: secret.dataFromCount ?? 0 })}</span>}</Field>
        <Field label="Held version">{version(secret.heldVersion)}</Field>
        <Field label="Synced at">{secret.syncedAt ? formatTime(secret.syncedAt, now) : "Not reported"}</Field>
        <Field label="Previous version">{version(secret.previousVersion)}</Field>
        <Field label="Rollout">{secret.rollout === "Auto" ? "Auto, restarts consumers after a change" : secret.rollout === "Manual" ? "Manual, you restart consumers" : "Not set"}</Field>
        <Field label="Used by">
          {secret.consumers?.length
            ? secret.consumers.map((item) => <code key={`${item.kind}/${item.namespace ?? ""}/${item.name}`} className="ns">{item.kind}/{item.name}</code>)
            : "No workload in scope"}
        </Field>
      </dl>
      <p className="drawer-note">{NO_VALUE_NOTE}</p>
      <div className="drawer-commands">
        <h3>Commands</h3>
        <CliBlock label="Describe" command={describe.command} output={describe.output} />
        {sync && owner?.kind === "SyncedSecret" && <CliBlock label="Sync now" command={sync.command} output={sync.output} why="Rotaseer has no sync command. It syncs when this annotation changes." />}
      </div>
    </SideDrawer>
  );
}
