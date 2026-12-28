import { restartCommand } from "../../actions/commands";
import { useActionMode } from "../../actions/useActionMode";
import { Icon } from "../../icons";
import { plural } from "../../ui";
import type { Credential, CredentialSummary } from "../../types";
import type { PanelRequest } from "./CredentialActions";
import { GuideButton } from "./GuideButton";
import { restartTargets, syncCommands, syncTargets } from "./targets";

interface Props {
  selected: CredentialSummary[];
  details?: Record<string, Credential>;
  openPanel: (request: PanelRequest) => void;
  onClear: () => void;
}

const unique = <T extends { kind: string; namespace: string; name: string }>(items: T[]): T[] => {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.kind}/${item.namespace}/${item.name}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

// Shows when rows are ticked. Sync and Restart open the same panel as the page toolbar of a credential.
export function BulkBar({ selected, details, openPanel, onClear }: Props) {
  const { enabled } = useActionMode();
  if (selected.length === 0) return null;
  const found = selected.flatMap((item) => (details?.[item.id] ? [{ item, detail: details[item.id] }] : []));
  const sync = unique(found.flatMap(({ item, detail }) => syncTargets(detail, item)));
  const restart = unique(found.flatMap(({ detail }) => restartTargets(detail)));
  const waiting = found.length < selected.length;
  const label = plural(selected.length, "credential");

  const button = (text: string, icon: "sync" | "restart", count: number, request: PanelRequest, command: string) => {
    if (!enabled) return <GuideButton label={text} icon={icon} command={command || "# Nothing to run for the credentials you picked"} />;
    return (
      <button type="button" className="button small action-button action-primary primary" aria-disabled={count === 0 || undefined} title={count === 0 ? "Nothing to run for the credentials you picked" : undefined} onClick={() => { if (count > 0) openPanel(request); }}>
        <Icon name={icon} /><span>{text}</span>
      </button>
    );
  };

  return (
    <div className="bulk-bar" role="region" aria-label="Selected credentials">
      <strong className="bulk-count">{selected.length} selected</strong>
      <span className="bulk-detail">{waiting ? "Reading their SyncedSecrets" : `${plural(sync.length, "SyncedSecret")} and ${plural(restart.length, "workload")}`}</span>
      <span className="bulk-actions">
        {button("Sync selected", "sync", sync.length, { title: `Sync ${label}`, action: "sync", targets: sync }, syncCommands(sync))}
        {button("Restart consumers", "restart", restart.length, { title: `Restart consumers of ${label}`, action: "restart", targets: restart }, restart.map((target) => restartCommand(target.kind, target.namespace, target.name).command).join("\n"))}
        <button type="button" className="button small" onClick={onClear}>Clear</button>
      </span>
    </div>
  );
}
