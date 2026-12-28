import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { Mark, RovingTabs, ScopeStrip, scopeCards, watchState, watchTone } from "./ScopeStatus";
import rawFixture from "../../demo/fixture.json";
import type { Fixture, Settings } from "../../types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { settings } = rawFixture as unknown as Fixture;

function card(s: Settings, title: string) {
  return scopeCards(s).find((c) => c.title === title)!;
}

describe("scope cards", () => {
  it("has the six cards in order", () => {
    expect(scopeCards(settings).map((c) => c.title)).toEqual(["Mode", "Secret access", "Events watch", "Verification", "Storage", "AWS metadata"]);
  });

  it("shows no secret access and read-only mode", () => {
    const s: Settings = { ...settings, permissions: { mode: "read-only", secretObjectsRequested: false, mutationsEnabled: false } };
    expect(card(s, "Secret access")).toMatchObject({ value: "None", tone: "ok" });
    expect(card(s, "Mode").value).toBe("Read-only");
  });

  it("turns a part that is not connected into a warning", () => {
    const s: Settings = { ...settings, aws: { connected: false, message: "off" }, persistence: { mode: "memory", path: "" } };
    expect(card(s, "AWS metadata")).toMatchObject({ value: "Not connected", tone: "pending" });
    expect(card(s, "Storage")).toMatchObject({ value: "Memory", tone: "pending" });
    const ok: Settings = { ...settings, aws: { connected: true, message: "" }, persistence: { mode: "file", path: "/data" } };
    expect(card(ok, "AWS metadata").tone).toBe("ok");
    expect(card(ok, "Storage").tone).toBe("ok");
  });

  it("uses the worst watch for the events card", () => {
    const s: Settings = { ...settings, eventsWatch: { enabled: true, message: "", state: "watching" }, syncEventsWatch: { enabled: true, message: "", state: "unavailable" } };
    expect(card(s, "Events watch")).toMatchObject({ value: "unavailable", tone: "failed" });
  });

  it("reports verification soak time", () => {
    const s: Settings = { ...settings, verification: { enabled: true, message: "", soak: "24h" } };
    expect(card(s, "Verification")).toMatchObject({ value: "On", detail: "Soak time 24h.", tone: "ok" });
  });

  it("maps watch states", () => {
    expect(watchState({ enabled: true, message: "", state: "polling" })).toBe("polling, the watch is down");
    expect(watchTone({ enabled: true, message: "", state: "polling" })).toBe("pending");
    expect(watchTone({ enabled: false, message: "", state: "" })).toBe("pending");
  });
});

describe("scope strip and marks", () => {
  it("renders one list item per card with a state class", () => {
    const host = document.createElement("div");
    const root = createRoot(host);
    act(() => root.render(<><ScopeStrip settings={settings} /><Mark yes /><Mark yes={false}>Never</Mark></>));
    expect(host.querySelectorAll('[role="listitem"].status-card')).toHaveLength(6);
    expect(host.querySelectorAll(".mark-yes")).toHaveLength(1);
    expect(host.querySelector(".mark-no")!.textContent).toBe("Never");
    act(() => root.unmount());
  });
});

describe("roving tabs", () => {
  it("wraps around with arrows and keeps one tab stop", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const tabs = [{ id: "a", label: "A" }, { id: "b", label: "B" }];
    let active = "a";
    const render = () => act(() => root.render(<RovingTabs tabs={tabs} active={active} onChange={(id) => { active = id; render(); }} label="T" prefix="t" />));
    render();
    const buttons = () => [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    act(() => { buttons()[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })); });
    expect(active).toBe("b");
    expect(buttons().map((b) => b.tabIndex)).toEqual([-1, 0]);
    expect(document.activeElement).toBe(buttons()[1]);
    act(() => { buttons()[1].dispatchEvent(new KeyboardEvent("keydown", { key: "x", bubbles: true })); });
    expect(active).toBe("b");
    act(() => root.unmount());
    host.remove();
  });
});
