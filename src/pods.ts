import { refName } from "./format";
import type { Binding, Consumer, Credential, ObjectRef, Pod, Rotation } from "./types";

// Pure helpers for pods and the health of a whole credential, in the style of a GitOps app view.

export type Tone = "idle" | "ok" | "pending" | "failed";

const FAILING = new Set([
  "CrashLoopBackOff", "Error", "ImagePullBackOff", "ErrImagePull", "CreateContainerConfigError",
  "CreateContainerError", "InvalidImageName", "OOMKilled", "RunContainerError", "Evicted",
]);

// Kubernetes style age: 45s, 12m, 5h, 3d.
export function age(iso: string | undefined, now: Date): string {
  if (!iso) return "-";
  const seconds = Math.max(0, Math.floor((now.getTime() - Date.parse(iso)) / 1000));
  if (Number.isNaN(seconds)) return "-";
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86_400)}d`;
}

export function podHealth(pod: Pod): { label: string; tone: Tone } {
  if (pod.reason === "Terminating") return { label: "Terminating", tone: "pending" };
  if (pod.phase === "Failed" || (pod.reason && FAILING.has(pod.reason))) return { label: pod.reason || "Failed", tone: "failed" };
  if (pod.phase === "Succeeded") return { label: "Completed", tone: "idle" };
  if (pod.ready) return { label: "Running", tone: "ok" };
  if (pod.phase === "Pending") return { label: pod.reason || "Pending", tone: "pending" };
  if (pod.phase === "Running") return { label: "Not ready", tone: "pending" };
  return { label: pod.phase || "Unknown", tone: "idle" };
}

export type PodValue = "current" | "stale" | "live" | "none" | "unknown";

export const podValueLabels: Record<PodValue, string> = {
  current: "Current value",
  stale: "Older value",
  live: "File follows the Secret",
  none: "Not held",
  unknown: "Not known",
};

// When the Secret got the version it holds now: the rotation update, or the last version change.
export function heldSince(binding: Binding, rotation: Rotation | null): string | undefined {
  const proof = rotation?.bindings.find((item) => refName(item.externalSecret) === refName(binding.externalSecret));
  if (proof?.status === "updated" && proof.updatedAt) return proof.updatedAt;
  return binding.syncedAt;
}

// Whether a pod runs with the value the Secret holds now. Env and subPath copies are fixed at
// pod start, so a pod that started before the Secret changed still has the older value.
export function podValue(pod: Pod, consumer: Consumer, since: string | undefined): PodValue {
  if (consumer.mode === "imagePull") return "none";
  if (consumer.mode === "volume") return "live";
  if (consumer.mode === "csi") return "unknown";
  if (!since || !pod.startedAt) return "unknown";
  return Date.parse(pod.startedAt) >= Date.parse(since) ? "current" : "stale";
}

export function podTone(pod: Pod, value: PodValue): Tone {
  const health = podHealth(pod);
  if (health.tone === "failed") return "failed";
  if (value === "stale") return "pending";
  return health.tone;
}

export interface PodRow {
  pod: Pod;
  workload: ObjectRef;
  binding: Binding;
  value: PodValue;
  health: { label: string; tone: Tone };
  tone: Tone;
  // When the Secret got the version it holds now, so a view can say how far behind a pod is.
  since?: string;
}

// Every pod that reads the credential, once per workload, in the order of the bindings.
export function credentialPods(credential: Credential, rotation: Rotation | null): PodRow[] {
  const rows: PodRow[] = [];
  const seen = new Set<string>();
  for (const binding of credential.bindings) {
    const since = heldSince(binding, rotation);
    for (const consumer of binding.consumers) {
      for (const pod of consumer.pods ?? []) {
        const key = `${consumer.workload.namespace ?? ""}/${pod.name}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const value = podValue(pod, consumer, since);
        rows.push({ pod, workload: consumer.workload, binding, value, health: podHealth(pod), tone: podTone(pod, value), since });
      }
    }
  }
  return rows;
}

