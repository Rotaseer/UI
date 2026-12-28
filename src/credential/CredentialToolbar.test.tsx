import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SessionContext, type Me } from "../actions";
import rawFixture from "../demo/fixture.json";
import type { Credential, Fixture, Rotation } from "../types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const fixture = rawFixture as unknown as Fixture;
const credential = fixture.details["jywg7ybosv6rcfhh"];
const rotationOf = (id: string) => fixture.story.find((item) => item.id === id)!.rotation as Rotation;
const LIVE: Me = { actions: true, signedIn: true, user: "ana@example.com", csrf: "t" };
const OFF: Me = { actions: false, signedIn: false };
const OUT: Me = { actions: true, signedIn: false };
const SIM: Me = { actions: true, signedIn: true, user: "demo@rotaseer.example", csrf: "demo", simulated: true };
import { CredentialToolbar, restartTargets, syncTargets } from "./CredentialToolbar";

describe("credential toolbar", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });
  function render(me: Me, rotation: Rotation | null = null, item: Credential = credential, extra: { onRefresh?: () => void; onRotate?: () => void } = {}) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(
      <SessionContext.Provider value={me}>
        <CredentialToolbar credential={item} rotation={rotation} onRotate={extra.onRotate ?? (() => {})} onVerification={() => {}} onRefresh={extra.onRefresh} receipt="{}" onDownloadReceipt={() => {}} />
      </SessionContext.Provider>,
    ));
  }
  const labels = () => [...container.querySelectorAll(".cred-toolbar > button, .cred-toolbar > .guided > button, .cred-toolbar > .tool-pair > .guided > button")].map((node) => node.textContent);
  const button = (text: string) => [...container.querySelectorAll<HTMLButtonElement>("button")].find((node) => node.textContent === text)!;

  it("shows every slot in order in all four modes", () => {
    for (const me of [LIVE, OUT, OFF, SIM]) {
      render(me, null, credential, { onRefresh: () => {} });
      expect(labels().slice(0, 8)).toEqual(["Write new version", "Sync", "Restart consumers", "Edit", "Rotate", "Refresh", "Verification", "Retire"]);
      expect(container.querySelector("[aria-label='More credential actions']")).not.toBeNull();
      act(() => root.unmount());
      container.remove();
    }
    render(LIVE);
  });

  it("disables with a reason in off and signed-out mode, and keeps the button", () => {
    render(OFF);
    expect(button("Sync").getAttribute("aria-disabled")).toBe("true");
    expect(button("Sync").title).toBe("Actions are off on this server. Run this in your terminal.");
    expect(container.querySelector(".actions-chip")?.textContent).toBe("Actions off");
    act(() => root.unmount());
    container.remove();
    render(OUT);
    expect(button("Restart consumers").title).toBe("Sign in to run this");
    expect(container.querySelector("a.actions-chip")?.getAttribute("href")).toBe("/auth/login");
  });

  it("opens the terminal command when actions are off", () => {
    render(OFF);
    act(() => button("Sync").click());
    expect(document.body.textContent).toContain("kubectl annotate syncedsecret orders-db -n billing");
    expect(document.body.textContent).toContain("Turn actions on");
    act(() => button("Restart consumers").click());
    expect(document.body.textContent).toContain("kubectl rollout restart deployment/invoice-worker -n billing");
  });

  it("is enabled in live mode and in the demo, with the right chip", () => {
    render(LIVE);
    expect(button("Sync").getAttribute("aria-disabled")).toBeNull();
    expect(container.querySelector(".actions-chip")?.textContent).toBe("Runs as ana@example.com");
    act(() => root.unmount());
    container.remove();
    render(SIM);
    expect(button("Edit").getAttribute("aria-disabled")).toBeNull();
    // The app bar and the caption say it, so the toolbar adds no second chip.
    expect(container.querySelector(".actions-chip")).toBeNull();
  });

  it("locks Retire with its blockers until the proof allows it", () => {
    render(LIVE, rotationOf("restart"));
    act(() => button("Retire").click());
    expect(document.body.textContent).toContain("Soak time not reached. 23h 58m left.");
    expect(document.body.textContent).not.toContain("--remove-from-version-id");
    act(() => root.unmount());
    container.remove();
    render(LIVE, rotationOf("retire"));
    act(() => button("Retire").click());
    expect(document.body.textContent).toContain("--remove-from-version-id 2c81e5f0");
  });

  it("writes the new version through the CLI, never a value field", () => {
    render(LIVE);
    act(() => button("Write new version").click());
    expect(document.body.textContent).toContain("rotaseer put --source ClusterSecretSource/aws-prod -f new-value.json prod/orders-db");
    expect(document.querySelectorAll("input, textarea")).toHaveLength(0);
  });

  it("calls Rotate and Refresh, and explains a missing refresh", () => {
    const rotate = vi.fn();
    const refresh = vi.fn();
    render(LIVE, null, credential, { onRotate: rotate, onRefresh: refresh });
    act(() => button("Rotate").click());
    act(() => button("Refresh").click());
    expect(rotate).toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
    act(() => root.unmount());
    container.remove();
    render(LIVE);
    expect(button("Refresh").getAttribute("aria-disabled")).toBe("true");
  });

  it("explains an empty credential instead of hiding Sync", () => {
    render(LIVE, null, { ...credential, bindings: [] });
    expect(button("Sync").getAttribute("aria-disabled")).toBe("true");
    expect(button("Sync").title).toBe("No SyncedSecret to sync.");
    expect(button("Restart consumers").title).toBe("No workload reads this value.");
  });

  it("builds targets that mark what is out of date", () => {
    const put = rotationOf("put");
    expect(syncTargets(credential, put).map((target) => target.state)).toEqual(["Out of date", "Out of date"]);
    expect(syncTargets(credential, null).map((target) => target.state)).toEqual(["Up to date", "Up to date"]);
    const restart = restartTargets(credential, rotationOf("sync"));
    expect(restart.map((target) => `${target.name}:${target.state}`)).toEqual(["invoice-worker:Out of date", "checkout-api:Up to date"]);
  });

  it("passes the managed-by owner to the targets", () => {
    const item = { ...credential, bindings: credential.bindings.map((binding) => ({ ...binding, managedBy: "Argo CD" })) } as Credential;
    expect(syncTargets(item, null)[0].managedBy).toBe("Argo CD");
  });
});
