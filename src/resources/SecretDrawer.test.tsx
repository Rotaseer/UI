import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import rawFixture from "../demo/fixture.json";
import type { Fixture } from "../types";
import { NO_VALUE_NOTE, SecretDrawer, secretInfoOf, type SecretInfo } from "./SecretDrawer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const fixture = rawFixture as unknown as Fixture;
const credential = fixture.details["jywg7ybosv6rcfhh"];
const now = new Date("2026-11-02T10:05:00Z");

const secret: SecretInfo = {
  name: "orders-db", namespace: "team", owner: { kind: "SyncedSecret", namespace: "team", name: "orders-db" }, managedBy: "Argo CD", keyCount: 3,
  heldVersion: "abcdef1234567890", syncedAt: "2026-11-02T09:00:00Z", previousVersion: "0011223344556677", rollout: "Auto",
  consumers: [{ kind: "Deployment", namespace: "team", name: "api" }],
};

describe("secret drawer", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => { act(() => root.unmount()); container.remove(); });
  function show(info: SecretInfo, onClose = () => {}) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<SecretDrawer secret={info} now={now} onClose={onClose} />));
  }
  const text = () => container.textContent ?? "";

  it("shows metadata and the note that values are not shown", () => {
    show(secret);
    expect(container.querySelector("h2")!.textContent).toBe("orders-db");
    for (const part of ["Argo CD", "3 keys", "Auto", "Deployment/api", "SyncedSecret/orders-db"]) expect(text()).toContain(part);
    expect(text()).toContain(NO_VALUE_NOTE);
    expect(container.querySelector('code[title="abcdef1234567890"]')).not.toBeNull();
  });

  it("offers Sync now and the describe command, never logs or a value field", () => {
    show(secret);
    expect(text()).toContain("Sync now");
    expect(text()).toContain("kubectl describe secret orders-db -n team");
    expect(text()).toContain("rotaseer.io/force-sync");
    expect(text().toLowerCase()).not.toContain("kubectl logs");
    expect(container.querySelector("textarea, input")).toBeNull();
  });

  it("names whole objects instead of 0 keys for dataFrom", () => {
    show({ ...secret, keyCount: 0, dataFromCount: 1 });
    expect(text()).toContain("1 whole object");
    expect(text()).not.toContain("0 keys");
  });

  it("says what it does not know instead of guessing", () => {
    show({ name: "x", namespace: "team" });
    expect(text()).toContain("No owner known");
    expect(text()).toContain("Not reported");
    expect(text()).toContain("No workload in scope");
    expect(text()).not.toContain("Sync now");
  });

  it("closes from the button", () => {
    const close = vi.fn();
    show(secret, close);
    act(() => container.querySelector<HTMLButtonElement>(".drawer-close")!.click());
    expect(close).toHaveBeenCalled();
  });

  it("builds the info from a binding without any value", () => {
    const binding = credential.bindings[0];
    const info = secretInfoOf(binding, null, "Helm");
    expect(info).toMatchObject({ name: binding.targetSecret, namespace: binding.externalSecret.namespace, managedBy: "Helm", heldVersion: binding.syncedVersion });
    expect(info.consumers!.length).toBeGreaterThan(0);
    expect(JSON.stringify(info)).not.toMatch(/password|token/i);
  });
});
