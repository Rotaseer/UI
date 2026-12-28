import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import rawFixture from "../../demo/fixture.json";
import { OverviewPage } from "../../OverviewPage";
import type { Fixture, SecretSummary } from "../../types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const fixture = rawFixture as unknown as Fixture;

// Sixteen failing SyncedSecrets on top of the demo data, more than the first view holds.
const failing: SecretSummary[] = Array.from({ length: 16 }, (_, index) => ({ ...fixture.secrets[0], namespace: "legacy", name: `review-load-${index}`, ready: "False", reason: "SyncFailed" }));

describe("Overview needs attention", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });
  function show(secrets: SecretSummary[]) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<OverviewPage sources={fixture.sources} secrets={secrets} credentials={fixture.credentials} settings={fixture.settings} now={new Date()} details={fixture.details} />));
    return container;
  }

  it("counts every row and shows all of them on request", () => {
    const page = show([...fixture.secrets, ...failing]);
    const pill = Number(page.querySelector(".ov-panel .count-pill")!.textContent);
    expect(pill).toBeGreaterThan(16);
    expect(page.querySelectorAll(".attn-row")).toHaveLength(12);
    const more = page.querySelector<HTMLButtonElement>(".attn-more button")!;
    expect(more.textContent).toBe(`Show all ${pill}`);
    expect(more.getAttribute("aria-expanded")).toBe("false");
    act(() => more.click());
    expect(page.querySelectorAll(".attn-row")).toHaveLength(pill);
    expect(more.textContent).toBe("Show the first 12");
  });

  it("has no button when everything fits", () => {
    const page = show(fixture.secrets);
    expect(page.querySelectorAll(".attn-row").length).toBeLessThanOrEqual(12);
    expect(page.querySelector(".attn-more")).toBeNull();
  });
});
