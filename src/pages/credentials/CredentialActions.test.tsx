import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SessionContext, type Me } from "../../actions";
import { loadFixture } from "../../demo";
import { CredentialMenu, CredentialSync, syncPlan } from "./CredentialActions";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const fixture = loadFixture(Date.parse("2026-01-01T00:00:00Z"));
const orders = fixture.credentials.find((item) => item.displayName === "prod/orders-db")!;
const detail = fixture.details[orders.id];

describe("CredentialSync and CredentialMenu", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => { if (root) act(() => root.unmount()); container?.remove(); });
  function show(node: ReactNode, me: Me) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<SessionContext.Provider value={me}>{node}</SessionContext.Provider>));
  }
  const live: Me = { actions: true, signedIn: true, user: "dev", csrf: "c" };

  it("plans the SyncedSecrets of a credential and says loading without detail", () => {
    expect(syncPlan(orders, undefined).loading).toBe(true);
    expect(syncPlan(orders, detail).targets.length).toBeGreaterThan(0);
  });

  it("shows a disabled Sync while the detail is loading", () => {
    show(<CredentialSync summary={orders} detail={undefined} openPanel={() => {}} />, live);
    const button = container.querySelector("button")!;
    expect(button.getAttribute("aria-disabled")).toBe("true");
  });

  it("opens the panel with the targets when actions are live", () => {
    const open = vi.fn();
    show(<CredentialSync summary={orders} detail={detail} openPanel={open} />, live);
    act(() => container.querySelector<HTMLButtonElement>("button")!.click());
    expect(open).toHaveBeenCalledTimes(1);
    expect(open.mock.calls[0][0].action).toBe("sync");
    expect(open.mock.calls[0][0].targets.length).toBeGreaterThan(0);
  });

  it("keeps the button and opens the terminal guide when actions are off or signed out", () => {
    for (const me of [{ actions: false, signedIn: false }, { actions: true, signedIn: false }] as Me[]) {
      const open = vi.fn();
      show(<CredentialSync summary={orders} detail={detail} openPanel={open} />, me);
      const button = container.querySelector<HTMLButtonElement>("button")!;
      expect(button.getAttribute("aria-disabled")).toBe("true");
      act(() => button.click());
      expect(document.body.textContent).toContain("kubectl");
      expect(open).not.toHaveBeenCalled();
      act(() => root.unmount());
      container.remove();
    }
    show(<span />, live);
  });

  it("runs the simulated flow like a live one", () => {
    const open = vi.fn();
    show(<CredentialSync summary={orders} detail={detail} openPanel={open} />, { actions: true, signedIn: true, simulated: true, user: "demo" });
    act(() => container.querySelector<HTMLButtonElement>("button")!.click());
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("gives the menu a trigger that is always present", () => {
    show(<CredentialMenu summary={orders} detail={detail} openPanel={() => {}} />, { actions: false, signedIn: false });
    expect(container.querySelector("[aria-haspopup=menu]")).not.toBeNull();
  });
});
