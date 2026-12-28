import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { ActionButton, EditButton, SessionChip } from "../actions";
import { OperationPanel } from "../operation";
import type { Credential, Fixture } from "../types";
import { DemoActionProvider } from "./DemoActions";
import rawFixture from "./fixture.json";

const fixture = rawFixture as unknown as Fixture;
const checkout = Object.values(fixture.details).find((c) => c.bindings.some((b) => b.externalSecret.namespace === "checkout" && b.externalSecret.name === "orders-db")) as Credential;
const sync = { action: "sync" as const, kind: "SyncedSecret", namespace: "checkout", name: "orders-db" };

describe("DemoActionProvider", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  function render(node: ReactNode) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(node));
  }
  const button = (text: string) => [...container.querySelectorAll("button")].find((b) => b.textContent === text);
  const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  it("runs sync from dry run to a finished operation with no fetch", async () => {
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    render(<DemoActionProvider><SessionChip /><ActionButton label="Sync" request={sync} /><OperationPanel credential={checkout} /></DemoActionProvider>);
    expect(container.textContent).toContain("Simulated session");
    await act(async () => button("Sync")!.click());
    await wait(450);
    expect(container.textContent).toContain("Simulated. Nothing runs.");
    expect(container.textContent).toContain("Sync SyncedSecret checkout/orders-db");
    await act(async () => button("Confirm")!.click());
    await wait(450);
    expect(container.querySelector(".operation")).not.toBeNull();
    expect(container.querySelector(".op-state")!.textContent).toBe("Running");
    await wait(2000);
    expect(container.textContent).toContain("Controller synced");
    await wait(4000);
    expect(container.querySelector(".op-state")!.textContent).toBe("Succeeded");
    expect(container.querySelector(".op-table")).not.toBeNull();
    expect(container.querySelector("a.button.primary")!.textContent).toBe("Done");
    expect(container.querySelector("a.button.primary")!.getAttribute("href")).toBe("#/secrets/checkout/orders-db");
    expect(spy).not.toHaveBeenCalled();
  });

  it("shows the forbidden path and the not found path", async () => {
    render(<DemoActionProvider>
      <ActionButton label="Sync partner" request={{ action: "sync", kind: "ExternalSecret", namespace: "legacy", name: "partner-webhook" }} />
      <ActionButton label="Sync ghost" request={{ action: "sync", kind: "SyncedSecret", namespace: "x", name: "ghost" }} />
    </DemoActionProvider>);
    await act(async () => button("Sync partner")!.click());
    await wait(450);
    expect(container.textContent).toContain("does not allow this");
    expect(button("Confirm")).toBeUndefined();
    await act(async () => button("Cancel")!.click());
    await act(async () => button("Sync ghost")!.click());
    await wait(450);
    expect(container.textContent).toContain("The object is gone");
  });

  it("edits a SyncedSecret in the demo and refuses the GitOps one", async () => {
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    render(<DemoActionProvider>
      <EditButton kind="SyncedSecret" namespace="payments" name="stripe-api-key" />
    </DemoActionProvider>);
    await act(async () => button("Edit SyncedSecret")!.click());
    await wait(450);
    expect(container.querySelector("textarea")!.value).toContain("name: stripe-api-key");
    await act(async () => button("Check change")!.click());
    await wait(450);
    expect(container.textContent).toContain("Argo CD manages this object");
    expect(button("Confirm")).toBeUndefined();
    expect(spy).not.toHaveBeenCalled();
  });
});
