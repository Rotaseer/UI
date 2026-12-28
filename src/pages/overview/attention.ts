import { verdictLabel } from "../../format";
import { readyBucket, readyState, sourceTitle } from "../../inventory";
import { credentialPods } from "../../pods";
import { credentialHref, credentialsHref, secretHref, secretsHref, sourceHref } from "../../route";
import { credentialLabels } from "../credentials/credentialFilters";
import type { Credential, CredentialSummary, SecretSummary, SourceSummary } from "../../types";

// Pure counts for the overview tiles and the "what needs me now" list. The same
// predicates drive the filtered credential list, so a tile count and the list it opens agree.

export const INFLIGHT_STATES = ["PENDING_SYNC", "SYNCED", "CONSUMERS_PENDING", "STALLED"];

export type StateFilter = "" | "inflight" | "retire";
export type PodsFilter = "" | "old";

export interface PodFacts {
  tracked: number; // pods whose value age is known
  current: number;
  old: number;
}

export function podFacts(credential: Credential): PodFacts {
  const facts: PodFacts = { tracked: 0, current: 0, old: 0 };
  for (const row of credentialPods(credential, null)) {
    if (row.value === "current") { facts.tracked += 1; facts.current += 1; }
    else if (row.value === "stale") { facts.tracked += 1; facts.old += 1; }
  }
  return facts;
}

export function podFactsById(details: Record<string, Credential>): Record<string, PodFacts> {
  return Object.fromEntries(Object.entries(details).map(([id, credential]) => [id, podFacts(credential)]));
}

export function matchesState(item: Pick<CredentialSummary, "rotationState">, state: StateFilter | string): boolean {
  if (state === "inflight") return INFLIGHT_STATES.includes(item.rotationState ?? "");
  if (state === "retire") return item.rotationState === "RETIRE_READY";
  return true;
}

export function matchesPods(facts: PodFacts | undefined, pods: PodsFilter | string): boolean {
  return pods === "old" ? (facts?.old ?? 0) > 0 : true;
}

export type TileId = "blocked" | "inflight" | "failing" | "oldpods" | "retire";

export interface AttentionTile {
  id: TileId;
  label: string;
  count: number | null; // null while pod data is still loading
  detail: string;
  tone: "ok" | "pending" | "failed" | "idle";
  href: string;
}

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export interface AttentionInput {
  credentials: CredentialSummary[];
  secrets: SecretSummary[];
  sources: SourceSummary[];
  facts?: Record<string, PodFacts>;
}

export function attentionTiles({ credentials, secrets, facts }: AttentionInput): AttentionTile[] {
  const blocked = credentials.filter((item) => item.verdict === "BLOCKED").length;
  const inflight = credentials.filter((item) => matchesState(item, "inflight"));
  const stalled = inflight.filter((item) => item.rotationState === "STALLED").length;
  const failing = secrets.filter((item) => readyBucket(item.ready) === "failing").length;
  const retire = credentials.filter((item) => matchesState(item, "retire")).length;

  let tracked = 0, current = 0, old = 0;
  for (const item of credentials) {
    const known = facts?.[item.id];
    if (!known) continue;
    tracked += known.tracked; current += known.current; old += known.old;
  }
  const oldTile: AttentionTile = !facts
    ? { id: "oldpods", label: "Pods on an old value", count: null, detail: "Reading pods", tone: "idle", href: "#/credentials?pods=old" }
    : {
      id: "oldpods",
      label: "Pods on an old value",
      count: old,
      detail: tracked === 0 ? "No pod has a known value age" : `${current} of ${plural(tracked, "pod")} run the new value`,
      tone: old > 0 ? "pending" : "ok",
      href: "#/credentials?pods=old",
    };

  return [
    { id: "blocked", label: "Blocked credentials", count: blocked, detail: blocked ? "Cannot rotate yet" : "Every plan can proceed", tone: blocked ? "failed" : "ok", href: credentialsHref("BLOCKED") },
    { id: "inflight", label: "Rotations in flight", count: inflight.length, detail: inflight.length ? (stalled ? `${stalled} stalled` : "Waiting on consumers") : "No rotation running", tone: stalled ? "failed" : inflight.length ? "pending" : "ok", href: "#/credentials?state=inflight" },
    { id: "failing", label: "Failing syncs", count: failing, detail: failing ? `${plural(failing, "SyncedSecret")} not syncing` : "Every SyncedSecret syncs", tone: failing ? "failed" : "ok", href: secretsHref(failing ? { ready: "failing" } : {}) },
    oldTile,
    { id: "retire", label: "Retire ready", count: retire, detail: retire ? "The old version can go" : "Nothing to retire", tone: retire ? "pending" : "idle", href: "#/credentials?state=retire" },
  ];
}

