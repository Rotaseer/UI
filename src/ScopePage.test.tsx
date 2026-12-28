import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { ScopePage } from "./ScopePage";
import rawFixture from "./demo/fixture.json";
import type { Fixture, Settings } from "./types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { settings } = rawFixture as unknown as Fixture;

function render(s: Settings): string {
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() => root.render(<ScopePage settings={s} />));
  const text = host.textContent ?? "";
  act(() => root.unmount());
  return text;
}

describe("scope page", () => {
  it("says the server changes nothing when actions are off", () => {
    const text = render({ ...settings, permissions: { mode: "read-only", secretObjectsRequested: false, mutationsEnabled: false } });
    expect(text).toContain("It changes nothing.");
    expect(text).toContain("Mode: read-only.");
  });

  it("says changes run as the signed-in person when actions are on", () => {
    const text = render({ ...settings, permissions: { mode: "actions", secretObjectsRequested: false, mutationsEnabled: true } });
    expect(text).toContain("Changes run as the signed-in person");
    expect(text).not.toContain("It changes nothing.");
    expect(text).toContain("Mode: dashboard actions.");
  });
});
