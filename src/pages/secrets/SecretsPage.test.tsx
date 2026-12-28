import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SessionContext } from "../../actions";
import rawFixture from "../../demo/fixture.json";
import { bindingsOfSecret } from "../../inventory";
import { NO_FILTERS, type SecretFilters } from "../../route";
import type { Fixture, SecretSummary } from "../../types";
import { SecretDetail } from "./SecretDetail";
import { SECRETS_VIEW_KEY, SecretList } from "./SecretList";
import { useState } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const fixture = rawFixture as unknown as Fixture;
const now = new Date("2026-12-28T12:00:00Z");

const notOwned: SecretSummary = {
  namespace: "checkout", name: "takeover", source: { kind: "ClusterSecretSource", name: "demo-fake" }, sourceProvider: "fake", target: "takeover", keyCount: 1,
  dataFromCount: 0, remoteKeys: ["takeover"], refreshInterval: "1h", rollout: "Manual", ready: "False", reason: "TargetNotOwned", syncedVersions: [],
};

describe("secrets pages", () => {
  let container: HTMLDivElement;
  let root: Root;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    window.localStorage.removeItem(SECRETS_VIEW_KEY);
    fetchMock = vi.fn(async () => new Response(JSON.stringify({ outcome: "allowed", change: "Restart" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  function mount(node: React.ReactNode) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(node));
  }

  // The real page changes the hash. Here the filters live in state so clicks show up.
  function Harness({ secrets, initial = NO_FILTERS }: { secrets: SecretSummary[]; initial?: SecretFilters }) {
    const [filters, setFilters] = useState(initial);
    return <SecretList secrets={secrets} filters={filters} now={now} onFilters={setFilters} />;
  }

  function detail(secret: SecretSummary) {
    const found = bindingsOfSecret(Object.values(fixture.details), secret);
    return <SecretDetail secret={secret} sources={fixture.sources} credentials={fixture.credentials} found={found} now={now} />;
  }

  const click = (element: Element) => act(() => (element as HTMLElement).click());

  it("shows a plain empty state for no secrets and for an ESO only install", () => {
    mount(<Harness secrets={[]} />);
    expect(container.querySelector("h1")!.textContent).toBe("Secrets");
    expect(container.querySelector(".list-empty")!.textContent).toContain("No SyncedSecrets yet");
    expect(container.querySelector(".list-empty")!.textContent).toContain("Credentials");
    expect(container.querySelector(".result-chip")!.textContent).toBe("0 of 0 SyncedSecrets");
    expect(container.querySelector(".clear")).toBeNull();
  });

  it("shows tiles first, with the sidebar counts and a sort control", () => {
    mount(<Harness secrets={fixture.secrets} />);
    expect(container.querySelectorAll(".obj-tile")).toHaveLength(fixture.secrets.length);
    expect(container.querySelector("select[name=sort]")).not.toBeNull();
    const health = [...container.querySelectorAll(".facet")].find((item) => item.querySelector("legend")!.textContent === "Health")!;
    const failing = fixture.secrets.filter((item) => item.ready === "False").length;
    expect(health.textContent).toContain(`Failing${failing}`);
    expect([...container.querySelectorAll(".facet legend")].map((item) => item.textContent)).toEqual(["Health", "Source", "Namespace", "Rollout", "Provider"]);
  });

  it("filters from the sidebar, updates the counts and clears", () => {
    mount(<Harness secrets={fixture.secrets} />);
    const box = container.querySelector<HTMLInputElement>("input[name=namespace][value=checkout]")!;
    click(box);
    expect(container.querySelectorAll(".obj-tile")).toHaveLength(fixture.secrets.filter((item) => item.namespace === "checkout").length);
    expect(container.querySelector(".result-chip")!.textContent).toContain(`of ${fixture.secrets.length} SyncedSecrets`);
    const auto = container.querySelector<HTMLInputElement>("input[name=rollout][value=Auto]")!.closest("label")!;
    expect(auto.querySelector(".facet-count")!.textContent).toBe(String(fixture.secrets.filter((item) => item.namespace === "checkout" && item.rollout === "Auto").length));
    click(container.querySelector(".clear")!);
    expect(container.querySelectorAll(".obj-tile")).toHaveLength(fixture.secrets.length);
    expect(container.querySelector(".clear")).toBeNull();
  });

  it("filters by provider locally and explains an empty match", () => {
    mount(<Harness secrets={fixture.secrets} />);
    click(container.querySelector("input[name=provider][value=vault]")!);
    expect(container.querySelectorAll(".obj-tile")).toHaveLength(fixture.secrets.filter((item) => item.sourceProvider === "vault").length);
    act(() => root.unmount());
    container.remove();
    mount(<Harness secrets={fixture.secrets} initial={{ ...NO_FILTERS, query: "zzz-nothing" }} />);
    expect(container.querySelector(".list-empty")!.textContent).toContain("No SyncedSecrets match");
  });

  it("remembers the list view and sorts from a header", () => {
    mount(<Harness secrets={fixture.secrets} />);
    click([...container.querySelectorAll(".view-switch button")].find((item) => item.textContent === "List")!);
    expect(window.localStorage.getItem(SECRETS_VIEW_KEY)).toBe("list");
    expect(container.querySelector("table.secrets-table")).not.toBeNull();
    expect([...container.querySelectorAll("thead th")].map((item) => item.textContent!.trim().replace(/\s?[\u2191\u2193]/, ""))).toEqual(["Health", "SyncedSecret", "Status", "Source", "Keys", "Rollout", "Version", "Last sync", "Actions"]);
    expect(container.querySelector("tbody tr td")!.textContent).not.toBe("");
    click(container.querySelector("th .sort-head")!);
    expect(container.querySelector("th[aria-sort=ascending]")).not.toBeNull();
    const first = () => container.querySelector("tbody tr a")!.textContent;
    click([...container.querySelectorAll("th .sort-head")][1]);
    const ascending = first();
    click([...container.querySelectorAll("th .sort-head")][1]);
    expect(first()).not.toBe(ascending);

    act(() => root.unmount());
    container.remove();
    mount(<Harness secrets={fixture.secrets} />);
    expect(container.querySelector("table.secrets-table")).not.toBeNull();
    expect(container.querySelector(".obj-tile")).toBeNull();
  });

  it("shows a TargetNotOwned secret in the list with an error icon and no value claim", () => {
    window.localStorage.setItem(SECRETS_VIEW_KEY, "list");
    mount(<Harness secrets={[notOwned]} />);
    const row = container.querySelector("tbody tr")!;
    expect(row.querySelector(".status-failed")).not.toBeNull();
    expect(row.textContent).toContain("Target not owned");
    expect(row.textContent).toContain("Not synced yet");
    expect(row.querySelector("a")!.textContent).toBe("checkout/takeover");
  });

  it("builds the detail as an app view with a status strip, tabs and a consumers table", () => {
    const secret = fixture.secrets.find((item) => item.namespace === "checkout" && item.name === "orders-db")!;
    mount(detail(secret));
    expect(container.querySelector("h1")!.textContent).toBe("checkout/orders-db");
    expect(container.querySelectorAll("h2")).toHaveLength(0);
    expect([...container.querySelectorAll(".status-card .status-title")].map((item) => item.textContent)).toEqual(["Health", "Sync", "Source", "Rollout"]);
    expect([...container.querySelectorAll("[role=tab]")].map((item) => item.textContent)).toEqual(["Overview", "Consumers1", "Secret metadata1", "Manifest", "History1"]);
    expect(container.querySelector<HTMLAnchorElement>("[aria-labelledby=secret-credentials] a")!.getAttribute("href")).toMatch(/^#\/credentials\//);
    click(container.querySelector("#tab-button-consumers")!);
    expect(container.querySelector("#tab-consumers")!.hasAttribute("hidden")).toBe(false);
    expect(container.querySelector("#tab-consumers")!.textContent).toContain("checkout/checkout-api");
    expect(container.querySelectorAll("#tab-consumers tbody tr")).toHaveLength(1);
  });

  it("moves between tabs with the arrow keys and keeps one tab in the tab order", () => {
    mount(detail(fixture.secrets[2]));
    const tabs = () => [...container.querySelectorAll<HTMLElement>("[role=tab]")];
    expect(tabs().map((item) => item.tabIndex)).toEqual([0, -1, -1, -1, -1]);
    const key = (name: string) => act(() => { document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true })); });
    act(() => tabs()[0].focus());
    key("ArrowRight");
    expect(tabs()[1].getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(tabs()[1]);
    expect(tabs().map((item) => item.tabIndex)).toEqual([-1, 0, -1, -1, -1]);
    key("End");
    expect(tabs()[4].getAttribute("aria-selected")).toBe("true");
    key("ArrowRight");
    expect(tabs()[0].getAttribute("aria-selected")).toBe("true");
    key("ArrowLeft");
    expect(tabs()[4].getAttribute("aria-selected")).toBe("true");
  });

  it("opens a node panel from the tree and shows only names and states", () => {
    mount(detail(fixture.secrets[2]));
    expect(container.querySelectorAll(".secret-tree .node").length).toBeGreaterThanOrEqual(4);
    click([...container.querySelectorAll(".secret-tree .node")].find((item) => item.querySelector(".node-kind")!.textContent === "Secret")!);
    const panel = container.querySelector(".node-panel")!;
    expect(panel.textContent).toContain("Data entries");
    expect(panel.textContent).toContain("kubectl get secret");
    click(panel.querySelector("button")!);
    expect(container.querySelector(".node-panel")).toBeNull();
  });

  it("explains a TargetNotOwned secret and does not say it keeps a last value", () => {
    mount(<SecretDetail secret={notOwned} sources={fixture.sources} credentials={[]} found={[]} now={now} />);
    const callout = container.querySelector(".callout")!;
    expect(callout.textContent).toContain("not managed by Rotaseer");
    expect(callout.textContent).toContain("kubectl get secret takeover -n checkout -o jsonpath={.metadata.ownerReferences}");
    expect(container.textContent).not.toContain("last value");
    expect(container.textContent).not.toContain("None yet");
    expect(container.textContent).toContain("Not synced yet");
    expect(container.querySelector(".status-card.state-failed")).not.toBeNull();
    click(container.querySelector("#tab-button-consumers")!);
    expect(container.querySelector("#tab-consumers .empty")!.textContent).toBe("No workload in scope reads this Secret.");
    expect(container.querySelector("[aria-labelledby=secret-credentials]")).toBeNull();
  });

  it("shows RolloutDisabled in its own words", () => {
    mount(<SecretDetail secret={{ ...fixture.secrets[2], reason: "RolloutDisabled" }} sources={fixture.sources} credentials={fixture.credentials} found={[]} now={now} />);
    expect(container.querySelector(".callout")!.textContent).toContain("Rollout is turned off");
    expect(container.querySelector(".status-card:last-child")!.textContent).toContain("Turned off");
  });

  it("puts a Restart button on a restartable consumer only when actions are on, and dry runs first", async () => {
    const secret = fixture.secrets.find((item) => item.namespace === "checkout" && item.name === "orders-db")!;
    mount(<SessionContext.Provider value={{ actions: true, signedIn: true, user: "dev", csrf: "token" }}>{detail(secret)}</SessionContext.Provider>);
    click(container.querySelector("#tab-button-consumers")!);
    const restart = [...container.querySelectorAll("#tab-consumers button")].find((item) => item.textContent === "Restart")!;
    await act(async () => (restart as HTMLElement).click());
    const posts = fetchMock.mock.calls.filter((call) => call[1]?.method === "POST");
    expect(posts).toHaveLength(1);
    expect(String(posts[0][1].body)).toContain("\"dryRun\":true");
  });

  it("keeps the action buttons but disables them with a reason when actions are off", () => {
    const secret = fixture.secrets.find((item) => item.namespace === "checkout" && item.name === "orders-db")!;
    mount(detail(secret));
    click(container.querySelector("#tab-button-consumers")!);
    const restart = [...container.querySelectorAll("#tab-consumers button")].find((item) => item.textContent === "Restart")!;
    expect(restart.getAttribute("aria-disabled")).toBe("true");
    expect(restart.getAttribute("title")).toMatch(/off/i);
    const sync = [...container.querySelectorAll("button")].find((item) => item.textContent === "Sync now")!;
    expect(sync.getAttribute("aria-disabled")).toBe("true");
    click(restart);
    expect(fetchMock.mock.calls.filter((call) => call[1]?.method === "POST")).toHaveLength(0);
  });
});