export type RowKind = "credential" | "secret" | "source";

export interface AttentionRow {
  key: string;
  kind: RowKind;
  tone: "failed" | "pending";
  status: string; // the short verdict, such as Blocked or Failing sync
  title: string;
  why: string;
  href: string;
  credentialId?: string;
  secret?: SecretSummary;
  source?: SourceSummary;
  // The list view fills this in so the row can offer Sync.
  summaryRef?: CredentialSummary;
}

const TONE_RANK = { failed: 0, pending: 1 } as const;

// Every row that needs attention, failed first. The page decides how many to show at once.
export function attentionRows({ credentials, secrets, sources, facts }: AttentionInput): AttentionRow[] {
  const rows: AttentionRow[] = [];
  for (const source of sources) {
    if (source.ready === "True") continue;
    const state = readyState(source.ready, source.reason);
    rows.push({
      key: `source:${sourceTitle(source)}`, kind: "source", tone: state.tone === "failed" ? "failed" : "pending", status: state.label,
      title: sourceTitle(source), why: `${plural(source.syncedSecretCount, "SyncedSecret")} ${source.syncedSecretCount === 1 ? "depends" : "depend"} on it. Describe the source to see why.`, href: sourceHref(source), source,
    });
  }
  for (const secret of secrets) {
    const bucket = readyBucket(secret.ready);
    if (bucket === "ready") continue;
    rows.push({
      key: `secret:${secret.namespace}/${secret.name}`, kind: "secret", tone: bucket === "failing" ? "failed" : "pending",
      status: bucket === "failing" ? "Failing sync" : "Not reported",
      title: `${secret.namespace}/${secret.name}`,
      why: bucket === "failing" ? (secret.reason === "TargetNotOwned" ? "The target Secret exists and Rotaseer does not own it." : "A new version will not reach the Secret.") : "The controller has not written a status yet.",
      href: secretHref(secret.namespace, secret.name), secret,
    });
  }
  const labels = credentialLabels(credentials);
  const failingNames = secrets.filter((secret) => secret.ready !== "True").map((secret) => `${secret.namespace}/${secret.name}`);
  for (const item of credentials) {
    const known = facts?.[item.id];
    let status = "";
    let tone: AttentionRow["tone"] = "pending";
    let why = item.reason ?? "";
    if (item.rotationState === "STALLED") { status = "Stalled"; tone = "failed"; why = "Consumers did not pick up the new value in time."; }
    else if (item.verdict === "BLOCKED") {
      // A blocked plan caused by a failing SyncedSecret is already listed above.
      if (failingNames.some((name) => item.reason?.includes(name))) continue;
      status = "Blocked"; tone = "failed"; why = item.reason ?? "The plan is blocked.";
    } else if (item.rotationState === "RETIRE_READY") { status = "Retire ready"; why = "Every consumer holds the new value. The old version can go."; }
    else if (matchesState(item, "inflight")) { status = "Rotation in flight"; why = "Waiting for consumers to adopt the new value."; }
    else if (known && known.old > 0) { status = "Old value"; why = `${plural(known.old, "pod")} run an older value. ${known.current} of ${known.tracked} run the new one.`; }
    else if (item.verdict === "UNKNOWN") { status = verdictLabel(item.verdict); why = item.reason ?? "Rotaseer cannot tell yet."; }
    else continue;
    rows.push({ key: `credential:${item.id}`, kind: "credential", tone, status, title: labels[item.id] ?? item.displayName, why, href: credentialHref(item.id), credentialId: item.id });
  }
  return rows.sort((a, b) => TONE_RANK[a.tone] - TONE_RANK[b.tone]);
}