export interface Health {
  label: "Healthy" | "Progressing" | "Degraded" | "Unknown";
  tone: Tone;
  detail: string;
}

// One health word for the whole credential: sync state of each binding, then pod states.
export function credentialHealth(credential: Credential, pods: PodRow[]): Health {
  const failing = credential.bindings.filter((binding) => binding.syncState?.toLowerCase() === "failed");
  if (failing.length) return { label: "Degraded", tone: "failed", detail: `${refName(failing[0].externalSecret)} is not syncing` };
  const crashing = pods.filter((row) => row.health.tone === "failed");
  if (crashing.length) return { label: "Degraded", tone: "failed", detail: `${crashing[0].pod.name}: ${crashing[0].health.label}` };
  const waiting = pods.filter((row) => row.health.tone === "pending");
  const rolling = credential.bindings.flatMap((binding) => binding.consumers).filter((consumer) => !consumer.rolloutComplete && ["Deployment", "StatefulSet", "DaemonSet"].includes(consumer.workload.kind));
  if (waiting.length) return { label: "Progressing", tone: "pending", detail: `${waiting[0].pod.name}: ${waiting[0].health.label}` };
  if (rolling.length) return { label: "Progressing", tone: "pending", detail: `${refName(rolling[0].workload)} is rolling out` };
  const unknown = credential.bindings.filter((binding) => !binding.syncState || binding.syncState.toLowerCase() === "unknown");
  if (unknown.length) return { label: "Unknown", tone: "idle", detail: `${refName(unknown[0].externalSecret)} has not reported yet` };
  return { label: "Healthy", tone: "ok", detail: pods.length ? `${pods.length} ${pods.length === 1 ? "pod" : "pods"} running` : "Every sync is healthy" };
}

// The version a binding holds: the one the rotation saw, or the last synced one.
function heldVersionOf(binding: Binding, rotation: Rotation | null): string | undefined {
  const proof = rotation?.bindings.find((item) => refName(item.externalSecret) === refName(binding.externalSecret));
  return proof?.version || binding.syncedVersion;
}

export function syncSummary(credential: Credential, rotation: Rotation | null = null): { label: string; tone: Tone; detail: string } {
  const total = credential.bindings.length;
  const imported = credential.origin === "eso";
  const state = (binding: Binding) => binding.syncState?.toLowerCase() ?? "";
  const synced = credential.bindings.filter((binding) => ["healthy", "synced"].includes(state(binding))).length;
  const failed = credential.bindings.some((binding) => state(binding) === "failed");
  const reported = credential.bindings.filter((binding) => state(binding) && state(binding) !== "unknown").length;
  const versions = [...new Set(credential.bindings.map((binding) => heldVersionOf(binding, rotation)).filter(Boolean))];
  const detail = imported && versions.length === 0 ? "Version not tracked for ESO imports"
    : versions.length === 1 ? `Version ${versions[0]!.slice(0, 8)}` : versions.length > 1 ? `${versions.length} versions in use` : "Version not reported";
  if (total === 0) return { label: "Not synced", tone: "idle", detail: imported ? "No ExternalSecret reads it" : "No SyncedSecret reads it" };
  if (imported && reported === 0) return { label: "Not reported by ESO", tone: "idle", detail };
  if (synced === total) return { label: "Synced", tone: "ok", detail };
  return { label: `${synced} of ${total} synced`, tone: failed ? "failed" : "pending", detail };
}

export function podSummary(pods: PodRow[]): { label: string; tone: Tone; detail: string } {
  if (pods.length === 0) return { label: "No pods", tone: "idle", detail: "No running pod reads it" };
  const stale = pods.filter((row) => row.value === "stale").length;
  const failing = pods.filter((row) => row.health.tone === "failed").length;
  const running = pods.filter((row) => row.pod.ready).length;
  const label = `${running} of ${pods.length} ready`;
  if (failing) return { label, tone: "failed", detail: `${failing} failing` };
  if (stale) return { label, tone: "pending", detail: `${stale} ${stale === 1 ? "has" : "have"} an older value` };
  return { label, tone: running === pods.length ? "ok" : "pending", detail: "None holds an older value" };
}

