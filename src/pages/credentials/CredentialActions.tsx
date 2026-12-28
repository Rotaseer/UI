import { useState, type ReactNode } from "react";
import { ActionPanel, type ActionTarget } from "../../actions/ActionPanel";
import { convertEsoCommand, getVersionsCommand } from "../../actions/commands";
import { KebabMenu, type KebabItem } from "../../actions/KebabMenu";
import { useActionMode } from "../../actions/useActionMode";
import { Icon } from "../../icons";
import { credentialHref } from "../../route";
import type { Credential, CredentialSummary } from "../../types";
import { GuideButton } from "./GuideButton";
import { esoSyncCommands, syncCommands, syncTargets } from "./targets";

export interface PanelRequest {
  title: string;
  action: "sync" | "restart";
  targets: ActionTarget[];
}

// One slide-in panel for a page. Rows ask it to open, the page renders `element`.
export function useActionPanel(): { open: (request: PanelRequest) => void; element: ReactNode } {
  const [request, setRequest] = useState<PanelRequest | null>(null);
  const element = request ? <ActionPanel title={request.title} action={request.action} targets={request.targets} onClose={() => setRequest(null)} /> : null;
  return { open: setRequest, element };
}

interface Props {
  summary: CredentialSummary;
  detail?: Credential;
  openPanel: (request: PanelRequest) => void;
  // The name shown to people and screen readers when two credentials share a name.
  label?: string;
}

// What a Sync button on a credential can do, from its SyncedSecrets and ESO bindings.
export function syncPlan(summary: CredentialSummary, detail: Credential | undefined) {
  const targets = detail ? syncTargets(detail, summary) : [];
  const eso = detail ? esoSyncCommands(detail) : [];
  return { targets, eso, loading: !detail };
}

// Sync for a credential. Always shown. Opens the panel when actions run, a terminal guide otherwise.
export function CredentialSync({ summary, detail, openPanel, label = summary.displayName }: Props) {
  const { enabled } = useActionMode();
  const { targets, eso, loading } = syncPlan(summary, detail);

  if (loading) {
    return <button type="button" className="button small action-button action-quiet is-disabled" aria-disabled="true" title="Reading the SyncedSecrets of this credential"><Icon name="sync" /><span>Sync</span></button>;
  }
  if (targets.length === 0 && eso.length === 0) {
    return <button type="button" className="button small action-button action-quiet is-disabled" aria-disabled="true" title="No SyncedSecret reads this credential"><Icon name="sync" /><span>Sync</span></button>;
  }
  if (targets.length === 0) {
    return <GuideButton label="Sync" command={eso.join("\n")} reason="This credential syncs through ESO. Run this in your terminal." why="The dashboard syncs SyncedSecrets. Convert this credential to sync it from here." />;
  }
  if (!enabled) {
    return <GuideButton label="Sync" command={syncCommands(targets)} />;
  }
  return (
    <button type="button" className="button small action-button action-quiet" title={`Sync ${label}`} aria-label={`Sync ${label}`} onClick={() => openPanel({ title: `Sync ${label}`, action: "sync", targets })}>
      <Icon name="sync" /><span>Sync</span>
    </button>
  );
}

// The three dot menu of a credential row or tile.
export function CredentialMenu({ summary, detail, openPanel, label = summary.displayName }: Props) {
  const { enabled, reason } = useActionMode();
  const { targets, eso } = syncPlan(summary, detail);
  const hasTargets = targets.length > 0;
  const items: KebabItem[] = [
    {
      label: "Sync SyncedSecrets",
      onSelect: () => openPanel({ title: `Sync ${label}`, action: "sync", targets }),
      disabledReason: !hasTargets ? (eso.length ? "Syncs through ESO. Copy the command." : "No SyncedSecret reads this credential") : enabled ? undefined : reason,
    },
  ];
  const commands = hasTargets ? syncCommands(targets) : eso.join("\n");
  if (commands) items.push({ label: "Copy sync command", command: commands });
  items.push({ label: "Open credential", href: credentialHref(summary.id) });
  items.push({ label: "Copy get-versions command", command: getVersionsCommand({ source: summary.key.storeRef, key: summary.key.key }).command });
  if (summary.origin === "eso") {
    const first = detail?.bindings.find((binding) => binding.externalSecret.kind === "ExternalSecret")?.externalSecret;
    if (first) items.push({ label: "Copy convert command", command: convertEsoCommand(first.namespace ?? "", first.name).command });
  }
  return <KebabMenu label={`Actions for ${label}`} items={items} />;
}
