import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SessionContext, type Me } from "../../actions";
import { loadFixture } from "../../demo";
import { BulkBar } from "./BulkBar";
import { restartTargets, syncCommands, syncTargets } from "./targets";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const fixture = loadFixture(Date.parse("2026-01-01T00:00:00Z"));
const orders = fixture.credentials.find((item) => item.displayName === "prod/orders-db")!;
const fraud = fixture.credentials.find((item) => item.displayName === "fraud/model-keys")!;

describe("BulkBar", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });
  function show(node: ReactNode, me: Me) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<SessionContext.Provider value={me}>{node}</SessionContext.Provider>));
  }

  it("renders nothing without a selection", () => {
    show(<BulkBar selected={[]} openPanel={() => {}} onClear={() => {}} />, { actions: false, signedIn: false });
    expect(container.innerHTML).toBe("");
  });

  it("opens the panel with the SyncedSecrets of every selected credential", () => {
    const openPanel = vi.fn();
    show(<BulkBar selected={[orders, fraud]} details={fixture.details} openPanel={openPanel} onClear={() => {}} />, { actions: true, signedIn: true, user: "a", csrf: "c" });
    expect(container.querySelector(".bulk-count")!.textContent).toBe("2 selected");
    act(() => { [...container.querySelectorAll("button")].find((button) => button.textContent === "Sync selected")!.click(); });
    const request = openPanel.mock.calls[0][0];
    expect(request.action).toBe("sync");
    expect(request.targets.map((target: { name: string }) => target.name).sort()).toEqual(["fraud-model-keys", "orders-db", "orders-db"]);
    expect(request.title).toBe("Sync 2 credentials");
  });

  it("shows the terminal way when actions are off", () => {
    const openPanel = vi.fn();
    show(<BulkBar selected={[orders]} details={fixture.details} openPanel={openPanel} onClear={() => {}} />, { actions: false, signedIn: false });
    const button = [...container.querySelectorAll("button")].find((item) => item.textContent === "Sync selected")!;
    act(() => button.click());
    expect(openPanel).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("kubectl annotate syncedsecret orders-db -n billing");
  });

  it("says it is waiting while the details load, and clears", () => {
    const onClear = vi.fn();
    show(<BulkBar selected={[orders]} openPanel={() => {}} onClear={onClear} />, { actions: true, signedIn: true, csrf: "c" });
    expect(container.textContent).toContain("Reading their SyncedSecrets");
    act(() => { [...container.querySelectorAll("button")].find((button) => button.textContent === "Clear")!.click(); });
    expect(onClear).toHaveBeenCalled();
  });
});

describe("targets", () => {
  it("lists each SyncedSecret once, with its state", () => {
    const targets = syncTargets(fixture.details[orders.id], orders);
    expect(targets.map((target) => `${target.namespace}/${target.name}`)).toEqual(["billing/orders-db", "checkout/orders-db"]);
    expect(targets.every((target) => target.kind === "SyncedSecret")).toBe(true);
    expect(syncTargets(fixture.details[orders.id], { rotationState: "PENDING_SYNC" })[0].state).toBe("OutOfSync");
    const failing = fixture.credentials.find((item) => item.displayName === "ledger-signing-key")!;
    expect(syncTargets(fixture.details[failing.id])[0].state).toBe("Failing");
  });

  it("skips ExternalSecrets in the panel and keeps their command", () => {
    const eso = fixture.credentials.find((item) => item.origin === "eso")!;
    expect(syncTargets(fixture.details[eso.id])).toEqual([]);
  });

  it("builds one kubectl annotate line per target", () => {
    const lines = syncCommands(syncTargets(fixture.details[orders.id])).split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("rotaseer.io/force-sync=");
  });

  it("lists restartable workloads and notes older pods", () => {
    const targets = restartTargets(fixture.details[orders.id]);
    expect(targets.length).toBeGreaterThan(0);
    expect(targets.every((target) => ["Deployment", "StatefulSet", "DaemonSet"].includes(target.kind))).toBe(true);
  });
});
