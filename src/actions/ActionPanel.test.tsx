import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActionRunnerContext, SessionContext, TrackContext, type ActionRequest, type ActionResult, type Me } from "../actions";
import { ActionPanel, isOutOfDate, type ActionTarget } from "./ActionPanel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const live: Me = { actions: true, signedIn: true, user: "ana@example.com", csrf: "c1" };
const targets: ActionTarget[] = [
  { kind: "SyncedSecret", namespace: "billing", name: "orders-db", state: "Out of date" },
  { kind: "SyncedSecret", namespace: "checkout", name: "orders-db", state: "Synced" },
  { kind: "SyncedSecret", namespace: "payments", name: "stripe", state: "Out of date", managedBy: "Argo CD" },
  { kind: "SyncedSecret", namespace: "legacy", name: "partner", state: "Failed" },
];

describe("ActionPanel", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => vi.useRealTimers());
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  function setup(opts: { me?: Me; forbid?: string[]; track?: (request: ActionRequest, user: string) => void; onClose?: () => void; list?: ActionTarget[] } = {}) {
    const calls: Array<{ request: ActionRequest; dryRun: boolean }> = [];
    const run = vi.fn(async (request: ActionRequest, dryRun: boolean): Promise<ActionResult> => {
      calls.push({ request, dryRun });
      const outcome = opts.forbid?.includes(request.name) ? "forbidden" : dryRun ? "allowed" : "applied";
      return { outcome, dryRun, change: `Sync ${request.name}` };
    });
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    const node: ReactNode = (
      <SessionContext.Provider value={opts.me ?? live}>
        <ActionRunnerContext.Provider value={{ run, manifest: async () => ({ outcome: "not_found" }) }}>
          <TrackContext.Provider value={opts.track ?? null}>
            <ActionPanel title="Sync selected" action="sync" targets={opts.list ?? targets} onClose={opts.onClose ?? (() => undefined)} />
          </TrackContext.Provider>
        </ActionRunnerContext.Provider>
      </SessionContext.Provider>
    );
    act(() => root.render(node));
    return { calls, run, fetchSpy };
  }
  const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  const button = (text: string) => [...container.querySelectorAll("button")].find((b) => b.textContent === text);
  const rowNames = () => [...container.querySelectorAll(".ap-name")].map((node) => node.textContent);

  it("keeps Confirm and Cancel out of the scrolling body with many targets", async () => {
    const many: ActionTarget[] = Array.from({ length: 12 }, (_, index) => ({ kind: "SyncedSecret", namespace: "billing", name: `bulk-${index + 1}`, state: "Out of date" }));
    setup({ list: many });
    await flush();
    expect(container.querySelectorAll(".ap-table tbody tr")).toHaveLength(12);
    const foot = container.querySelector(".drawer-foot")!;
    expect(container.querySelector(".drawer-scroll")!.contains(foot)).toBe(false);
    expect([...foot.querySelectorAll("button")].map((item) => item.textContent)).toEqual(["Confirm sync for 12", "Cancel"]);
  });

  it("runs a dry run for each target that is not GitOps managed", async () => {
    const { calls } = setup();
    await flush();
    expect(calls.filter((call) => call.dryRun).map((call) => call.request.namespace).sort()).toEqual(["billing", "checkout", "legacy"]);
    expect(calls.every((call) => call.dryRun)).toBe(true);
    expect(container.textContent).toContain("3 of 4 selected");
  });

  it("says who the change runs as, like every other confirm", async () => {
    setup();
    await flush();
    expect(container.textContent).toContain("Runs as ana@example.com.");
  });

  it("blocks a GitOps managed row", async () => {
    setup();
    await flush();
    const row = [...container.querySelectorAll("tr")].find((tr) => tr.textContent!.includes("stripe"))!;
    expect(row.querySelector("input")!.disabled).toBe(true);
    expect(row.textContent).toContain("Managed by Argo CD. Change it in Git.");
  });

  it("filters to only the out of date rows", async () => {
    setup();
    await flush();
    expect(rowNames()).toHaveLength(4);
    await act(async () => (container.querySelector(".ap-check input") as HTMLInputElement).click());
    expect(rowNames()).toEqual(["orders-db", "stripe", "partner"]);
    expect(isOutOfDate(targets[1])).toBe(false);
    expect(isOutOfDate({ kind: "x", namespace: "", name: "y" })).toBe(true);
  });

  it("selects and clears all", async () => {
    setup();
    await flush();
    await act(async () => (container.querySelector("input[aria-label='Select all']") as HTMLInputElement).click());
    expect(container.textContent).toContain("0 of 4 selected");
    expect(button("Confirm sync for 0")!.getAttribute("aria-disabled")).toBe("true");
    await act(async () => (container.querySelector("input[aria-label='Select all']") as HTMLInputElement).click());
    expect(container.textContent).toContain("3 of 4 selected");
  });

  it("confirms one request per checked row in order and follows each with the tracker", async () => {
    const track = vi.fn();
    const { calls } = setup({ track });
    await flush();
    await act(async () => (container.querySelector("input[aria-label='Select partner']") as HTMLInputElement).click());
    await act(async () => button("Confirm sync for 2")!.click());
    await flush();
    await flush();
    const real = calls.filter((call) => !call.dryRun).map((call) => call.request.namespace);
    expect(real).toEqual(["billing", "checkout"]);
    expect(track).toHaveBeenCalledTimes(2);
    expect(track).toHaveBeenCalledWith(expect.objectContaining({ action: "sync", name: "orders-db" }), "ana@example.com");
    expect(container.querySelector(".ap-done")!.textContent).toBe("2 applied. Follow it on the page.");
    expect(button("Done")).toBeDefined();
  });

  it("does not run a row that the dry run refused", async () => {
    const { calls } = setup({ forbid: ["partner"] });
    await flush();
    expect(container.textContent).toContain("Not allowed");
    await act(async () => button("Confirm sync for 2")!.click());
    await flush();
    await flush();
    expect(calls.filter((call) => !call.dryRun)).toHaveLength(2);
  });

  it("shows the combined terminal commands", async () => {
    setup();
    await flush();
    const text = container.querySelector(".cli-body")!.textContent!;
    expect(text).toContain("kubectl annotate syncedsecret orders-db -n billing rotaseer.io/force-sync=$(date +%s) --overwrite");
    expect(text).toContain("-n checkout");
    expect(text).not.toContain("-n payments");
  });

  it("only guides when actions are off and sends nothing", async () => {
    const { run, fetchSpy } = setup({ me: { actions: false, signedIn: false } });
    await flush();
    expect(run).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Actions are off on this server");
    expect(container.textContent).not.toContain("Runs as");
    expect(button("Cancel")).toBeDefined();
    expect([...container.querySelectorAll("button")].some((b) => b.textContent!.startsWith("Confirm"))).toBe(false);
  });

  it("shows an empty state and closes", async () => {
    const onClose = vi.fn();
    setup({ list: [], onClose });
    expect(container.querySelector(".ui-empty-title")!.textContent).toBe("Nothing to sync");
    await act(async () => button("Cancel")!.click());
    expect(onClose).toHaveBeenCalled();
  });

  it("says everything is up to date when the filter hides every row", async () => {
    setup({ list: [targets[1]] });
    await flush();
    await act(async () => (container.querySelector(".ap-check input") as HTMLInputElement).click());
    expect(container.querySelector(".ui-empty-title")!.textContent).toBe("Everything is up to date");
  });
});
