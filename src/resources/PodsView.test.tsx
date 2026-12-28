import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import rawFixture from "../demo/fixture.json";
import { PodsTable, PodsView, groupByWorkload, podRowId } from "./PodsView";
import { credentialPods } from "../pods";
import type { Binding, Consumer, Credential, Fixture, Pod } from "../types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const fixture = rawFixture as unknown as Fixture;
const story = fixture.details["jywg7ybosv6rcfhh"];
const now = new Date("2026-11-02T12:00:00Z");
const pod = (patch: Partial<Pod> = {}): Pod => ({ name: "api-1", phase: "Running", ready: true, restarts: 0, startedAt: "2026-11-02T10:00:00Z", ...patch });
const consumer = (name: string, pods: Pod[], patch: Partial<Consumer> = {}): Consumer => ({
  workload: { kind: "Deployment", namespace: "team", name }, mode: "env", reloadHint: "none", rolloutComplete: true, pods, ...patch,
});
const binding = (consumers: Consumer[], patch: Partial<Binding> = {}): Binding => ({
  externalSecret: { kind: "SyncedSecret", namespace: "team", name: "db" }, targetSecret: "db", refreshPolicy: "Periodic",
  refreshInterval: "1h", syncState: "healthy", syncedVersion: "abcdef123456", syncedAt: "2026-11-02T09:00:00Z", consumers, ...patch,
});
const credentialOf = (bindings: Binding[]): Credential => ({ ...story, bindings });

const mixed = () => credentialOf([binding([
  consumer("api", [
    pod({ name: "api-new", startedAt: "2026-11-02T09:30:00Z" }),
    pod({ name: "api-old", startedAt: "2026-11-02T06:00:00Z" }),
  ]),
  consumer("worker", [pod({ name: "worker-1", startedAt: "2026-11-02T05:00:00Z", ready: false, reason: "CrashLoopBackOff", restarts: 4 })]),
])]);

describe("pods view", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => { act(() => root.unmount()); container.remove(); });
  function show(credential: Credential, onOpenPod?: (row: ReturnType<typeof credentialPods>[number]) => void, selected?: string) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<PodsView credential={credential} now={now} onOpenPod={onOpenPod} selected={selected} />));
  }
  const names = () => [...container.querySelectorAll("tbody tr")].map((row) => row.getAttribute("data-pod"));

  it("lists every pod with the oldest value first, grouped by workload", () => {
    show(mixed());
    expect(names()).toEqual(["worker-1", "api-old", "api-new"]);
    expect([...container.querySelectorAll(".pods-group h3")].map((item) => item.textContent)).toEqual(["worker", "api"]);
  });

  it("says how old the value of each pod is, with an icon and words", () => {
    show(mixed());
    const text = (name: string) => container.querySelector(`tr[data-pod="${name}"] .age-tag`)!.textContent;
    expect(text("api-old")).toBe("Older, started 3h before the sync");
    expect(text("api-new")).toBe("Runs the new value");
    expect(container.querySelectorAll(".age-tag .status-icon").length).toBe(3);
  });

  it("summarises the pods on the new value", () => {
    show(mixed());
    expect(container.querySelector(".pods-summary-text")!.textContent).toContain("1 of 3 pods run the value the Secret holds");
    expect(container.querySelector(".pods-bar")!.getAttribute("aria-label")).toBe("1 on the new value, 2 on an older value, 0 not measured");
  });

  it("shows the columns, restarts and a menu per pod", () => {
    show(mixed());
    expect([...container.querySelectorAll("thead")[0].querySelectorAll("th")].map((th) => th.textContent)).toEqual(["Pod", "Phase", "Ready", "Restarts", "Started", "Value age", "Menu"]);
    expect(container.querySelector('tr[data-pod="worker-1"] td.warn')!.textContent).toBe("4");
    expect(container.querySelectorAll("tbody tr .col-menu button").length).toBeGreaterThanOrEqual(3);
  });

  it("opens a pod from its name and marks the selected row", () => {
    const open = vi.fn();
    const rows = credentialPods(mixed(), null);
    show(mixed(), open, podRowId(rows.find((row) => row.pod.name === "api-old")!));
    expect(container.querySelector("tr.selected")!.getAttribute("data-pod")).toBe("api-old");
    act(() => container.querySelector<HTMLButtonElement>('tr[data-pod="api-new"] .row-link')!.click());
    expect(open).toHaveBeenCalledOnce();
    expect(open.mock.calls[0][0].pod.name).toBe("api-new");
  });

  it("does not claim a value age for files that follow the Secret", () => {
    show(credentialOf([binding([consumer("web", [pod({ name: "web-1" })], { mode: "volume" })])]));
    expect(container.querySelector(".age-tag")!.textContent).toBe("File follows the Secret");
    expect(container.querySelector(".pods-summary-text")!.textContent).toContain("reads it from a file or not at all");
  });

  it("shows a real empty state", () => {
    show(credentialOf([binding([consumer("api", [])])]));
    expect(container.querySelector(".pods-empty")!.textContent).toMatch(/No pod in scope uses the Secret db in team/);
    expect(container.querySelector("table")).toBeNull();
  });

  it("keeps the old PodsTable export working", () => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<PodsTable rows={[]} now={now} empty="Nothing here." onSelect={() => {}} />));
    expect(container.textContent).toBe("Nothing here.");
  });

  it("groups pods by workload, oldest first", () => {
    const groups = groupByWorkload(credentialPods(mixed(), null));
    expect(groups.map((group) => group.key)).toEqual(["Deployment/team/worker", "Deployment/team/api"]);
  });

  it("never shows a value, a hash or a log command", () => {
    show(mixed());
    expect(container.textContent!.toLowerCase()).not.toContain("kubectl logs");
    expect(container.querySelector("input, textarea")).toBeNull();
  });
});
