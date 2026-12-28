import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { loadFixture } from "../../demo";
import { attentionTiles, podFactsById } from "./attention";
import { AttentionTiles } from "./AttentionTiles";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const fixture = loadFixture(Date.parse("2026-01-01T00:00:00Z"));

describe("AttentionTiles", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });
  function show(facts: ReturnType<typeof podFactsById> | undefined) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    const tiles = attentionTiles({ credentials: fixture.credentials, secrets: fixture.secrets, sources: fixture.sources, facts });
    act(() => root.render(<AttentionTiles tiles={tiles} />));
  }

  it("shows five tiles that link to filtered lists", () => {
    show(podFactsById(fixture.details));
    const links = [...container.querySelectorAll<HTMLAnchorElement>("li a")].map((link) => link.getAttribute("href"));
    expect(links).toEqual(["#/credentials?verdict=BLOCKED", "#/credentials?state=inflight", "#/secrets?ready=failing", "#/credentials?pods=old", "#/credentials?state=retire"]);
  });

  it("shows the fixture counts", () => {
    show(podFactsById(fixture.details));
    const count = (id: string) => container.querySelector(`[data-tile=${id}] .attn-count`)!.textContent;
    expect(count("blocked")).toBe(String(fixture.credentials.filter((item) => item.verdict === "BLOCKED").length));
    expect(count("failing")).toBe(String(fixture.secrets.filter((item) => item.ready === "False").length));
  });

  it("pairs an icon with text on every tile and names the count for a reader", () => {
    show(podFactsById(fixture.details));
    for (const tile of container.querySelectorAll("li")) {
      expect(tile.querySelector("svg.status-icon")).not.toBeNull();
      expect(tile.querySelector("a")!.getAttribute("aria-label")).toMatch(/: \d+\./);
    }
  });

  it("shows dots while the pods are still being read", () => {
    show(undefined);
    expect(container.querySelector("[data-tile=oldpods] .attn-count")!.textContent).toBe("...");
    expect(container.querySelector("[data-tile=oldpods] .attn-detail")!.textContent).toBe("Reading pods");
  });
});
