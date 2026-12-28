import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SourceDetail, SourcesPage, describeCommand } from "../../SourcesPage";
import rawFixture from "../../demo/fixture.json";
import type { Fixture, SourceSummary } from "../../types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const fixture = rawFixture as unknown as Fixture;
const NOW = new Date("2026-01-01T00:00:00Z");

describe("sources pages", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ actions: false }), { status: 200 })));
    window.localStorage.removeItem("rotaseer.sources.view");
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    window.localStorage.removeItem("rotaseer.sources.view");
  });
  function render(node: React.ReactNode) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(node));
  }
  const change = (el: HTMLSelectElement | HTMLInputElement, value: string) => act(() => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
  const click = (el: Element) => act(() => (el as HTMLElement).click());

  it("shows an empty message without sources", () => {
    render(<SourcesPage sources={[]} />);
    expect(container.querySelector("h1")!.textContent).toBe("Sources");
    expect(container.querySelector(".list-empty")!.textContent).toContain("No sources found");
    expect(container.querySelector(".result-chip")!.textContent).toBe("0 of 0 sources");
  });

  it("shows tiles first with health facets, and links the secret count", () => {
    render(<SourcesPage sources={fixture.sources} />);
    expect(container.querySelectorAll(".source-tile")).toHaveLength(fixture.sources.length);
    expect([...container.querySelectorAll(".facet legend")].map((item) => item.textContent)).toContain("Health");
    expect(container.querySelector(".source-tile .obj-foot-text")!.getAttribute("href")).toContain("#/secrets");
  });

  it("keeps Edit on every row and tile, with a reason when actions are off", () => {
    render(<SourcesPage sources={fixture.sources} />);
    const edits = [...container.querySelectorAll(".source-tile .obj-actions .action-button")];
    expect(edits).toHaveLength(fixture.sources.length);
    expect(edits.every((item) => item.getAttribute("aria-disabled") === "true")).toBe(true);
    expect(container.querySelectorAll(".source-tile .kebab, .source-tile [aria-haspopup=menu]").length).toBeGreaterThan(0);
  });

  it("switches to the list and remembers it", () => {
    render(<SourcesPage sources={fixture.sources} />);
    click([...container.querySelectorAll(".view-switch button")].find((b) => b.textContent === "List")!);
    expect(container.querySelector("table.src-table")).not.toBeNull();
    expect(container.querySelectorAll("table.src-table tbody tr")).toHaveLength(fixture.sources.length);
    expect(container.querySelector("tbody .status-icon")).not.toBeNull();
    expect(window.localStorage.getItem("rotaseer.sources.view")).toBe("list");
  });

  it("filters by the failing facet and by search, then clears", () => {
    render(<SourcesPage sources={fixture.sources} />);
    const failing = fixture.sources.filter((source) => source.ready === "False").length;
    click(container.querySelector("input[name=status][value=failing]")!);
    expect(container.querySelectorAll(".source-tile")).toHaveLength(failing);
    click(container.querySelector(".clear")!);
    expect(container.querySelectorAll(".source-tile")).toHaveLength(fixture.sources.length);
    change(container.querySelector<HTMLInputElement>("input[type=search]")!, "no-such-source");
    expect(container.querySelector(".list-empty")!.textContent).toContain("No sources match");
  });

  it("filters by provider", () => {
    render(<SourcesPage sources={fixture.sources} />);
    const provider = fixture.sources[0].provider;
    const expected = fixture.sources.filter((source) => source.provider === provider).length;
    click(container.querySelector(`input[name=provider][value=${provider}]`)!);
    expect(container.querySelectorAll(".source-tile")).toHaveLength(expected);
  });

  const bad: SourceSummary = { kind: "SecretSource", namespace: "ledger", name: "kv", provider: "azure", location: "https://kv", ready: "False", reason: "AuthFailed", authMethod: "workloadIdentity", syncedSecretCount: 0 };

  it("shows a failure card with the describe command for a source that is not ready", () => {
    render(<SourceDetail source={bad} secrets={[]} credentials={[]} now={NOW} />);
    expect(container.querySelector(".callout-failed")!.textContent).toContain("kubectl describe secretsource kv -n ledger");
    expect(describeCommand({ kind: "ClusterSecretSource", name: "wide" })).toBe("kubectl describe clustersecretsource wide");
    expect(container.querySelectorAll("h2")).toHaveLength(0);
    expect(container.querySelector(".src-empty")!.textContent).toContain("No SyncedSecret uses");
  });

  it("has no failure card for a ready source and draws the tree", () => {
    const source = fixture.sources.find((item) => item.ready === "True" && item.syncedSecretCount > 0)!;
    render(<SourceDetail source={source} secrets={fixture.secrets} credentials={fixture.credentials} now={NOW} />);
    expect(container.querySelector(".callout-failed")).toBeNull();
    expect(container.querySelectorAll(".src-tree .node").length).toBeGreaterThan(2);
    expect(container.querySelectorAll(".status-card")).toHaveLength(5);
    expect(container.querySelector("#tab-secrets tbody .status-icon")).not.toBeNull();
  });

  it("moves between tabs with the arrow keys", () => {
    const source = fixture.sources[0];
    render(<SourceDetail source={source} secrets={fixture.secrets} credentials={fixture.credentials} now={NOW} />);
    const tabs = () => [...container.querySelectorAll<HTMLButtonElement>("[role=tab]")];
    expect(tabs().map((tab) => tab.tabIndex)).toEqual([0, -1, -1]);
    const key = (name: string) => act(() => { document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true })); });
    act(() => tabs()[0].focus());
    key("ArrowRight");
    expect(tabs()[1].getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(tabs()[1]);
    expect(container.querySelector<HTMLElement>("#tab-credentials")!.hidden).toBe(false);
    key("ArrowRight");
    key("ArrowRight");
    expect(tabs()[0].getAttribute("aria-selected")).toBe("true");
    key("ArrowLeft");
    expect(tabs()[2].getAttribute("aria-selected")).toBe("true");
    key("Home");
    expect(tabs()[0].getAttribute("aria-selected")).toBe("true");
    key("End");
    expect(tabs()[2].getAttribute("aria-selected")).toBe("true");
  });
});
