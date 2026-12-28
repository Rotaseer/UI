import { concerns, type Operation } from "../operation";
import type { Credential, Rotation, SecretSummary } from "../types";
import { ADOPTION_STEP, FIRST_ADOPTION_AT, SYNC_AT, simulatedCredential } from "./simulate";

// The demo has no cluster, so a confirmed sync or restart is replayed on the demo data against the clock.
// Every page that shows a credential or a SyncedSecret reads through these, so they agree with the operation card.

// After this long every step of an operation has happened, so the clock can stop.
export const SETTLE_MS = FIRST_ADOPTION_AT + ADOPTION_STEP * 8 + 2000;

const elapsed = (operation: Operation, nowMs: number) => Math.max(0, nowMs - Date.parse(operation.startedAt));

export function settled(history: Operation[], nowMs: number): boolean {
  return history.every((operation) => elapsed(operation, nowMs) > SETTLE_MS);
}

const same = (a: { kind?: string; namespace?: string; name: string }, b: { kind?: string; namespace?: string; name: string }) =>
  (a.kind || "") === (b.kind || "") && (a.namespace || "") === (b.namespace || "") && a.name === b.name;

// A sync brings a new value only while the story rotation still waits for that SyncedSecret.
function bringsNewValue(operation: Operation, rotation: Rotation | null): boolean {
  return !!rotation && rotation.bindings.some((binding) => same(binding.externalSecret, operation.target) && binding.status !== "updated");
}

/** The credential as the cluster would show it now, after the operations that concern it. Oldest first. */
export function applyOperations(credential: Credential, history: Operation[], nowMs: number, rotation: Rotation | null = null): Credential {
  return [...history].reverse().filter((operation) => concerns(operation, credential))
    .reduce((current, operation) => simulatedCredential(current, operation, elapsed(operation, nowMs), bringsNewValue(operation, rotation)), credential);
}

/**
 * SyncedSecrets after the syncs that finished: every sync moves the last sync time,
 * one that brings the new value of the story rotation also moves the last change.
 */
export function applySecretOperations(secrets: SecretSummary[], history: Operation[], nowMs: number, rotation: Rotation | null = null): SecretSummary[] {
  const syncs = [...history].reverse().filter((operation) => operation.action === "sync");
  if (syncs.length === 0) return secrets;
  return secrets.map((secret) => {
    const done = syncs.filter((operation) => same(operation.target, { kind: "SyncedSecret", namespace: secret.namespace, name: secret.name }) && elapsed(operation, nowMs) >= SYNC_AT);
    return done.reduce((current, operation) => {
      const at = new Date(Date.parse(operation.startedAt) + SYNC_AT).toISOString();
      if (!bringsNewValue(operation, rotation)) return { ...current, lastSyncTime: at };
      const version = rotation?.newVersion;
      return {
        ...current, lastSyncTime: at, lastChangeTime: at,
        syncedVersions: current.syncedVersions.map((item) => ({ ...item, syncedAt: at, ...(version ? { version } : {}) })),
      };
    }, secret);
  });
}
