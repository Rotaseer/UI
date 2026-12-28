import type { ActionRequest, ActionResult, EditableManifest } from "../actions";
import { RESTARTABLE, templateFor } from "../actions";
import type { Operation } from "../operation";
import type { Credential, Fixture } from "../types";
import rawFixture from "./fixture.json";

// The demo build never calls the server. These functions answer like it would,
// for the objects in the demo data, after a short delay. No value is involved.

export const SIMULATED_DELAY_MS = 400;
// One SyncedSecret whose edit is refused, to show the GitOps guard.
export const GITOPS_DEMO = { kind: "SyncedSecret", namespace: "payments", name: "stripe-api-key", managedBy: "Argo CD" };
// One object the signed in demo user may not touch.
export const FORBIDDEN_DEMO = { kind: "ExternalSecret", namespace: "legacy", name: "partner-webhook" };

const fixture = rawFixture as unknown as Fixture;

const NAME_ALPHABET = "bcdfghjklmnpqrstvwxz2456789";

// A stable pseudo random string from a seed, in the alphabet Kubernetes uses for generated names.
function nameChars(seed: string, length: number): string {
  let state = 2166136261;
  for (const char of seed) state = Math.imul(state ^ char.charCodeAt(0), 16777619) >>> 0;
  let out = "";
  for (let index = 0; index < length; index += 1) {
    state = Math.imul(state ^ (state >>> 15), 2246822519) >>> 0;
    out += NAME_ALPHABET[state % NAME_ALPHABET.length];
  }
  return out;
}

/** A new pod name for a pod of `workload`: the ReplicaSet hash comes from the workload and the round, the suffix from the pod. */
export function freshPodName(name: string, workload: string, round: string): string {
  const match = name.match(/^(.*)-[a-z0-9]{5,10}-[a-z0-9]{5}$/);
  if (!match) return name;
  return `${match[1]}-${nameChars(`${workload}:${round}`, 9)}-${nameChars(`${workload}:${round}:${name}`, 5)}`;
}

function provider(source: Fixture["sources"][number]): string[] {
  const where = source.location ?? "";
  switch (source.provider) {
    case "aws": return ["    aws:", `      region: ${where || "eu-west-1"}`, "      auth:", "        serviceAccount:", "          name: rotaseer-aws"];
    case "azure": return ["    azure:", `      vaultUrl: ${where}`, "      auth:", "        workloadIdentity:", "          serviceAccount: rotaseer-azure"];
    case "gcp": return ["    gcp:", `      projectID: ${where}`, "      auth:", "        workloadIdentity:", "          serviceAccount: rotaseer-gcp"];
    case "vault": return ["    vault:", `      server: ${where}`, `      mount: ${source.mount || "secret"}`, "      auth:", "        kubernetes:", "          role: rotaseer", "          serviceAccount: rotaseer-vault"];
    default: return ["    fake:", "      data: {}"];
  }
}

/** The manifest of a demo object, built from the demo data. Names and settings only, no value. */
export function manifestFor(kind: string, namespace: string, name: string): string {
  const head = (apiKind: string, ns: string) => `apiVersion: rotaseer.io/v1alpha1\nkind: ${apiKind}\nmetadata:\n  name: ${name}\n${ns ? `  namespace: ${ns}\n` : ""}`;
  if (kind === "SyncedSecret") {
    const secret = fixture.secrets.find((item) => item.namespace === namespace && item.name === name);
    if (secret) {
      const keys = secret.keyCount > 0
        ? ["  data:", ...secret.remoteKeys.flatMap((key) => [`    - secretKey: ${key.split("/").pop()}`, "      remoteRef:", `        key: ${key}`])]
        : ["  dataFrom:", ...secret.remoteKeys.map((key) => `    - key: ${key}`)];
      return `${head("SyncedSecret", namespace)}spec:\n  sourceRef:\n    kind: ${secret.source.kind}\n    name: ${secret.source.name}\n  refreshInterval: ${secret.refreshInterval || "1h"}\n  target:\n    name: ${secret.target}\n${keys.join("\n")}\n  rollout:\n    strategy: ${secret.rollout}\n`;
    }
  }
  if (kind === "SecretSource" || kind === "ClusterSecretSource") {
    const source = fixture.sources.find((item) => item.kind === kind && (item.namespace ?? "") === namespace && item.name === name);
    if (source) return `${head(kind, namespace)}spec:\n  provider:\n${provider(source).join("\n")}\n`;
  }
  return templateFor(kind, namespace, name);
}

function known(): Set<string> {
  const keys = new Set<string>();
  for (const secret of fixture.secrets) keys.add(`SyncedSecret/${secret.namespace}/${secret.name}`);
  for (const source of fixture.sources) keys.add(`${source.kind}/${source.namespace ?? ""}/${source.name}`);
  for (const credential of Object.values(fixture.details)) {
    for (const binding of credential.bindings) {
      keys.add(`${binding.externalSecret.kind}/${binding.externalSecret.namespace ?? ""}/${binding.externalSecret.name}`);
      for (const consumer of binding.consumers) keys.add(`${consumer.workload.kind}/${consumer.workload.namespace ?? ""}/${consumer.workload.name}`);
    }
  }
  return keys;
}

const KNOWN = known();
const idOf = (kind: string, namespace: string, name: string) => `${kind}/${namespace}/${name}`;
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function isGitOps(kind: string, namespace: string, name: string): boolean {
  return kind === GITOPS_DEMO.kind && namespace === GITOPS_DEMO.namespace && name === GITOPS_DEMO.name;
}

