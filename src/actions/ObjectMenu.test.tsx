import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SessionContext, type Me } from "../actions";
import { ObjectMenu } from "./ObjectMenu";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("ObjectMenu", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });
  function render(node: ReactNode, me: Me = { actions: false, signedIn: false }) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<SessionContext.Provider value={me}>{node}</SessionContext.Provider>));
  }
  const open = () => act(async () => (container.querySelector("button[aria-haspopup=menu]") as HTMLElement).click());
  const labels = () => [...container.querySelectorAll("[role=menuitem]")].map((item) => item.textContent);
  const item = (text: string) => [...container.querySelectorAll<HTMLElement>("[role=menuitem]")].find((node) => node.textContent!.startsWith(text))!;

  it("builds the SyncedSecret items", async () => {
    render(<ObjectMenu kind="SyncedSecret" namespace="billing" name="orders-db" />);
    await open();
    expect(labels()).toEqual(["Sync now", "Edit", "Copy kubectl command", "Open details"]);
    expect(item("Open details").getAttribute("href")).toBe("#/secrets/billing/orders-db");
  });

  it("opens the action panel with the terminal command when actions are off", async () => {
    render(<ObjectMenu kind="SyncedSecret" namespace="billing" name="orders-db" />);
    await open();
    await act(async () => item("Sync now").click());
    expect(container.querySelector("aside.drawer h2")!.textContent).toBe("orders-db");
    expect(container.textContent).toContain("Actions are off on this server");
    expect(container.querySelector(".cli-body")!.textContent).toContain("kubectl annotate syncedsecret orders-db -n billing rotaseer.io/force-sync=$(date +%s) --overwrite");
  });

  it("builds the workload items and disables Restart for a CronJob", async () => {
    render(<ObjectMenu kind="Deployment" namespace="billing" name="invoice-worker" />);
    await open();
    expect(labels()).toEqual(["Restart", "Copy rollout command"]);
    act(() => root.unmount());
    container.remove();
    render(<ObjectMenu kind="CronJob" namespace="reporting" name="nightly-export" />);
    await open();
    expect(item("Restart").getAttribute("aria-disabled")).toBe("true");
    expect(item("Restart").textContent).toContain("picks up the value the next time it starts");
  });

  it("builds the SecretSource and pod items", async () => {
    render(<ObjectMenu kind="SecretSource" namespace="ledger" name="ledger-keyvault" />);
    await open();
    expect(labels()).toEqual(["Edit", "Describe command", "Open details"]);
    act(() => root.unmount());
    container.remove();
    const onOpenPanel = vi.fn();
    render(<ObjectMenu kind="Pod" namespace="billing" name="invoice-worker-1" onOpenPanel={onOpenPanel} />);
    await open();
    expect(labels()).toEqual(["Copy describe command", "Open pod"]);
    await act(async () => item("Open pod").click());
    expect(onOpenPanel).toHaveBeenCalled();
  });

  it("never offers logs or a delete", async () => {
    for (const kind of ["SyncedSecret", "Deployment", "Pod", "Secret", "SecretSource"]) {
      render(<ObjectMenu kind={kind} namespace="n" name="x" />);
      await open();
      expect(labels().join(" ").toLowerCase()).not.toMatch(/logs|delete|exec/);
      act(() => root.unmount());
      container.remove();
    }
    render(<div />);
  });

  it("opens the edit drawer from the menu", async () => {
    render(<ObjectMenu kind="SyncedSecret" namespace="billing" name="orders-db" />);
    await open();
    await act(async () => item("Edit").click());
    expect(container.querySelector("aside.drawer h2")!.textContent).toBe("orders-db");
    expect(container.textContent).toContain("kubectl apply --server-side");
  });
});
