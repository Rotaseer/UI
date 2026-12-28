import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import rawFixture from "../demo/fixture.json";
import type { Fixture, Rotation } from "../types";
import { HistoryTab, historyEvents } from "./HistoryTab";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const fixture = rawFixture as unknown as Fixture;
const credential = fixture.details["jywg7ybosv6rcfhh"];
const rotation = fixture.story.find((item) => item.id === "sync")!.rotation as Rotation;
const now = new Date("2026-11-02T10:05:00Z");

const node = (globalThis as unknown as { process: { cwd(): string; getBuiltinModule(name: string): { readFileSync(path: string, encoding: string): string } } }).process;
const read = (path: string) => node.getBuiltinModule("node:fs").readFileSync(`${node.cwd()}/src/${path}`, "utf8");

describe("history", () => {
  let container: HTMLDivElement | undefined;
  let root: Root | undefined;
  afterEach(() => {
    if (root) act(() => root!.unmount());
    container?.remove();
    root = undefined;
  });
  function render(rotationValue: Rotation | null, item = credential) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root!.render(<HistoryTab credential={item} rotation={rotationValue} now={now} />));
  }

  it("lists T0, Updated events and syncs, newest first", () => {
    const events = historyEvents(credential, rotation);
    expect(events.some((event) => event.kind === "rotation")).toBe(true);
    expect(events.filter((event) => event.kind === "updated")).toHaveLength(2);
    const times = events.map((event) => Date.parse(event.at));
    expect([...times].sort((a, b) => b - a)).toEqual(times);
  });

  it("renders a table with the rollback hint and the put command", () => {
    render(rotation);
    expect(container!.querySelectorAll(".history-table tbody tr").length).toBeGreaterThan(2);
    expect(container!.textContent).toContain("Put the old value back with rotaseer put");
    expect(container!.textContent).toContain("rotaseer put --source ClusterSecretSource/aws-prod -f new-value.json prod/orders-db");
    expect(container!.textContent).not.toMatch(/--value|=\s*secret/);
  });

  it("has an empty state when nothing happened", () => {
    render(null, { ...credential, bindings: credential.bindings.map((binding) => ({ ...binding, syncedAt: undefined, syncedVersion: undefined, previousVersion: undefined })) });
    expect(container!.querySelector(".empty")?.textContent).toContain("Nothing recorded yet");
  });

  it("keeps the console color on the hint inside the roll back command", () => {
    const style = document.createElement("style");
    style.textContent = ["actions/actions.css", "credential/credential.css"].map(read).join("\n");
    document.head.append(style);
    render(rotation);
    const hint = container!.querySelector(".history-rollback .cli-why")!;
    expect(getComputedStyle(hint).color).toBe("var(--console-muted)");
    expect(getComputedStyle(container!.querySelector(".history-rollback > p")!).color).toBe("var(--graphite)");
    style.remove();
  });

  it("says ESO has no versions", () => {
    render(null, fixture.details["o2kjqtlz7cfgpnf4"]);
    expect(container!.textContent).toContain("ESO does not report versions");
  });
});
