import { readyBucket, spaced, type Tone } from "../../inventory";
import type { SecretSummary } from "../../types";

// Plain words for what a SyncedSecret is doing. No values, only names and states.

export function rolloutText(rollout: string): string {
  return rollout === "Auto"
    ? "Auto. After a new version lands, the controller restarts Deployments, StatefulSets and DaemonSets in this namespace that read the Secret."
    : "Manual. The controller updates the Secret and restarts nothing. Workloads that read it at start need a restart.";
}

export function secretTone(secret: SecretSummary): Tone {
  const bucket = readyBucket(secret.ready);
  return bucket === "ready" ? "ok" : bucket === "failing" ? "failed" : "idle";
}

// What the SyncedSecret writes: named keys, whole objects read through dataFrom, or both.
export function keysText(secret: Pick<SecretSummary, "keyCount" | "dataFromCount">): string {
  const keys = secret.keyCount === 1 ? "1 key" : `${secret.keyCount} keys`;
  const whole = secret.dataFromCount > 0 ? (secret.dataFromCount === 1 ? "1 whole object" : `${secret.dataFromCount} whole objects`) : "";
  if (!whole) return keys;
  return secret.keyCount === 0 ? whole : `${keys} and ${whole}`;
}

export function healthLabel(secret: SecretSummary): string {
  const bucket = readyBucket(secret.ready);
  return bucket === "ready" ? "Healthy" : bucket === "failing" ? "Failing" : "Not reported yet";
}

export function syncLabel(secret: SecretSummary): string {
  const bucket = readyBucket(secret.ready);
  if (bucket === "failing") return "Sync failed";
  if (bucket === "unknown") return "Not synced yet";
  return secret.syncedVersions.length > 0 ? "Synced" : "Not synced yet";
}

export function versionText(secret: SecretSummary): string {
  return secret.syncedVersions.length > 0 ? "" : "Not synced yet";
}

export interface Callout {
  tone: "failed" | "idle" | "pending";
  title: string;
  text: string;
  command?: string;
}

// The explanation shown above the tree. Returns null when nothing needs saying.
export function calloutFor(secret: SecretSummary): Callout | null {
  const describe = `kubectl describe syncedsecret ${secret.name} -n ${secret.namespace}`;
  if (secret.reason === "TargetNotOwned") {
    return {
      tone: "failed",
      title: "The target Secret is not managed by Rotaseer.",
      text: `A Secret named ${secret.target} already exists in ${secret.namespace}. Rotaseer only writes Secrets it owns, so it left it alone. Point this SyncedSecret at a new target name, or delete the old Secret once nothing else manages it. To see who owns it, run:`,
      command: `kubectl get secret ${secret.target} -n ${secret.namespace} -o jsonpath={.metadata.ownerReferences}`,
    };
  }
  if (secret.reason === "RolloutDisabled") {
    return {
      tone: "pending",
      title: "Rollout is turned off in the controller.",
      text: "The Secret still updates, but nothing restarts after a new version. Restart the workloads by hand.",
      command: describe,
    };
  }
  const bucket = readyBucket(secret.ready);
  if (bucket === "failing") {
    return {
      tone: "failed",
      title: `Sync failed${secret.reason ? `: ${spaced(secret.reason).toLowerCase()}` : ""}.`,
      text: "A new version will not reach the Secret until the cause is fixed. The events show why.",
      command: describe,
    };
  }
  if (bucket === "unknown") {
    return { tone: "idle", title: "The controller has not reported on it yet.", text: "Check that the controller runs and watches this namespace.", command: describe };
  }
  return null;
}

export const EMPTY_TEXT = {
  noSecrets: "No SyncedSecrets yet. Secrets that ESO manages show up on the Credentials page.",
  noMatch: "No SyncedSecrets match. Clear the filters or try another search.",
  noConsumers: "No workload in scope reads this Secret.",
  noKeys: "This SyncedSecret reads no remote keys.",
  noCredential: "No credential page for it yet. It appears once the server groups its remote keys.",
};
