import { describe, expect, it } from "vitest";
import rawFixture from "./demo/fixture.json";
import { withStoryPods } from "./demo";
import { age, credentialHealth, credentialPods, heldSince, podHealth, podSummary, podValue, podsNewValue, rowValueAge, sortOldestFirst, syncSummary, valueAge } from "./pods";
import type { Binding, Consumer, Credential, Fixture, Pod } from "./types";

const fixture = rawFixture as unknown as Fixture;
const STORY = "jywg7ybosv6rcfhh";
const story = fixture.details[STORY];
const step = (index: number) => fixture.story[index].rotation;

const pod = (patch: Partial<Pod> = {}): Pod => ({ name: "api-1", phase: "Running", ready: true, restarts: 0, startedAt: "2026-11-02T10:00:00Z", ...patch });
const consumer = (patch: Partial<Consumer> = {}): Consumer => ({
  workload: { kind: "Deployment", namespace: "team", name: "api" }, mode: "env", reloadHint: "none", rolloutComplete: true, pods: [pod()], ...patch,
});
const binding = (patch: Partial<Binding> = {}): Binding => ({
  externalSecret: { kind: "SyncedSecret", namespace: "team", name: "db" }, targetSecret: "db", refreshPolicy: "Periodic",
  refreshInterval: "1h", syncState: "healthy", syncedVersion: "abcdef123456", syncedAt: "2026-11-02T09:00:00Z", consumers: [consumer()], ...patch,
});
const credential = (bindings: Binding[]): Credential => ({ ...story, bindings });

