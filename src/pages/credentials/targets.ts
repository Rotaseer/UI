import type { ActionTarget } from "../../actions/ActionPanel";
import { syncCommand } from "../../actions/commands";
import { RESTARTABLE } from "../../actions";
import { refName } from "../../format";
import { podValue, heldSince } from "../../pods";
import type { Credential, CredentialSummary } from "../../types";

// What the Sync and Restart panels act on for a credential. Names only.

const SYNC_KIND = "SyncedSecret";

function stateOf(syncState: string, rotationState?: string): string {
  if (syncState === "failed") return "Failing";
  if (rotationState === "PENDING_SYNC") return "OutOfSync";
  return syncState === "healthy" ? "Synced" : "Unknown";
}

export function syncTargets(detail: Credential, summary?: Pick<CredentialSummary, "rotationState">): ActionTarget[] {
  const seen = new Set<string>();
  const targets: ActionTarget[] = [];
  for (const binding of detail.bindings) {
    const ref = binding.externalSecret;
    if (ref.kind !== SYNC_KIND) continue;
    const key = refName(ref);
    if (seen.has(key)) continue;
    seen.add(key);
    targets.push({
      kind: ref.kind,
      namespace: ref.namespace ?? "",
      name: ref.name,
      state: stateOf(binding.syncState, summary?.rotationState),
      note: binding.syncReason || (binding.rollout ? `Rollout ${binding.rollout}` : undefined),
    });
  }
  return targets;
}

// Workloads that read the credential. The ones with pods on an older value start checked.
export function restartTargets(detail: Credential): ActionTarget[] {
  const seen = new Set<string>();
  const targets: ActionTarget[] = [];
  for (const binding of detail.bindings) {
    const since = heldSince(binding, null);
    for (const consumer of binding.consumers) {
      const ref = consumer.workload;
      if (!RESTARTABLE.includes(ref.kind)) continue;
      const key = `${ref.kind}/${refName(ref)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const stale = (consumer.pods ?? []).filter((pod) => podValue(pod, consumer, since) === "stale").length;
      targets.push({
        kind: ref.kind,
        namespace: ref.namespace ?? binding.externalSecret.namespace ?? "",
        name: ref.name,
        state: stale > 0 ? "OutOfSync" : "Synced",
        note: stale > 0 ? `${stale} of ${consumer.pods?.length ?? 0} pods run an older value` : undefined,
      });
    }
  }
  return targets;
}

// The terminal way to sync ExternalSecrets, for credentials that still come from ESO.
export function esoSyncCommands(detail: Credential): string[] {
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const binding of detail.bindings) {
    const ref = binding.externalSecret;
    if (ref.kind !== "ExternalSecret") continue;
    const key = refName(ref);
    if (seen.has(key)) continue;
    seen.add(key);
    lines.push(syncCommand(ref.kind, ref.namespace ?? "", ref.name).command);
  }
  return lines;
}

export function syncCommands(targets: ActionTarget[]): string {
  return targets.map((target) => syncCommand(target.kind, target.namespace, target.name).command).join("\n");
}
