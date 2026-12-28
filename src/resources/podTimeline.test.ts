import { describe, expect, it } from "vitest";
import { EVENTS_NOTE, podTimeline } from "./podTimeline";
import type { Pod } from "../types";

const pod = (patch: Partial<Pod> = {}): Pod => ({ name: "api-1", phase: "Running", ready: true, restarts: 0, startedAt: "2026-11-02T10:00:00Z", ...patch });
const ids = (entries: ReturnType<typeof podTimeline>) => entries.map((entry) => entry.id);

describe("pod timeline", () => {
  it("says a pod that started after the sync read the new value", () => {
    const entries = podTimeline({ pod: pod(), consumer: { mode: "env", reloadHint: "none", rolloutComplete: true }, syncedAt: "2026-11-02T09:00:00Z" });
    expect(ids(entries)).toEqual(["synced", "started", "adopted"]);
    expect(entries[2].tone).toBe("ok");
  });

  it("says a pod that started before the sync is on an older value, in time order", () => {
    const entries = podTimeline({ pod: pod({ startedAt: "2026-11-02T06:00:00Z" }), syncedAt: "2026-11-02T09:00:00Z" });
    expect(ids(entries)).toEqual(["started", "synced", "older"]);
    expect(entries[2]).toMatchObject({ tone: "pending", title: "Still runs an older value" });
  });

  it("does not claim a value age for a file that follows the Secret", () => {
    const entries = podTimeline({ pod: pod(), consumer: { mode: "volume", reloadHint: "hot", rolloutComplete: true }, syncedAt: "2026-11-02T09:00:00Z" });
    expect(ids(entries)).toContain("file");
    expect(ids(entries)).not.toContain("adopted");
    expect(ids(entries)).not.toContain("older");
  });

  it("lists restarts and what the pod waits for, last", () => {
    const entries = podTimeline({ pod: pod({ ready: false, restarts: 3, reason: "CrashLoopBackOff" }) });
    expect(ids(entries)).toEqual(["started", "restarts", "waiting"]);
    expect(entries[1].title).toBe("Restarted 3 times");
    expect(entries[2].tone).toBe("failed");
  });

  it("handles a pod that has not started", () => {
    const entries = podTimeline({ pod: pod({ startedAt: undefined, ready: false, phase: "Pending", reason: "ContainerCreating" }), syncedAt: "2026-11-02T09:00:00Z" });
    expect(ids(entries)).toEqual(["synced", "not-started", "waiting"]);
    expect(entries[1].detail).toBe("Waiting: ContainerCreating");
  });

  it("keeps a note that events are not read", () => {
    expect(EVENTS_NOTE).toMatch(/events are not read/);
  });
});