function describeChange(request: ActionRequest): string {
  const target = `${request.namespace ? `${request.namespace}/` : ""}${request.name}`;
  if (request.action === "sync") return `Sync ${request.kind} ${target}`;
  if (request.action === "restart") return `Restart the pods of ${request.kind} ${target}`;
  return `Apply ${request.kind} ${target}`;
}

// A small line diff: removed lines first, then added lines. Enough for the demo editor.
function lineDiff(before: string, after: string): string {
  const old = before.split("\n");
  const next = after.split("\n");
  const gone = old.filter((line) => line.trim() && !next.includes(line)).map((line) => `- ${line}`);
  const added = next.filter((line) => line.trim() && !old.includes(line)).map((line) => `+ ${line}`);
  return [...gone, ...added].join("\n");
}

export function simulateManifestSync(kind: string, namespace: string, name: string): EditableManifest {
  if (!KNOWN.has(idOf(kind, namespace, name))) return { outcome: "not_found" };
  const base = { outcome: "allowed" as const, manifest: manifestFor(kind, namespace, name), resourceVersion: "sim-1" };
  return isGitOps(kind, namespace, name) ? { ...base, managed: GITOPS_DEMO.managedBy } : base;
}

export async function simulateManifest(kind: string, namespace: string, name: string): Promise<EditableManifest> {
  await pause(SIMULATED_DELAY_MS);
  return simulateManifestSync(kind, namespace, name);
}

/** Answers a dry run or a confirmed change for the demo data. */
export async function simulateRun(request: ActionRequest, dryRun: boolean, delayMs = SIMULATED_DELAY_MS): Promise<ActionResult> {
  await pause(delayMs);
  const answer = (outcome: ActionResult["outcome"], extra: Partial<ActionResult> = {}): ActionResult => ({ outcome, dryRun, change: describeChange(request), ...extra });
  if (!KNOWN.has(idOf(request.kind, request.namespace, request.name))) return answer("not_found", { change: "" });
  if (request.kind === FORBIDDEN_DEMO.kind && request.namespace === FORBIDDEN_DEMO.namespace && request.name === FORBIDDEN_DEMO.name) return answer("forbidden");
  if (request.action === "sync" && request.kind !== "SyncedSecret") return answer("invalid");
  if (request.action === "restart" && !RESTARTABLE.includes(request.kind)) return answer("invalid");
  if (request.action === "apply") {
    const before = manifestFor(request.kind, request.namespace, request.name);
    const diff = lineDiff(before, request.manifest ?? before);
    const managed = isGitOps(request.kind, request.namespace, request.name) ? GITOPS_DEMO.managedBy : undefined;
    if (managed) return dryRun ? answer("allowed", { diff, resourceVersion: "sim-1", managed }) : answer("invalid", { managed });
    if (!diff) return answer("unchanged", { resourceVersion: "sim-1" });
    return dryRun ? answer("allowed", { diff, resourceVersion: "sim-1" }) : answer("applied", { diff, resourceVersion: "sim-2" });
  }
  return answer(dryRun ? "allowed" : "applied");
}

// When each step of a simulated operation happens, in ms after the confirm.
export const SYNC_AT = 1500;
export const FIRST_ADOPTION_AT = 3000;
export const ADOPTION_STEP = 1500;
export const RESTART_ADOPTION_AT = 2000;

const same = (a: { kind?: string; namespace?: string; name: string }, b: { kind?: string; namespace?: string; name: string }) =>
  (a.kind || "") === (b.kind || "") && (a.namespace || "") === (b.namespace || "") && a.name === b.name;

/**
 * The credential as the cluster would show it `elapsedMs` after a confirmed
 * operation: the controller syncs first, then each workload gets new pods.
 */
export function simulatedCredential(credential: Credential, operation: Pick<Operation, "action" | "target" | "startedAt">, elapsedMs: number, changed = true): Credential {
  const start = Date.parse(operation.startedAt);
  const at = (ms: number) => new Date(start + ms).toISOString();
  let order = 0;
  const bindings = credential.bindings.map((binding) => {
    const matches = operation.action === "sync" && same(binding.externalSecret, operation.target);
    const auto = (binding.rollout ?? "").toLowerCase() === "auto";
    const synced = matches && elapsedMs >= SYNC_AT;
    // A sync with nothing new only moves the sync time. A new version also moves the version time.
    const next = synced ? { ...binding, lastSyncTime: at(SYNC_AT), ...(changed ? { syncedAt: at(SYNC_AT), lastUpdatedEvent: at(SYNC_AT) } : {}) } : binding;
    const consumers = binding.consumers.map((consumer) => {
      let adoptAt: number | null = null;
      if (operation.action === "restart" && same(consumer.workload, operation.target)) adoptAt = RESTART_ADOPTION_AT;
      else if (matches && auto && changed) adoptAt = FIRST_ADOPTION_AT + ADOPTION_STEP * order++;
      if (adoptAt === null) return consumer;
      if (elapsedMs < adoptAt) return { ...consumer, rolloutComplete: elapsedMs >= (matches ? SYNC_AT : 500) ? false : consumer.rolloutComplete };
      return { ...consumer, rolloutComplete: true, oldestReadyPodStart: at(adoptAt), pods: consumer.pods?.map((pod) => ({ ...pod, name: freshPodName(pod.name, consumer.workload.name, operation.startedAt), phase: "Running", ready: true, reason: undefined, startedAt: at(adoptAt), restarts: 0 })) };
    });
    return { ...next, consumers };
  });
  return { ...credential, bindings };
}
