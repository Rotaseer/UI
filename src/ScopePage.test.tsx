import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { ScopePage, apiRows, CONTROLLER_RBAC } from "./ScopePage";
import rawFixture from "./demo/fixture.json";
import type { Fixture, Settings } from "./types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { settings } = rawFixture as unknown as Fixture;

let host: HTMLDivElement;
let root: Root;

function mount(s: Settings): HTMLDivElement {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(<ScopePage settings={s} />));
  return host;
}

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const readOnly: Settings = { ...settings, permissions: { mode: "read-only", secretObjectsRequested: false, mutationsEnabled: false } };
const actions: Settings = { ...settings, permissions: { mode: "actions", secretObjectsRequested: false, mutationsEnabled: true } };

describe("scope page", () => {
  it("has the h1 and no h2 document layout", () => {
    const view = mount(readOnly);
    expect(view.querySelector("h1")!.textContent).toBe("Scope");
    expect(view.querySelectorAll("h2")).toHaveLength(0);
  });

  it("says the server changes nothing when actions are off", () => {
    const view = mount(readOnly);
    expect(view.textContent).toContain("This server changes nothing.");
    expect(view.textContent).toContain("Read-only");
    expect(view.textContent).toContain("Plans print commands for a human to run.");
  });

  it("says changes run as the signed-in person when actions are on", () => {
    const view = mount(actions);
    expect(view.textContent).toContain("Changes run as the signed-in person");
    expect(view.textContent).not.toContain("This server changes nothing.");
    expect(view.textContent).toContain("Actions");
  });

  it("labels the RBAC block as chart defaults and does not claim rollout.auto is on", () => {
    const view = mount(readOnly);
    const panel = view.querySelector("#scope-panel-rbac")!;
    expect(panel.textContent).toContain("Default chart posture");
    expect(panel.textContent).not.toContain("It is true by default");
    expect(panel.querySelectorAll("tbody tr")).toHaveLength(CONTROLLER_RBAC.length);
    expect([...panel.querySelectorAll("th")].map((th) => th.textContent)).toEqual(["Resource", "Verbs", "Scope"]);
  });

  it("shows only the selected tab and moves with arrow keys", () => {
    const view = mount(readOnly);
    const tabs = [...view.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    expect(tabs.map((t) => t.textContent)).toEqual(["Server access", "Controller RBAC", "Namespaces", "API resources", "Verification"]);
    expect(tabs.map((t) => t.tabIndex)).toEqual([0, -1, -1, -1, -1]);
    expect(view.querySelector<HTMLElement>("#scope-panel-rbac")!.hidden).toBe(true);
    act(() => { tabs[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })); });
    expect(tabs[1].getAttribute("aria-selected")).toBe("true");
    expect(tabs[1].tabIndex).toBe(0);
    expect(view.querySelector<HTMLElement>("#scope-panel-rbac")!.hidden).toBe(false);
    expect(view.querySelector<HTMLElement>("#scope-panel-server")!.hidden).toBe(true);
    act(() => { tabs[1].dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true })); });
    expect(tabs[4].getAttribute("aria-selected")).toBe("true");
    act(() => { tabs[4].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })); });
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
  });

  it("lists every namespace and every API resource", () => {
    const view = mount(readOnly);
    expect(view.querySelectorAll("#scope-panel-namespaces .scope-chip")).toHaveLength(settings.namespaces.length);
    expect(view.querySelectorAll("#scope-panel-api tbody tr")).toHaveLength(settings.supportedResourceTypes.length);
  });

  it("marks an API group that is missing", () => {
    const rows = apiRows({ ...readOnly, rotaseer: undefined, eso: { state: "missing" } });
    const secretSource = rows.find((r) => r.type === "SecretSource")!;
    expect(secretSource.ok).toBe(false);
    expect(rows.find((r) => r.type === "ExternalSecret")!.ok).toBe(false);
    expect(rows.find((r) => r.type === "Pod")!.ok).toBe(true);
  });

  it("shows verification and watch state", () => {
    const view = mount(readOnly);
    const text = view.querySelector("#scope-panel-verification")!.textContent!;
    expect(text).toContain("Rotaseer events");
    expect(text).toContain("watching");
  });
});
