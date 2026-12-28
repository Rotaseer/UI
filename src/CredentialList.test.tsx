import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SessionContext, type Me } from "./actions";
import { CredentialList, iconTone, rolloutText, sortCredentials } from "./CredentialList";
import rawFixture from "./demo/fixture.json";
import { podFactsById } from "./pages/overview/attention";
import { elbow } from "./ResourceMap";
import type { Fixture } from "./types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const fixture = rawFixture as unknown as Fixture;
const facts = podFactsById(fixture.details);
const simulated: Me = { actions: true, signedIn: true, user: "demo@rotaseer.example", csrf: "demo", simulated: true };

describe("credential list", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    window.localStorage.clear();
    vi.unstubAllGlobals();
  });

  function render(props: Partial<Parameters<typeof CredentialList>[0]> = {}, me: Me = { actions: false, signedIn: false }) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    const node: ReactNode = (
      <SessionContext.Provider value={me}>
        <CredentialList items={fixture.credentials} details={fixture.details} facts={facts} {...props} />
      </SessionContext.Provider>
    );
    act(() => root.render(node));
  }
  const click = (element: Element | null | undefined) => act(() => { (element as HTMLElement).click(); });
  const view = (label: string) => [...container.querySelectorAll<HTMLButtonElement>(".view-switch button")].find((button) => button.textContent === label)!;

  it("shows tiles by default, one per credential, colored by verdict", () => {
    render();
    const tiles = [...container.querySelectorAll(".obj-tile")];
    expect(tiles).toHaveLength(fixture.credentials.length);
    const blocked = fixture.credentials.find((item) => item.verdict === "BLOCKED")!;
    const tile = tiles.find((item) => item.textContent!.includes(blocked.displayName))!;
    expect(tile.classList.contains("tone-blocked")).toBe(true);
    expect(tile.querySelector("a.obj-tile-link")!.getAttribute("href")).toBe(`#/credentials/${blocked.id}`);
    expect(container.querySelector("table.credentials")).toBeNull();
  });

  it("puts a Sync button and a kebab on every tile, even with actions off", () => {
    render();
    for (const tile of container.querySelectorAll(".obj-tile")) {
      expect(tile.querySelector(".obj-actions")!.textContent).toContain("Sync");
      expect(tile.querySelector("button.kebab")).not.toBeNull();
    }
    expect(container.querySelector(".obj-tile .action-button.is-disabled")!.getAttribute("title")).toContain("Actions are off");
  });

  it("opens the sync panel from a tile when actions run", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ outcome: "allowed", dryRun: true, change: "Sync" }), { status: 200 })));
    render({}, simulated);
    const orders = [...container.querySelectorAll(".obj-tile")].find((tile) => tile.textContent!.includes("prod/orders-db"))!;
    click([...orders.querySelectorAll("button")].find((button) => button.textContent === "Sync"));
    await act(async () => {});
    expect(document.body.textContent).toContain("Sync prod/orders-db");
    expect(vi.mocked(fetch)).toHaveBeenCalled();
  });

  it("shows pods on the new value from the pod facts", () => {
    render();
    const withPods = Object.entries(facts).find(([, item]) => item.tracked > 0)!;
    const name = fixture.details[withPods[0]].displayName;
    const tile = [...container.querySelectorAll(".obj-tile")].find((item) => item.textContent!.includes(name))!;
    expect(tile.textContent).toContain(`${withPods[1].current} of ${withPods[1].tracked} pods on the new value`);
  });

  it("labels ESO credentials and shows rollout for the rest", () => {
    render();
    const eso = fixture.credentials.find((item) => item.origin === "eso")!;
    const tile = [...container.querySelectorAll(".obj-tile")].find((item) => item.textContent!.includes(eso.displayName))!;
    expect(tile.querySelector(".eso-tag")!.textContent).toBe("ESO");
    expect(rolloutText(eso)).toBe("Through ESO");
    const auto = fixture.credentials.find((item) => item.displayName === "fraud/model-keys")!;
    expect(rolloutText(auto, fixture.details[auto.id])).toBe("Auto");
    expect(rolloutText(auto)).toBe("Not known");
  });

  it("switches to the list and the summary and remembers it", () => {
    render();
    click(view("List"));
    expect(container.querySelectorAll("table.credentials tbody tr")).toHaveLength(fixture.credentials.length);
    expect(view("List").getAttribute("aria-pressed")).toBe("true");
    expect(window.localStorage.getItem("rotaseer.credentials.view")).toBe("list");
    click(view("Summary"));
    expect(container.querySelectorAll(".cred-group").length).toBeGreaterThan(1);
    expect(container.querySelectorAll(".cred-line")).toHaveLength(fixture.credentials.length);
    act(() => root.unmount());
    container.remove();
    render();
    expect(container.querySelector(".cred-summary")).not.toBeNull();
  });

  it("filters with the count boxes and clears them", () => {
    render();
    const blocked = fixture.credentials.filter((item) => item.verdict === "BLOCKED").length;
    const box = container.querySelector<HTMLInputElement>("input[name=verdict][value=BLOCKED]")!;
    expect(box.closest("label")!.querySelector(".facet-count")!.textContent).toBe(String(blocked));
    click(box);
    expect(container.querySelectorAll(".obj-tile")).toHaveLength(blocked);
    expect(container.querySelector(".result-chip")!.textContent).toBe(`${blocked} of ${fixture.credentials.length}`);
    click(container.querySelector(".clear"));
    expect(container.querySelectorAll(".obj-tile")).toHaveLength(fixture.credentials.length);
  });

  it("starts on the filters it is given", () => {
    render({ initialVerdict: "BLOCKED" });
    expect(container.querySelector<HTMLInputElement>("input[name=verdict]:checked")!.value).toBe("BLOCKED");
    render({ initialFilters: { pods: "old" } });
    const old = Object.values(facts).filter((item) => item.old > 0).length;
    expect(container.querySelectorAll(".obj-tile")).toHaveLength(old);
  });

  it("explains an empty result", () => {
    render({ initialFilters: { query: "no-such-key" } });
    expect(container.querySelector(".list-empty strong")!.textContent).toBe("No credentials match");
  });

  it("sorts by the select, most urgent first by default", () => {
    render();
    const names = () => [...container.querySelectorAll(".obj-tile-link")].map((item) => item.textContent);
    expect(container.querySelector<HTMLSelectElement>("select[name=sort]")!.getAttribute("aria-label")).toBe("Sort by");
    expect(container.querySelector(".obj-tile")!.classList.contains("tone-blocked")).toBe(true);
    const select = container.querySelector<HTMLSelectElement>("select[name=sort]")!;
    act(() => { select.value = "name"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(names()).toEqual([...names()].sort((a, b) => a!.localeCompare(b!)));
  });

  it("sorts by source, consumers and pods behind", () => {
    const sources = sortCredentials(fixture.credentials, "source").map((item) => item.key.storeRef);
    expect(sources).toEqual([...sources].sort((a, b) => a.localeCompare(b)));
    const consumers = sortCredentials(fixture.credentials, "consumers").map((item) => item.consumerCount);
    expect(consumers).toEqual([...consumers].sort((a, b) => b - a));
    expect(sortCredentials(fixture.credentials, "urgency")[0].verdict).toBe("BLOCKED");
    const pods = sortCredentials(fixture.credentials, "pods", facts).map((item) => facts[item.id]?.old ?? 0);
    expect(pods).toEqual([...pods].sort((a, b) => b - a));
  });

  it("stars a credential, keeps it and filters to the starred", () => {
    render();
    click(container.querySelector(".obj-tile .star"));
    expect(JSON.parse(window.localStorage.getItem("rotaseer.credentials.favorites")!)).toHaveLength(1);
    click(container.querySelector(".star-filter"));
    expect(container.querySelectorAll(".obj-tile")).toHaveLength(1);
  });

  it("selects rows and shows the bulk bar", () => {
    render({}, simulated);
    expect(container.querySelector(".bulk-bar")).toBeNull();
    const boxes = container.querySelectorAll<HTMLInputElement>(".obj-tile .row-check");
    click(boxes[0]);
    click(boxes[1]);
    expect(container.querySelector(".bulk-count")!.textContent).toBe("2 selected");
    click(container.querySelector(".pick-all input"));
    expect(container.querySelector(".bulk-count")!.textContent).toBe(`${fixture.credentials.length} selected`);
    click([...container.querySelectorAll(".bulk-bar button")].find((button) => button.textContent === "Clear"));
    expect(container.querySelector(".bulk-bar")).toBeNull();
  });

  it("shows a status icon in each tile head", () => {
    render();
    expect(container.querySelector(".obj-tile-head svg.status-icon")).not.toBeNull();
    expect(iconTone("BLOCKED")).toBe("failed");
    expect(iconTone("SAFE")).toBe("ok");
    expect(iconTone("NEEDS_STEPS")).toBe("pending");
    expect(iconTone("UNKNOWN")).toBe("idle");
  });
});

describe("tree connectors", () => {
  it("draws a straight line between boxes on one row and an elbow otherwise", () => {
    expect(elbow(0, 10, 40, 10)).toBe("M0,10 H40");
    expect(elbow(0, 10, 40, 60)).toBe("M0,10 H12 Q20,10 20,18 V52 Q20,60 28,60 H40");
    expect(elbow(0, 60, 40, 10)).toContain("V18");
  });
});
