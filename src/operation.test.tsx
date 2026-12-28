import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActionButton, SessionContext, TrackContext, type Me } from "./actions";
import { concerns, doneHref, OperationPanel, OperationsContext, operationPhases, ResultTable, type Operation } from "./operation";
import type { Binding, Credential } from "./types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const T0 = "2026-12-28T10:00:00.000Z";
const later = (seconds: number) => new Date(Date.parse(T0) + seconds * 1000).toISOString();

function credential(binding: Partial<Binding>, consumer: Partial<Binding["consumers"][number]> = {}): Credential {
  return {
    id: "aaaaaaaaaaaaaaaa",
    displayName: "prod/orders-db",
    bindings: [{
      externalSecret: { kind: "SyncedSecret", namespace: "checkout", name: "orders-db" },
      targetSecret: "orders-db",
      refreshPolicy: "Periodic",
      refreshInterval: "1h",
      syncState: "healthy",
      rollout: "Auto",
      lastSyncTime: later(-600),
      syncedAt: later(-600),
      syncedVersion: "v1",
      consumers: [{ workload: { kind: "Deployment", namespace: "checkout", name: "orders-api" }, mode: "env", reloadHint: "none", rolloutComplete: true, oldestReadyPodStart: later(-500), ...consumer }],
      ...binding,
    }],
  } as unknown as Credential;
}

const sync: Operation = { id: "1", action: "sync", target: { kind: "SyncedSecret", namespace: "checkout", name: "orders-db" }, user: "ana@example.com", startedAt: T0 };
const restart: Operation = { id: "2", action: "restart", target: { kind: "Deployment", namespace: "checkout", name: "orders-api" }, user: "ana@example.com", startedAt: T0 };
const at = (seconds: number) => new Date(Date.parse(T0) + seconds * 1000);

describe("operation phases", () => {
  it("runs while the controller has not synced", () => {
    const result = operationPhases(sync, credential({}), at(5));
    expect(result.state).toBe("running");
    expect(result.phases.map((phase) => phase.state)).toEqual(["done", "running", "waiting"]);
  });

  it("follows a changed value through the rollout to success", () => {
    const syncedNewValue = { lastSyncTime: later(3), syncedAt: later(3), syncedVersion: "v2" };
    const rolling = operationPhases(sync, credential(syncedNewValue, { rolloutComplete: false }), at(6));
    expect(rolling.state).toBe("running");
    expect(rolling.phases[1]).toMatchObject({ state: "done", detail: "Secret orders-db holds version v2." });
    expect(rolling.phases[2]).toMatchObject({ state: "running", detail: "New pods are starting." });

    const done = operationPhases(sync, credential(syncedNewValue, { rolloutComplete: true, oldestReadyPodStart: later(9) }), at(12));
    expect(done.state).toBe("succeeded");
  });

  it("skips the rollout when the value did not change", () => {
    const result = operationPhases(sync, credential({ lastSyncTime: later(2) }), at(4));
    expect(result.state).toBe("succeeded");
    expect(result.phases[2].state).toBe("skipped");
  });

  it("fails when the sync fails", () => {
    const result = operationPhases(sync, credential({ syncState: "failed", syncReason: "Unauthorized" }), at(4));
    expect(result.state).toBe("failed");
    expect(result.phases[1].detail).toBe("Sync failed: Unauthorized.");
  });

  it("asks for a restart when rollout is Manual", () => {
    const result = operationPhases(sync, credential({ rollout: "Manual", lastSyncTime: later(2), syncedAt: later(2) }), at(4));
    expect(result.state).toBe("needs-you");
    expect(result.phases[2].restart?.name).toBe("orders-api");
  });

  it("says still running after five minutes", () => {
    expect(operationPhases(sync, credential({}), at(301)).state).toBe("slow");
  });

  it("follows a restart until every ready pod is new", () => {
    expect(operationPhases(restart, credential({}), at(3)).state).toBe("running");
    expect(operationPhases(restart, credential({}, { oldestReadyPodStart: later(8) }), at(9)).state).toBe("succeeded");
  });

  it("belongs only to the credential it touches", () => {
    expect(concerns(sync, credential({}))).toBe(true);
    expect(concerns({ ...sync, target: { kind: "SyncedSecret", namespace: "billing", name: "orders-db" } }, credential({}))).toBe(false);
    expect(concerns(restart, credential({}))).toBe(true);
  });
});

