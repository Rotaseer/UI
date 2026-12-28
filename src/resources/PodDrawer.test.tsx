import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PodDrawer } from "./PodDrawer";
import rawFixture from "../demo/fixture.json";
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

const oldRow = () => credentialPods(credentialOf([binding([consumer("api", [pod({ name: "api-old", startedAt: "2026-11-02T06:00:00Z", restarts: 2 })], { reloadHint: "reloader" })])]), null)[0];
const newRow = () => credentialPods(credentialOf([binding([consumer("api", [pod({ name: "api-new" })])])]), null)[0];

describe("pod drawer", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => { act(() => root.unmount()); container.remove(); });
  function show(row: ReturnType<typeof oldRow>, onClose = () => {}, onOpenWorkload?: () => void) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<PodDrawer row={row} now={now} onClose={onClose} onOpenWorkload={onOpenWorkload} />));
  }
  const tab = (name: string) => [...container.querySelectorAll<HTMLButtonElement>("[role=tab]")].find((item) => item.textContent === name)!;
  const pane = (id: string) => container.querySelector<HTMLElement>(`#tab-${id}`)!;

  it("opens on the summary with the four tabs", () => {
    show(oldRow());
    expect([...container.querySelectorAll("[role=tab]")].map((item) => item.textContent)).toEqual(["Summary", "Timeline", "Commands", "Workload"]);
    expect(pane("pod-summary").hidden).toBe(false);
    expect(container.querySelector("h2")!.textContent).toBe("api-old");
    expect(pane("pod-summary").textContent).toContain("Older, started 3h before the sync");
    expect(pane("pod-summary").textContent).toContain("Restarts2");
  });

  it("shows a derived timeline and says events are not read", () => {
    show(oldRow());
    act(() => tab("Timeline").click());
    const items = [...pane("pod-timeline").querySelectorAll(".timeline-title")].map((item) => item.textContent);
    expect(items).toEqual(["Pod started", "Secret got its current version", "Still runs an older value", "Restarted 2 times"]);
    expect(pane("pod-timeline").textContent).toContain("Kubernetes events are not read by this server");
  });

  it("offers describe only, never logs", () => {
    show(oldRow());
    act(() => tab("Commands").click());
    expect(pane("pod-commands").textContent).toContain("kubectl describe pod api-old -n team");
    expect(container.textContent!.toLowerCase()).not.toContain("kubectl logs");
    expect(pane("pod-commands").textContent).toContain("Logs are not offered");
  });

  it("shows the workload with its mode, reload hint and a restart", () => {
    const open = vi.fn();
    show(oldRow(), () => {}, open);
    act(() => tab("Workload").click());
    const text = pane("pod-workload").textContent!;
    for (const part of ["Deployment/api", "Environment variable", "Reloader restarts it", "Complete", "Restart api", "kubectl rollout restart deployment/api -n team"]) expect(text).toContain(part);
    act(() => container.querySelector<HTMLButtonElement>(".drawer-fields .link-button")!.click());
    expect(open).toHaveBeenCalled();
  });

  it("says a new pod runs the new value", () => {
    show(newRow());
    expect(container.querySelector(".drawer-state")!.textContent).toContain("Runs the new value");
  });

  it("closes on the close button", () => {
    const close = vi.fn();
    show(newRow(), close);
    act(() => container.querySelector<HTMLButtonElement>(".drawer-close")!.click());
    expect(close).toHaveBeenCalled();
  });
});
