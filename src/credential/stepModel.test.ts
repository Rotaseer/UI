import { describe, expect, it } from "vitest";
import rawFixture from "../demo/fixture.json";
import type { Credential, Fixture, PlanStep, Rotation } from "../types";
import { buildStepViews, currentIndex, parseWindow, progress, tierFor, windowLeft } from "./stepModel";

const fixture = rawFixture as unknown as Fixture;
const credential = fixture.details["jywg7ybosv6rcfhh"];
const story = (id: string) => fixture.story.find((item) => item.id === id)!.rotation as Rotation;
const [put, sync, restart, retire] = ["put", "sync", "restart", "retire"].map(story);

function status(item: Credential, rotation: Rotation | null) {
  return buildStepViews(item, rotation).map((view) => `${view.step.kind}:${view.status}`);
}

function withSteps(kinds: string[], extra: Partial<PlanStep> = {}): Credential {
  return { ...credential, plan: { ...credential.plan, steps: kinds.map((kind, index) => ({ order: index + 1, kind, target: { kind: "Credential", name: "x" }, command: "", reason: "", automatic: false, ...extra })) } };
}

describe("step tiers", () => {
  it("maps every plan step kind to its control", () => {
    expect(["fix", "rotate_remote", "force_sync", "restart", "wait_propagation", "verify", "retire", "other"].map(tierFor))
      .toEqual(["edit", "cli-write", "sync", "restart", "timer", "verify", "retire", "other"]);
  });
});

describe("step status", () => {
  it("starts at the new value when no rotation was seen, and locks retire", () => {
    expect(status(credential, null)).toEqual(["rotate_remote:current", "force_sync:waiting", "force_sync:waiting", "restart:waiting", "verify:waiting", "verify:waiting", "retire:locked"]);
    const views = buildStepViews(credential, null);
    expect(views[6].blockers).toEqual(["No rotation seen yet."]);
    expect(currentIndex(views)).toBe(0);
  });

  it("makes the steps of one kind current together", () => {
    const rotationStarted = { ...put, bindings: put.bindings.map((item) => ({ ...item, status: "pending_sync" })) };
    expect(status(credential, rotationStarted).slice(0, 4)).toEqual(["rotate_remote:done", "force_sync:current", "force_sync:current", "restart:waiting"]);
  });

  it("moves on to the restart once both SyncedSecrets hold the new version", () => {
    const states = status(credential, sync);
    expect(states[0]).toBe("rotate_remote:done");
    expect(states[1]).toBe("force_sync:done");
    expect(states[2]).toBe("force_sync:done");
    expect(states[3]).toBe("restart:current");
    expect(states[6]).toBe("retire:locked");
    expect(progress(buildStepViews(credential, sync))).toEqual({ done: 4, total: 7 });
  });

  it("keeps the soak blockers on a verified rotation that cannot retire yet", () => {
    const views = buildStepViews(credential, restart);
    expect(views[6].status).toBe("locked");
    expect(views[6].blockers[0]).toContain("Soak time");
  });

  it("unlocks retire when the proof recommends it", () => {
    const views = buildStepViews(credential, retire);
    expect(views.slice(0, 6).every((view) => view.status === "done")).toBe(true);
    expect(views[6].status).toBe("current");
    expect(views[6].blockers).toEqual([]);
  });

  it("shows an automatic step without blocking the next one", () => {
    const auto = withSteps(["force_sync", "restart"]);
    auto.plan.steps[0].automatic = true;
    expect(status(auto, null)).toEqual(["force_sync:automatic", "restart:current"]);
  });

  it("treats fix, wait and an unknown kind", () => {
    expect(status(withSteps(["fix", "rotate_remote"]), null)).toEqual(["fix:current", "rotate_remote:waiting"]);
    expect(status(withSteps(["wait_propagation", "verify"]), null)).toEqual(["wait_propagation:current", "verify:waiting"]);
    expect(status(withSteps(["wait_propagation"]), { ...retire })).toEqual(["wait_propagation:done"]);
    expect(status(withSteps(["custom"]), null)).toEqual(["custom:current"]);
    expect(status(withSteps(["fix", "rotate_remote"]), put)).toEqual(["fix:current", "rotate_remote:done"]);
  });

  it("checks a verify step with no consumer proof by the rotation state", () => {
    expect(status(withSteps(["verify"]), retire)).toEqual(["verify:done"]);
    expect(status(withSteps(["verify"]), sync)).toEqual(["verify:current"]);
  });
});

describe("stale window", () => {
  it("reads durations", () => {
    expect(parseWindow("1h30m")).toBe(5400000);
    expect(parseWindow("45s")).toBe(45000);
    expect(parseWindow("soon")).toBe(0);
  });

  it("counts down from the latest update", () => {
    const window = { ...credential, plan: { ...credential.plan, maxStaleWindow: "1h" } };
    const at = new Date(Date.parse("2026-11-02T10:01:10Z") + 20 * 60000);
    expect(windowLeft(window, sync, at)).toBe(40 * 60000);
    expect(windowLeft(window, sync, new Date("2026-11-03T00:00:00Z"))).toBe(0);
    expect(windowLeft(window, null, at)).toBeNull();
  });
});
