import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import rawFixture from "../demo/fixture.json";
import type { Fixture, Rotation } from "../types";
import { VersionStrip, versionModel } from "./VersionStrip";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const fixture = rawFixture as unknown as Fixture;
const credential = fixture.details["jywg7ybosv6rcfhh"];
const eso = fixture.details["o2kjqtlz7cfgpnf4"];
const rotationOf = (id: string) => fixture.story.find((item) => item.id === id)!.rotation as Rotation;
const now = new Date("2026-11-02T10:05:00Z");

describe("version model", () => {
  it("has a current version and no new one without a rotation", () => {
    const model = versionModel(credential, null);
    expect(model.cards.map((card) => card.role)).toEqual(["current"]);
    expect(model.cards[0].bindings).toBe(2);
  });

  it("shows current and new while a rotation is pending, with who holds each", () => {
    const model = versionModel(credential, rotationOf("put"));
    expect(model.cards.map((card) => card.role)).toEqual(["current", "new"]);
    expect(model.cards[1].bindings).toBe(0);
    expect(model.cards[0].bindings).toBe(2);
  });

  it("moves the old version to previous once every SyncedSecret holds the new one", () => {
    const model = versionModel(credential, rotationOf("retire"));
    expect(model.cards.map((card) => card.role)).toEqual(["previous", "current"]);
    expect(model.cards[1].version).toBe(rotationOf("retire").newVersion);
  });

  it("tracks nothing for an ESO credential", () => {
    expect(versionModel(eso, null).tracked).toBe(false);
  });
});

describe("version strip", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });
  function render(item = credential, rotation: Rotation | null = null) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<VersionStrip credential={item} rotation={rotation} now={now} />));
  }

  it("names the holders and keeps the full version in a title", () => {
    render(credential, rotationOf("put"));
    const text = container.textContent ?? "";
    expect(text).toContain("Current");
    expect(text).toContain("Held by 2 of 2 SyncedSecrets, 2 of 2 workloads");
    expect(text).toContain("Not synced anywhere yet");
    expect(container.querySelector(".version-new code")?.getAttribute("title")).toBe(rotationOf("put").newVersion);
  });

  it("says versions are not tracked for ESO", () => {
    render(eso);
    expect(container.textContent).toContain("Versions are not tracked for ESO credentials");
  });

  it("says when nothing is recorded", () => {
    render({ ...credential, bindings: credential.bindings.map((binding) => ({ ...binding, syncedVersion: undefined })) });
    expect(container.textContent).toContain("No version recorded yet");
  });
});
