import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SessionContext, type Me } from "../actions";
import rawFixture from "../demo/fixture.json";
import type { Credential, Fixture, Rotation } from "../types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const fixture = rawFixture as unknown as Fixture;
const credential = fixture.details["jywg7ybosv6rcfhh"];
const rotationOf = (id: string) => fixture.story.find((item) => item.id === id)!.rotation as Rotation;
const now = new Date("2026-11-02T10:05:00Z");
const LIVE: Me = { actions: true, signedIn: true, user: "ana@example.com", csrf: "t" };
const OFF: Me = { actions: false, signedIn: false };
const OUT: Me = { actions: true, signedIn: false };
const SIM: Me = { actions: true, signedIn: true, user: "demo@rotaseer.example", csrf: "demo", simulated: true };
import { RotateStepper, retireCommandFor, useNewVersionSeen } from "./RotateStepper";

describe("rotate stepper", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    act(() => root.unmount());
    container.remove();
  });
  function mount(me: Me, rotation: Rotation | null, onPoll?: () => void, item: Credential = credential) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    draw(me, rotation, onPoll, item);
  }
  function draw(me: Me, rotation: Rotation | null, onPoll?: () => void, item: Credential = credential) {
    act(() => root.render(<SessionContext.Provider value={me}><RotateStepper credential={item} rotation={rotation} now={now} onPoll={onPoll} /></SessionContext.Provider>));
  }
  const statuses = () => [...container.querySelectorAll(".stepper-step")].map((row) => [...row.classList].find((name) => name.startsWith("status-"))?.slice(7));

  it("makes the write step a CLI block with the prefilled put command and no value field", () => {
    mount(OFF, null);
    const first = container.querySelector(".stepper-step.status-current")!;
    expect(first.textContent).toContain("rotaseer put --source ClusterSecretSource/aws-prod -f new-value.json prod/orders-db");
    expect(first.textContent).toContain("Waiting for syncedVersion to change");
    expect(container.querySelectorAll("input, textarea")).toHaveLength(0);
  });

  it("advances without a reload when the polled credential shows the change", () => {
    mount(LIVE, null);
    expect(statuses()[0]).toBe("current");
    expect(statuses()[1]).toBe("waiting");
    draw(LIVE, rotationOf("put"));
    expect(statuses().slice(0, 3)).toEqual(["done", "current", "current"]);
    draw(LIVE, rotationOf("sync"));
    expect(statuses().slice(0, 4)).toEqual(["done", "done", "done", "current"]);
    expect(container.querySelector(".stepper-step.status-current")!.textContent).toContain("kubectl rollout restart deployment/invoice-worker -n billing");
  });

  it("shows Sync and Restart buttons in every mode, with the CLI beside them", () => {
    for (const me of [LIVE, OFF, OUT, SIM]) {
      mount(me, rotationOf("put"));
      expect([...container.querySelectorAll(".stepper-step.status-current button")].some((button) => button.textContent === "Sync now")).toBe(true);
      expect(container.textContent).toContain("kubectl annotate syncedsecret orders-db -n billing");
      act(() => root.unmount());
      container.remove();
    }
    mount(LIVE, rotationOf("put"));
  });

  it("locks retire with the blockers and the soak time", () => {
    mount(LIVE, rotationOf("restart"));
    const lock = container.querySelector(".stepper-step.status-locked")!;
    expect(lock.textContent).toContain("Soak time not reached. 23h 58m left.");
    expect(lock.querySelector(".cli")).toBeNull();
  });

  it("unlocks retire when the proof allows it and says it can be undone", () => {
    mount(LIVE, rotationOf("retire"));
    const current = container.querySelector(".stepper-step.status-current")!;
    expect(current.textContent).toContain("--remove-from-version-id 2c81e5f0-9a3b-4d27-8c64-1e0f7b9d2a55");
    expect(current.textContent).toContain("does not delete it");
  });

  it("polls every 2 seconds and stops when the rotation is verified", () => {
    const poll = vi.fn();
    mount(LIVE, rotationOf("sync"), poll);
    act(() => { vi.advanceTimersByTime(6100); });
    expect(poll).toHaveBeenCalledTimes(3);
    expect(container.textContent).toContain("Watching the cluster");
    draw(LIVE, rotationOf("restart"), poll);
    poll.mockClear();
    act(() => { vi.advanceTimersByTime(6100); });
    expect(poll).not.toHaveBeenCalled();
  });

  it("does not poll without a callback", () => {
    mount(LIVE, null);
    expect(container.textContent).not.toContain("Watching the cluster");
  });

  it("shows the progress count", () => {
    mount(LIVE, rotationOf("sync"));
    expect(container.querySelector(".stepper-count")?.textContent).toContain("4 of 7 steps done");
  });

  it("fills the retire command only when the old version is known", () => {
    expect(retireCommandFor("x <old-version-id>", "v1")).toBe("x v1");
    expect(retireCommandFor("x <old-version-id>", "")).toBe("x <old-version-id>");
  });

  it("marks automatic steps and offers the command only as a fallback", () => {
    const item = { ...credential, plan: { ...credential.plan, steps: credential.plan.steps.map((step) => (step.kind === "restart" ? { ...step, automatic: true } : step)) } };
    mount(LIVE, null, undefined, item);
    expect(container.querySelector(".stepper-step.status-automatic")?.textContent).toContain("Only if it did not happen");
  });
});

function Probe({ item, rotation, out }: { item: Credential; rotation: Rotation | null; out: boolean[] }) {
  out.push(useNewVersionSeen(item, rotation));
  return null;
}

describe("new version watcher", () => {
  it("turns true when a version appears that the page did not know", () => {
    const out: boolean[] = [];
    const host = document.createElement("div");
    const tree = createRoot(host);
    act(() => tree.render(<Probe item={credential} rotation={null} out={out} />));
    const changed = { ...credential, bindings: credential.bindings.map((binding) => ({ ...binding, syncedVersion: "new-version" })) };
    act(() => tree.render(<Probe item={changed} rotation={null} out={out} />));
    expect(out[0]).toBe(false);
    expect(out[out.length - 1]).toBe(true);
    act(() => tree.unmount());
  });
});
