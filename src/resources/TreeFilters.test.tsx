import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { NO_FILTER, buildResourceMap, type TreeFilter } from "../mapData";
import { ResourceMap } from "../ResourceMap";
import rawFixture from "../demo/fixture.json";
import type { Fixture } from "../types";
import { TreeFilters } from "./TreeFilters";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const kinds = [{ kind: "store" as const, label: "Remote key" }, { kind: "pod" as const, label: "Pod" }];

function Harness({ onState }: { onState: (filter: TreeFilter, zoom: number) => void }) {
  const [filter, setFilter] = useState<TreeFilter>(NO_FILTER);
  const [zoom, setZoom] = useState(1);
  onState(filter, zoom);
  return <TreeFilters filter={filter} onFilter={setFilter} kinds={kinds} zoom={zoom} onZoom={setZoom} matched={2} total={9} />;
}

describe("tree filters", () => {
  let container: HTMLDivElement;
  let root: Root;
  let filter = NO_FILTER;
  let zoom = 1;
  afterEach(() => { act(() => root.unmount()); container.remove(); });
  function mount() {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<Harness onState={(f, z) => { filter = f; zoom = z; }} />));
  }
  const button = (name: string) => [...container.querySelectorAll("button")].find((item) => item.textContent === name || item.getAttribute("aria-label")?.startsWith(name))!;

  it("starts with no filter and counts the objects", () => {
    mount();
    expect(container.querySelector(".tree-count")!.textContent).toBe("9 objects");
    expect(container.querySelector(".tree-clear")).toBeNull();
  });

  it("toggles only failing and clears everything", () => {
    mount();
    act(() => button("Only failing").click());
    expect(filter.onlyFailing).toBe(true);
    expect(button("Only failing").getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelector(".tree-count")!.textContent).toBe("2 of 9 match");
    act(() => button("Clear").click());
    expect(filter).toEqual(NO_FILTER);
  });

  it("sets the kind from the select and lists the kinds", () => {
    mount();
    const select = container.querySelector("select")!;
    expect([...select.options].map((option) => option.textContent)).toEqual(["All kinds", "Remote key", "Pod"]);
    act(() => {
      select.value = "pod";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(filter.kind).toBe("pod");
  });

  it("zooms in steps and resets", () => {
    mount();
    act(() => button("Zoom out").click());
    expect(zoom).toBe(0.8);
    act(() => button("Zoom out").click());
    act(() => button("Zoom out").click());
    expect(zoom).toBe(0.6);
    expect(button("Zoom out").hasAttribute("disabled")).toBe(true);
    act(() => button("Zoom 60").click());
    expect(zoom).toBe(1);
    act(() => button("Zoom in").click());
    expect(zoom).toBe(1.2);
    expect(button("Zoom in").hasAttribute("disabled")).toBe(true);
  });
});

describe("resource map with filters", () => {
  const fixture = rawFixture as unknown as Fixture;
  const credential = fixture.details["jywg7ybosv6rcfhh"];
  const map = buildResourceMap({ ...credential, bindings: credential.bindings.map((item) => ({ ...item, consumers: item.consumers.map((c) => ({ ...c, pods: [{ name: `${c.workload.name}-abc-xyz12`, phase: "Running", ready: false, reason: "CrashLoopBackOff", restarts: 3, startedAt: "2026-11-02T09:00:00Z" }] })) })) }, null);
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => { act(() => root.unmount()); container.remove(); });
  function show(onSelect = (_: unknown) => {}) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<ResourceMap map={map} now={new Date("2026-11-02T10:00:00Z")} onSelect={onSelect} />));
  }
  const graph = () => container.querySelector(".map-graph")!;

  it("puts a menu on every node and shows version and age", () => {
    show();
    const nodes = graph().querySelectorAll(".node-shell");
    expect(nodes.length).toBe(map.nodes.length);
    expect([...nodes].filter((shell) => shell.querySelector(".node-menu button")).length).toBe(map.nodes.filter((node) => node.kind !== "more").length);
    expect(graph().querySelector(".node-secret .node-trail")!.textContent).toMatch(/\d+[smhd]|[0-9a-f]{8}/);
  });

  it("dims what the filter does not match and keeps the lines", () => {
    show();
    const select = container.querySelector("select")!;
    act(() => { select.value = "secret"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    const shells = [...graph().querySelectorAll(".node-shell")];
    expect(shells.filter((shell) => shell.classList.contains("dim")).length).toBeGreaterThan(0);
    expect(shells.some((shell) => shell.classList.contains("path"))).toBe(true);
    expect(shells.filter((shell) => !shell.classList.contains("dim") && !shell.classList.contains("path")).every((shell) => shell.querySelector(".node-secret"))).toBe(true);
    expect(container.querySelector(".tree-count")!.textContent).toMatch(/of \d+ match/);
  });

  it("says when nothing matches", () => {
    show();
    const input = container.querySelector<HTMLInputElement>(".tree-search input")!;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    act(() => { set.call(input, "zzz-nothing"); input.dispatchEvent(new Event("input", { bubbles: true })); });
    expect(container.querySelector(".map-empty")!.textContent).toContain("No object matches");
  });

  it("opens a node from its button", () => {
    const picked: unknown[] = [];
    show((node) => picked.push(node));
    act(() => graph().querySelector<HTMLButtonElement>("button.node-workload")!.click());
    expect(picked).toHaveLength(1);
  });
});