describe("pods", () => {
  it("prints ages like kubectl", () => {
    const now = new Date("2026-11-02T12:00:00Z");
    expect(age("2026-11-02T11:59:15Z", now)).toBe("45s");
    expect(age("2026-11-02T11:48:00Z", now)).toBe("12m");
    expect(age("2026-11-02T07:00:00Z", now)).toBe("5h");
    expect(age("2026-10-30T12:00:00Z", now)).toBe("3d");
    expect(age(undefined, now)).toBe("-");
  });

  it("reads pod health from phase, readiness and reason", () => {
    expect(podHealth(pod())).toEqual({ label: "Running", tone: "ok" });
    expect(podHealth(pod({ ready: false, reason: "CrashLoopBackOff" }))).toEqual({ label: "CrashLoopBackOff", tone: "failed" });
    expect(podHealth(pod({ ready: false, phase: "Pending", reason: "ContainerCreating" }))).toEqual({ label: "ContainerCreating", tone: "pending" });
    expect(podHealth(pod({ ready: false }))).toEqual({ label: "Not ready", tone: "pending" });
    expect(podHealth(pod({ reason: "Terminating" }))).toMatchObject({ tone: "pending" });
    expect(podHealth(pod({ ready: false, phase: "Succeeded" }))).toMatchObject({ label: "Completed", tone: "idle" });
    expect(podHealth(pod({ ready: false, phase: "Failed" }))).toMatchObject({ label: "Failed", tone: "failed" });
  });

  it("knows when a pod still holds an older value", () => {
    const since = "2026-11-02T10:30:00Z";
    expect(podValue(pod(), consumer(), since)).toBe("stale");
    expect(podValue(pod({ startedAt: "2026-11-02T10:31:00Z" }), consumer(), since)).toBe("current");
    expect(podValue(pod(), consumer({ mode: "subPath" }), since)).toBe("stale");
    expect(podValue(pod(), consumer({ mode: "volume" }), since)).toBe("live");
    expect(podValue(pod(), consumer({ mode: "imagePull" }), since)).toBe("none");
    expect(podValue(pod({ startedAt: undefined }), consumer(), since)).toBe("unknown");
    expect(podValue(pod(), consumer(), undefined)).toBe("unknown");
  });

  it("dates the held value from the rotation update when there is one", () => {
    const orders = story.bindings[0];
    expect(heldSince(orders, null)).toBe(orders.syncedAt);
    const proof = step(2)!.bindings.find((item) => item.status === "updated")!;
    const updated = story.bindings.find((item) => item.externalSecret.name === proof.externalSecret.name && item.externalSecret.namespace === proof.externalSecret.namespace)!;
    expect(heldSince(updated, step(2))).toBe(proof.updatedAt);
  });

  it("lists every pod once and sums them up", () => {
    const shared = consumer();
    const rows = credentialPods(credential([binding({ consumers: [shared, { ...shared, mode: "envFrom" }] })]), null);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ value: "current", tone: "ok" });
    expect(podSummary(rows)).toEqual({ label: "1 of 1 ready", tone: "ok", detail: "None holds an older value" });
    expect(podSummary([])).toMatchObject({ label: "No pods" });
  });

  it("gives one health word for the credential", () => {
    const healthy = credential([binding()]);
    expect(credentialHealth(healthy, credentialPods(healthy, null))).toMatchObject({ label: "Healthy", tone: "ok" });
    const failing = credential([binding({ syncState: "failed" })]);
    expect(credentialHealth(failing, credentialPods(failing, null))).toMatchObject({ label: "Degraded", detail: "team/db is not syncing" });
    const crashing = credential([binding({ consumers: [consumer({ pods: [pod({ ready: false, reason: "CrashLoopBackOff" })] })] })]);
    expect(credentialHealth(crashing, credentialPods(crashing, null))).toMatchObject({ label: "Degraded", detail: "api-1: CrashLoopBackOff" });
    const rolling = credential([binding({ consumers: [consumer({ rolloutComplete: false })] })]);
    expect(credentialHealth(rolling, credentialPods(rolling, null))).toMatchObject({ label: "Progressing" });
    const silent = credential([binding({ syncState: "unknown" })]);
    expect(credentialHealth(silent, credentialPods(silent, null))).toMatchObject({ label: "Unknown" });
  });

  it("sums up the sync of all bindings", () => {
    expect(syncSummary(credential([binding()]))).toEqual({ label: "Synced", tone: "ok", detail: "Version abcdef12" });
    expect(syncSummary(credential([binding(), binding({ syncState: "failed", syncedVersion: "999" })]))).toMatchObject({ label: "1 of 2 synced", tone: "failed", detail: "2 versions in use" });
    expect(syncSummary(credential([]))).toMatchObject({ label: "Not synced" });
    const eso = (bindings: Binding[]): Credential => ({ ...credential(bindings), origin: "eso" });
    const esoBinding = (patch: Partial<Binding> = {}) => binding({ externalSecret: { kind: "ExternalSecret", namespace: "legacy", name: "db" }, syncState: "unknown", syncedVersion: undefined, ...patch });
    expect(syncSummary(eso([esoBinding()]))).toEqual({ label: "Not reported by ESO", tone: "idle", detail: "Version not tracked for ESO imports" });
    expect(syncSummary(eso([]))).toMatchObject({ label: "Not synced", detail: "No ExternalSecret reads it" });
    expect(syncSummary(eso([esoBinding({ syncState: "failed" })]))).toMatchObject({ label: "0 of 1 synced", tone: "failed" });
    expect(syncSummary(eso([esoBinding()])).label).not.toMatch(/of/);
    const rotation = step(3)!;
    expect(syncSummary(story, rotation).detail).toBe(`Version ${rotation.newVersion.slice(0, 8)}`);
  });

  it("rolls the demo pods once a consumer adopted the new value", () => {
    expect(withStoryPods(story, null)).toBe(story);
    const rolled = withStoryPods(story, step(3));
    const proof = step(3)!.consumers[0];
    const pods = rolled.bindings.flatMap((item) => item.consumers).find((item) => item.workload.name === proof.workload.name)!.pods!;
    expect(pods.every((item) => item.startedAt === proof.adoptedAt)).toBe(true);
    // Each workload gets its own ReplicaSet hash, and no pod keeps its old name.
    const names = rolled.bindings.flatMap((item) => item.consumers).flatMap((item) => (item.pods ?? []).map((pod) => pod.name));
    const old = story.bindings.flatMap((item) => item.consumers).flatMap((item) => (item.pods ?? []).map((pod) => pod.name));
    const rolledOld = old.filter((name) => pods.some((pod) => pod.name === name));
    expect(rolledOld).toEqual([]);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("value age", () => {
  const synced = "2026-11-02T09:00:00Z";

  it("says a pod started after the sync runs the new value", () => {
    expect(valueAge(pod({ startedAt: "2026-11-02T09:30:00Z" }), synced)).toEqual({ label: "Runs the new value", tone: "ok", older: false });
    expect(valueAge(pod({ startedAt: synced }), synced).older).toBe(false);
  });

  it("says how long before the sync an older pod started", () => {
    expect(valueAge(pod({ startedAt: "2026-11-02T06:00:00Z" }), synced)).toEqual({ label: "Older, started 3h before the sync", tone: "pending", older: true });
    expect(valueAge(pod({ startedAt: "2026-11-02T08:20:00Z" }), synced).label).toBe("Older, started 40m before the sync");
    expect(valueAge(pod({ startedAt: "2026-10-30T09:00:00Z" }), synced).label).toBe("Older, started 3d before the sync");
  });

  it("does not guess when a time is missing or bad", () => {
    expect(valueAge(pod({ startedAt: undefined }), synced).label).toBe("Not known");
    expect(valueAge(pod(), undefined).tone).toBe("idle");
    expect(valueAge(pod({ startedAt: "nope" }), synced).older).toBe(false);
  });

  it("knows how a row reads the Secret", () => {
    const rows = credentialPods(credential([binding({ consumers: [consumer({ mode: "volume" }), consumer({ workload: { kind: "Job", name: "pull", namespace: "team" }, mode: "imagePull", pods: [pod({ name: "pull-1" })] })] })]), null);
    expect(rowValueAge(rows[0]).label).toBe("File follows the Secret");
    expect(rowValueAge(rows[1]).label).toBe("Does not hold it");
    const env = credentialPods(credential([binding({ consumers: [consumer({ pods: [pod({ startedAt: "2026-11-02T06:00:00Z" })] })] })]), null);
    expect(rowValueAge(env[0]).older).toBe(true);
  });
});

describe("pod order and summary", () => {
  const rows = () => credentialPods(credential([binding({ consumers: [consumer({ pods: [
    pod({ name: "new-1", startedAt: "2026-11-02T09:30:00Z" }),
    pod({ name: "old-2", startedAt: "2026-11-02T07:00:00Z" }),
    pod({ name: "old-1", startedAt: "2026-11-02T05:00:00Z" }),
  ] })] })]), null);

  it("lists the oldest value first", () => {
    expect(sortOldestFirst(rows()).map((row) => row.pod.name)).toEqual(["old-1", "old-2", "new-1"]);
  });

  it("does not change the input order", () => {
    const input = rows();
    sortOldestFirst(input);
    expect(input[0].pod.name).toBe("new-1");
  });

  it("counts pods on the new value", () => {
    expect(podsNewValue(rows())).toMatchObject({ current: 1, total: 3, text: "1 of 3 pods run the value the Secret holds", tone: "pending" });
    expect(podsNewValue(rows().slice(0, 1))).toMatchObject({ text: "1 of 1 pod runs the value the Secret holds", tone: "ok" });
    expect(podsNewValue([]).text).toBe("No pod reads this value");
    const files = credentialPods(credential([binding({ consumers: [consumer({ mode: "volume" })] })]), null);
    expect(podsNewValue(files).tone).toBe("idle");
  });
});
