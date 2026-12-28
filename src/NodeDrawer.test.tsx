import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import rawFixture from "./demo/fixture.json";
import { NodeDrawer, type Selection } from "./NodeDrawer";
import { buildResourceMap } from "./mapData";
import type { Fixture } from "./types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const fixture = rawFixture as unknown as Fixture;
const credential = fixture.details["jywg7ybosv6rcfhh"];
const now = new Date("2026-11-02T10:05:00Z");
const store: Selection = { id: "store", kind: "store" };

function Harness() {
  const [selection, setSelection] = useState<Selection | null>(null);
  return (
    <>
      <button id="opener" onClick={() => setSelection(store)}>Open</button>
      <input id="other" aria-label="Other field" />
      {selection && <NodeDrawer selection={selection} credential={credential} rotation={null} demo now={now} onClose={() => setSelection(null)} onShowPods={() => {}} />}
    </>
  );
}

describe("node drawer", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  function open() {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<Harness />));
    const opener = container.querySelector<HTMLButtonElement>("#opener")!;
    opener.focus();
    act(() => opener.click());
    return opener;
  }
  const escape = (target: Element) => act(() => { target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });

  it("moves focus to the heading and gives it back to the opener on close", () => {
    const opener = open();
    expect(document.activeElement).toBe(container.querySelector(".drawer h2"));
    act(() => container.querySelector<HTMLButtonElement>(".drawer-close")!.click());
    expect(container.querySelector(".drawer")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("closes on Escape and gives focus back", () => {
    const opener = open();
    escape(container.querySelector(".drawer h2")!);
    expect(container.querySelector(".drawer")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("ignores Escape typed in an input", () => {
    open();
    const input = container.querySelector<HTMLInputElement>("#other")!;
    input.focus();
    escape(input);
    expect(container.querySelector(".drawer")).not.toBeNull();
  });

  it("stops listening after it closed", () => {
    open();
    escape(container.querySelector(".drawer h2")!);
    escape(container.querySelector("#opener")!);
    expect(container.querySelector(".drawer")).toBeNull();
  });

  describe("tabs", () => {
    const map = buildResourceMap(credential, null);
    const node = (kind: string) => map.nodes.find((item) => item.kind === kind)!;
    const selectionOf = (kind: string): Selection => ({ id: node(kind).id, kind: node(kind).kind, target: node(kind).target });
    function render(selection: Selection) {
      container = document.createElement("div");
      document.body.append(container);
      root = createRoot(container);
      act(() => root.render(<NodeDrawer selection={selection} credential={credential} rotation={null} demo now={now} onClose={() => {}} onShowPods={() => {}} />));
    }
    const labels = () => [...container.querySelectorAll("[role=tab]")].map((item) => item.textContent);

    it("gives the remote key Summary, Commands and Actions, and a manifest only for a SecretSource", () => {
      render({ id: "store", kind: "store" });
      expect(labels()).toContain("Summary");
      expect(labels()).toContain("Commands");
      expect(labels()).toContain("Actions");
      expect(labels().includes("Manifest")).toBe(credential.key.storeRef.startsWith("SecretSource/"));
    });

    it("gives a SyncedSecret a manifest tab and an actions tab with the sync command", () => {
      render(selectionOf("external"));
      expect(labels()).toEqual(["Summary", "Manifest", "Commands", "Actions"]);
      act(() => [...container.querySelectorAll<HTMLButtonElement>("[role=tab]")].find((item) => item.textContent === "Actions")!.click());
      const pane = container.querySelector("#tab-node-actions")!;
      expect(pane.textContent).toContain("Sync now");
      expect(pane.textContent).toContain("rotaseer.io/force-sync");
    });

    it("keeps the other tab panels in the DOM, hidden", () => {
      render(selectionOf("workload"));
      expect(container.querySelector<HTMLElement>("#tab-node-summary")!.hidden).toBe(false);
      expect(container.querySelector<HTMLElement>("#tab-node-commands")!.hidden).toBe(true);
      expect(container.querySelector<HTMLElement>("#tab-node-actions")!.textContent).toContain("kubectl rollout restart");
    });

    it("opens the Secret drawer for a Secret node, with no value", () => {
      render(selectionOf("secret"));
      expect(container.querySelector(".drawer-kind")!.textContent).toMatch(/^Secret/);
      expect(container.textContent).toContain("Values are not shown. The server cannot read Secrets.");
    });

    it("opens the pod drawer for a pod node and offers no logs", () => {
      const pods = buildResourceMap({ ...credential, bindings: credential.bindings.map((item) => ({ ...item, consumers: item.consumers.map((c) => ({ ...c, pods: [{ name: `${c.workload.name}-abc-xyz12`, phase: "Running", ready: true, restarts: 0, startedAt: "2026-11-02T09:00:00Z" }] })) })) }, null);
      const podNode = pods.nodes.find((item) => item.kind === "pod")!;
      render({ id: podNode.id, kind: "pod", target: podNode.target });
      expect(labels()).toEqual(["Summary", "Timeline", "Commands", "Workload"]);
      expect(container.textContent!.toLowerCase()).not.toContain("kubectl logs");
    });
  });
});
