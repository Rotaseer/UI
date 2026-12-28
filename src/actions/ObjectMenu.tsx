import { useState } from "react";
import { EditDrawer, RESTARTABLE } from "../actions";
import { secretHref, sourceHref } from "../route";
import { ActionPanel } from "./ActionPanel";
import { describeCommand, restartCommand, syncCommand } from "./commands";
import { KebabMenu, type KebabItem } from "./KebabMenu";

interface Props {
  kind: string;
  namespace: string;
  name: string;
  managedBy?: string;
  /** Opens the details of the object in the page that owns the menu. */
  onOpenPanel?: () => void;
}

type Open = "sync" | "restart" | "edit" | null;

/** The row menu for an object. It builds the right items for each kind. */
export function ObjectMenu({ kind, namespace, name, managedBy, onOpenPanel }: Props) {
  const [open, setOpen] = useState<Open>(null);
  const describe = describeCommand(kind, namespace, name).command;
  const items: KebabItem[] = [];

  if (kind === "SyncedSecret") {
    items.push(
      { label: "Sync now", onSelect: () => setOpen("sync") },
      { label: "Edit", onSelect: () => setOpen("edit") },
      { label: "Copy kubectl command", command: syncCommand(kind, namespace, name).command },
      onOpenPanel ? { label: "Open details", onSelect: onOpenPanel } : { label: "Open details", href: secretHref(namespace, name) },
    );
  } else if (kind === "ExternalSecret") {
    items.push({ label: "Copy kubectl command", command: syncCommand(kind, namespace, name).command }, { label: "Describe command", command: describe });
  } else if (kind === "SecretSource" || kind === "ClusterSecretSource") {
    items.push(
      kind === "SecretSource" ? { label: "Edit", onSelect: () => setOpen("edit") } : { label: "Edit", disabledReason: "Edit a ClusterSecretSource with kubectl." },
      { label: "Describe command", command: describe },
      onOpenPanel ? { label: "Open details", onSelect: onOpenPanel } : { label: "Open details", href: sourceHref({ kind, namespace: namespace || undefined, name }) },
    );
  } else if (kind === "Pod") {
    items.push({ label: "Copy describe command", command: describe });
    if (onOpenPanel) items.push({ label: "Open pod", onSelect: onOpenPanel });
  } else if (kind === "Secret") {
    items.push({ label: "Copy describe command", command: describe });
    if (onOpenPanel) items.push({ label: "Open details", onSelect: onOpenPanel });
  } else {
    const restartable = RESTARTABLE.includes(kind);
    items.push(
      restartable ? { label: "Restart", onSelect: () => setOpen("restart") } : { label: "Restart", disabledReason: `A ${kind} picks up the value the next time it starts.` },
      restartable ? { label: "Copy rollout command", command: restartCommand(kind, namespace, name).command } : { label: "Copy describe command", command: describe },
    );
    if (onOpenPanel) items.push({ label: "Open details", onSelect: onOpenPanel });
  }

  return (
    <>
      <KebabMenu label={`Actions for ${name}`} items={items} />
      {(open === "sync" || open === "restart") && (
        <ActionPanel title={name} action={open} targets={[{ kind, namespace, name, managedBy }]} onClose={() => setOpen(null)} />
      )}
      {open === "edit" && (kind === "SyncedSecret" || kind === "SecretSource") && <EditDrawer kind={kind} namespace={namespace} name={name} onClose={() => setOpen(null)} />}
    </>
  );
}