describe("operation panel", () => {
  afterEach(() => vi.restoreAllMocks());

  it("hands a confirmed sync to the panel and polls until it settles", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    vi.setSystemTime(new Date(T0));
    let synced = false;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/v1/actions") return new Response(JSON.stringify({ outcome: synced ? "applied" : "allowed", dryRun: !synced, change: "Sync checkout/orders-db" }), { status: 200 });
      const body = synced ? credential({ lastSyncTime: later(2) }) : credential({});
      return new Response(JSON.stringify({ credential: body }), { status: 200 });
    });
    const me: Me = { actions: true, signedIn: true, user: "ana@example.com", csrf: "x" };
    const operations: Operation[] = [];
    let rerender = () => {};
    const start = (request: { action: string; kind: string; namespace: string; name: string }, user: string) => {
      operations.push({ id: "op", action: request.action as Operation["action"], target: { kind: request.kind, namespace: request.namespace, name: request.name }, user, startedAt: new Date().toISOString() });
      rerender();
    };
    const host = document.createElement("div");
    const root = createRoot(host);
    const view = () => (
      <SessionContext.Provider value={me}>
        <OperationsContext.Provider value={{ operations: [...operations], start, dismiss: () => {} }}>
          <TrackContext.Provider value={start}>
            <ActionButton label="Sync" request={{ action: "sync", kind: "SyncedSecret", namespace: "checkout", name: "orders-db" }} />
            <OperationPanel credential={credential({})} />
          </TrackContext.Provider>
        </OperationsContext.Provider>
      </SessionContext.Provider>
    );
    rerender = () => root.render(view());
    await act(async () => rerender());

    await act(async () => host.querySelector<HTMLButtonElement>(".action button")!.click());
    synced = true;
    await act(async () => [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "Confirm")!.click());
    expect(host.textContent).not.toContain("Applied.");
    expect(host.querySelector(".op-state")!.textContent).toBe("Running");

    vi.setSystemTime(new Date(Date.parse(T0) + 4000));
    await act(async () => vi.advanceTimersByTime(2000));
    await act(async () => {});
    expect(host.querySelector(".op-state")!.textContent).toBe("Succeeded");
    expect(host.textContent).toContain("Controller synced checkout/orders-db");
    expect(host.textContent).toContain("Took 2s.");
    act(() => root.unmount());
    vi.useRealTimers();
  });
});

describe("finished operation", () => {
  it("links Done to the SyncedSecret for a sync and to the credential for a restart", () => {
    expect(doneHref(sync, credential({}))).toBe("#/secrets/checkout/orders-db");
    expect(doneHref(restart, credential({}))).toBe("#/credentials/aaaaaaaaaaaaaaaa");
  });

  it("shows one row per step with its result", () => {
    const { phases } = operationPhases(sync, credential({ lastSyncTime: later(2), syncedAt: later(2) }, { oldestReadyPodStart: later(5) }), at(10));
    const host = document.createElement("div");
    const root = createRoot(host);
    act(() => root.render(<ResultTable phases={phases} now={at(10)} />));
    const rows = [...host.querySelectorAll("tbody tr")].map((row) => row.querySelector(".op-row-state")!.textContent);
    expect(rows).toEqual(["Done", "Done", "Done"]);
    expect(host.querySelector("th")!.textContent).toBe("Step");
    act(() => root.unmount());
  });

  it("shows the result table and a Done link when the operation succeeded", async () => {
    const host = document.createElement("div");
    const root = createRoot(host);
    const dismiss = vi.fn();
    const settled = credential({ lastSyncTime: later(2), syncedAt: later(2) }, { oldestReadyPodStart: later(5) });
    await act(async () => root.render(
      <SessionContext.Provider value={{ actions: true, signedIn: true, user: "ana@example.com", csrf: "x" }}>
        <OperationsContext.Provider value={{ operations: [sync], start: () => {}, dismiss }}>
          <OperationPanel credential={settled} />
        </OperationsContext.Provider>
      </SessionContext.Provider>,
    ));
    expect(host.querySelector(".op-state")!.textContent).toBe("Succeeded");
    expect(host.querySelector(".op-table")).not.toBeNull();
    const done = host.querySelector<HTMLAnchorElement>("a.button.primary")!;
    expect(done.getAttribute("href")).toBe("#/secrets/checkout/orders-db");
    await act(async () => done.click());
    expect(dismiss).toHaveBeenCalledWith("1");
    act(() => root.unmount());
  });
});
