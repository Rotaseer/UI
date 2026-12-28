import { describe, expect, it } from "vitest";
import { clockTime, onRotation, readableTimes, verdictAnswer, verdictLabel, verdictTone, rotationLabel } from "./format";
import type { Consumer, RotationPlan } from "./types";

const plan = (verdict: RotationPlan["verdict"], reasons: string[] = []): RotationPlan => ({
  verdict,
  reasons,
  maxStaleWindow: "",
  steps: [
    { order: 1, kind: "rotate_remote", target: { kind: "Credential", name: "k" }, command: "", reason: "", automatic: false },
    { order: 2, kind: "restart", target: { kind: "Deployment", name: "a" }, command: "", reason: "", automatic: true },
    { order: 3, kind: "retire", target: { kind: "Credential", name: "k" }, command: "", reason: "", automatic: false },
  ],
});

describe("verdict mapping", () => {
  it("uses sentence case labels and one tone per verdict", () => {
    expect(verdictLabel("SAFE")).toBe("Safe");
    expect(verdictLabel("NEEDS_STEPS")).toBe("Needs steps");
    expect(verdictLabel("BLOCKED")).toBe("Blocked");
    expect(verdictLabel("UNKNOWN")).toBe("Unknown");
    expect(verdictLabel("SOMETHING_NEW")).toBe("Unknown");
    expect(new Set(["SAFE", "NEEDS_STEPS", "BLOCKED", "UNKNOWN"].map(verdictTone)).size).toBe(4);
  });

  it("says in one line whether the credential can rotate", () => {
    expect(verdictAnswer(plan("SAFE"))).toBe("Ready to rotate. No consumer needs a sync or a restart.");
    expect(verdictAnswer(plan("NEEDS_STEPS"))).toBe("Ready to rotate with the 3 steps in the plan.");
    expect(verdictAnswer(plan("BLOCKED", ["Sync is failing."]))).toBe("Blocked. Sync is failing.");
    expect(verdictAnswer(plan("UNKNOWN"))).toBe("Not enough data yet.");
  });

  it("gives a short label for each rotation state", () => {
    expect(rotationLabel("VERIFIED")).toBe("Verified");
    expect(rotationLabel("CONSUMERS_PENDING")).toBe("Rolling out");
    expect(rotationLabel("SOMETHING_NEW")).toBe("Something new");
  });
});

describe("consumer behaviour", () => {
  const consumer = (patch: Partial<Consumer>): Consumer => ({ workload: { kind: "Deployment", namespace: "n", name: "w" }, mode: "env", reloadHint: "none", rolloutComplete: true, ...patch });

  it("tells what happens on rotation", () => {
    expect(onRotation(consumer({ mode: "subPath" })).tone).toBe("act");
    expect(onRotation(consumer({ reloadHint: "reloader" })).tone).toBe("ok");
    expect(onRotation(consumer({ workload: { kind: "Pod", name: "p" }, running: true })).tone).toBe("blocked");
    expect(onRotation(consumer({ workload: { kind: "Pod", name: "p" } })).text).toContain("has finished");
    expect(onRotation(consumer({ workload: { kind: "Job", name: "j" } })).tone).toBe("ok");
    expect(onRotation(consumer({ mode: "volume", reloadHint: "reloader" })).text).toContain("If Reloader runs");
    expect(onRotation(consumer({ mode: "imagePull" })).tone).toBe("ok");
    expect(onRotation(consumer({ mode: "csi" })).tone).toBe("blocked");
    expect(onRotation(consumer({ workload: { kind: "CronJob", name: "c" } })).text).toContain("next run");
    expect(onRotation(consumer({}), "Auto")).toMatchObject({ tone: "ok", text: expect.stringContaining("rollout is Auto") });
    expect(onRotation(consumer({}), "Manual").tone).toBe("act");
    expect(onRotation(consumer({ workload: { kind: "Pod", name: "p" }, running: true }), "Auto").tone).toBe("blocked");
  });
});

describe("helpers", () => {
  it("writes a 24 hour clock with seconds", () => {
    expect(clockTime(new Date(2026, 0, 2, 9, 5, 3).getTime())).toBe("09:05:03");
    expect(clockTime(new Date(2026, 0, 2, 23, 59, 0).getTime())).toBe("23:59:00");
  });

  it("removes raw timestamps from sentences", () => {
    expect(readableTimes("Updated at 2026-11-02T10:02:00Z.")).not.toContain("T10:02");
  });
});