// The target Secrets of a credential in words, like "db in team", for the empty states.
export function targetSecrets(credential: Credential): string {
  const names = [...new Set(credential.bindings.map((binding) => `${binding.targetSecret} in ${binding.externalSecret.namespace ?? "its namespace"}`))];
  return names.length ? names.join(", ") : "";
}

export function noConsumersText(credential: Credential): string {
  const target = targetSecrets(credential);
  return target ? `No workload in scope mounts or reads the Secret ${target}.` : "No workload in scope reads this value.";
}

export function noPodsText(credential: Credential): string {
  const target = targetSecrets(credential);
  return target ? `No pod in scope uses the Secret ${target}.` : "No pod reads this value right now.";
}

// A short span between two times in words: "40m", "3h", "2d". Never negative.
function span(from: number, to: number): string {
  const seconds = Math.max(0, Math.floor((to - from) / 1000));
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86_400)}d`;
}

export interface ValueAge {
  label: string;
  tone: Tone;
  // True when the pod started before the Secret got its current version.
  older: boolean;
}

// How the value a pod runs compares to the Secret: it started after the sync, or before it.
export function valueAge(pod: Pod, syncedAt: string | undefined): ValueAge {
  if (!pod.startedAt || !syncedAt) return { label: "Not known", tone: "idle", older: false };
  const started = Date.parse(pod.startedAt);
  const synced = Date.parse(syncedAt);
  if (Number.isNaN(started) || Number.isNaN(synced)) return { label: "Not known", tone: "idle", older: false };
  if (started >= synced) return { label: "Runs the new value", tone: "ok", older: false };
  return { label: `Older, started ${span(started, synced)} before the sync`, tone: "pending", older: true };
}

// The value age of a row, which also knows how the workload reads the Secret.
export function rowValueAge(row: PodRow): ValueAge {
  if (row.value === "live") return { label: "File follows the Secret", tone: "idle", older: false };
  if (row.value === "none") return { label: "Does not hold it", tone: "idle", older: false };
  if (row.value === "unknown") return { label: "Not known", tone: "idle", older: false };
  return valueAge(row.pod, row.since);
}

const RANK: Record<PodValue, number> = { stale: 0, unknown: 1, live: 2, none: 3, current: 4 };

// Oldest value first: pods on an older value, then unknown, then the rest. Within a group the oldest start comes first.
export function sortOldestFirst(rows: PodRow[]): PodRow[] {
  const started = (row: PodRow) => (row.pod.startedAt ? Date.parse(row.pod.startedAt) : Number.POSITIVE_INFINITY);
  return [...rows].sort((a, b) => RANK[a.value] - RANK[b.value] || started(a) - started(b) || a.pod.name.localeCompare(b.pod.name));
}

// "14 of 16 pods run the new value". Only pods that hold a copy count: file mounts and image pulls are left out.
export function podsNewValue(rows: PodRow[]): { current: number; total: number; text: string; tone: Tone } {
  const counted = rows.filter((row) => row.value === "current" || row.value === "stale");
  const current = counted.filter((row) => row.value === "current").length;
  const total = counted.length;
  if (rows.length === 0) return { current, total, text: "No pod reads this value", tone: "idle" };
  if (total === 0) return { current, total, text: `${rows.length} ${rows.length === 1 ? "pod reads" : "pods read"} it from a file or not at all`, tone: "idle" };
  const text = `${current} of ${total} ${total === 1 ? "pod runs" : "pods run"} the value the Secret holds`;
  return { current, total, text, tone: current === total ? "ok" : "pending" };
}
