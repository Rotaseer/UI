import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Credential, Fixture } from "../types";
import rawFixture from "./fixture.json";
import { ADOPTION_STEP, manifestFor, FIRST_ADOPTION_AT, GITOPS_DEMO, RESTART_ADOPTION_AT, SYNC_AT, simulateManifest, simulateRun, simulatedCredential } from "./simulate";

const fixture = rawFixture as unknown as Fixture;
const checkout = Object.values(fixture.details).find((c) => c.bindings.some((b) => b.externalSecret.namespace === "checkout" && b.externalSecret.name === "orders-db")) as Credential;
const startedAt = "2026-12-28T10:00:00.000Z";
const sync = { action: "sync" as const, target: { kind: "SyncedSecret", namespace: "checkout", name: "orders-db" }, startedAt };

describe("simulate", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function run(promise: Promise<unknown>) {
    await vi.advanceTimersByTimeAsync(500);
    return promise;
  }

  it("never calls fetch", async () => {
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    const all = Promise.all([
      simulateRun({ action: "sync", kind: "SyncedSecret", namespace: "checkout", name: "orders-db" }, true),
      simulateRun({ action: "restart", kind: "Deployment", namespace: "checkout", name: "checkout-api" }, false),
      simulateManifest("SyncedSecret", "checkout", "orders-db"),
    ]);
    await vi.advanceTimersByTimeAsync(500);
    await all;
    expect(spy).not.toHaveBeenCalled();
  });

  it("waits about 400 ms", async () => {
    let settled = false;
    simulateRun({ action: "sync", kind: "SyncedSecret", namespace: "checkout", name: "orders-db" }, true).then(() => { settled = true; });
    await vi.advanceTimersByTimeAsync(350);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(settled).toBe(true);
  });

  it("allows a dry run and applies a confirmed sync and restart on known targets", async () => {
    const dry = await run(simulateRun({ action: "sync", kind: "SyncedSecret", namespace: "checkout", name: "orders-db" }, true));
    expect(dry).toMatchObject({ outcome: "allowed", dryRun: true, change: "Sync SyncedSecret checkout/orders-db" });
    const applied = await run(simulateRun({ action: "restart", kind: "Deployment", namespace: "billing", name: "invoice-worker" }, false));
    expect(applied).toMatchObject({ outcome: "applied", dryRun: false, change: "Restart the pods of Deployment billing/invoice-worker" });
  });

  it("answers not_found for an unknown target", async () => {
    expect(await run(simulateRun({ action: "sync", kind: "SyncedSecret", namespace: "x", name: "nope" }, true))).toMatchObject({ outcome: "not_found" });
  });

  it("shows a forbidden path for legacy/partner-webhook", async () => {
    expect(await run(simulateRun({ action: "sync", kind: "ExternalSecret", namespace: "legacy", name: "partner-webhook" }, true))).toMatchObject({ outcome: "forbidden" });
  });

  it("refuses to restart a CronJob", async () => {
    expect(await run(simulateRun({ action: "restart", kind: "CronJob", namespace: "reporting", name: "nightly-export" }, true))).toMatchObject({ outcome: "invalid" });
  });

  it("edits with a diff and applies, and refuses the GitOps managed object", async () => {
    const manifest = manifestFor("SyncedSecret", "billing", "orders-db").replace("refreshInterval: 1h", "refreshInterval: 30m");
    const dry = await run(simulateRun({ action: "apply", kind: "SyncedSecret", namespace: "billing", name: "orders-db", manifest }, true)) as { outcome: string; diff: string };
    expect(dry.outcome).toBe("allowed");
    expect(dry.diff).toContain("- ");
    expect(dry.diff).toContain("+   refreshInterval: 30m");
    const done = await run(simulateRun({ action: "apply", kind: "SyncedSecret", namespace: "billing", name: "orders-db", manifest, resourceVersion: "sim-1" }, false));
    expect(done).toMatchObject({ outcome: "applied" });
    const same = await run(simulateRun({ action: "apply", kind: "SyncedSecret", namespace: "billing", name: "orders-db", manifest: manifestFor("SyncedSecret", "billing", "orders-db") }, true));
    expect(same).toMatchObject({ outcome: "unchanged" });
    const managed = await run(simulateRun({ action: "apply", kind: GITOPS_DEMO.kind, namespace: GITOPS_DEMO.namespace, name: GITOPS_DEMO.name, manifest: manifest.replace("billing", "payments") }, true));
    expect(managed).toMatchObject({ managed: "Argo CD" });
  });

  it("loads a manifest, marks the GitOps one and misses an unknown one", async () => {
    expect(await run(simulateManifest("SyncedSecret", "billing", "orders-db"))).toMatchObject({ outcome: "allowed", resourceVersion: "sim-1" });
    expect(await run(simulateManifest("SyncedSecret", "payments", "stripe-api-key"))).toMatchObject({ outcome: "allowed", managed: "Argo CD" });
    expect(await run(simulateManifest("SyncedSecret", "x", "nope"))).toEqual({ outcome: "not_found" });
  });

  it("moves a sync forward in steps and does not change the input", () => {
    const before = JSON.stringify(checkout);
    const binding = (c: Credential) => c.bindings.find((b) => b.externalSecret.namespace === "checkout")!;
    const early = simulatedCredential(checkout, sync, 0);
    expect(binding(early).lastSyncTime).toBe(binding(checkout).lastSyncTime);
    const synced = simulatedCredential(checkout, sync, SYNC_AT);
    expect(binding(synced).lastSyncTime).toBe(new Date(Date.parse(startedAt) + SYNC_AT).toISOString());
    expect(binding(synced).consumers[0].rolloutComplete).toBe(false);
    const adopted = simulatedCredential(checkout, sync, FIRST_ADOPTION_AT + ADOPTION_STEP);
    const consumer = binding(adopted).consumers[0];
    expect(consumer.rolloutComplete).toBe(true);
    expect(consumer.oldestReadyPodStart).toBe(new Date(Date.parse(startedAt) + FIRST_ADOPTION_AT).toISOString());
    expect(consumer.pods!.every((pod) => pod.startedAt === consumer.oldestReadyPodStart && pod.ready)).toBe(true);
    expect(JSON.stringify(checkout)).toBe(before);
  });

  it("keeps a Manual rollout waiting for a restart, then adopts on restart", () => {
    const billing = Object.values(fixture.details).find((c) => c.bindings.some((b) => b.externalSecret.namespace === "billing")) as Credential;
    const op = { action: "sync" as const, target: { kind: "SyncedSecret", namespace: "billing", name: "orders-db" }, startedAt };
    const later = simulatedCredential(billing, op, 60_000);
    const consumer = later.bindings.find((b) => b.externalSecret.namespace === "billing")!.consumers[0];
    expect(consumer.oldestReadyPodStart).toBe(billing.bindings.find((b) => b.externalSecret.namespace === "billing")!.consumers[0].oldestReadyPodStart);
    const restart = { action: "restart" as const, target: { kind: "Deployment", namespace: "billing", name: "invoice-worker" }, startedAt };
    const after = simulatedCredential(billing, restart, RESTART_ADOPTION_AT);
    expect(after.bindings.find((b) => b.externalSecret.namespace === "billing")!.consumers[0].oldestReadyPodStart).toBe(new Date(Date.parse(startedAt) + RESTART_ADOPTION_AT).toISOString());
  });
});
