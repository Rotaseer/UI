import { afterEach, describe, expect, it, vi } from "vitest";
import { nowDate, nowMs, resetClock, setClock } from "./clock";

describe("clock", () => {
  afterEach(() => {
    resetClock();
    vi.useRealTimers();
  });

  it("reads the wall clock until it is moved", () => {
    vi.useFakeTimers({ now: Date.parse("2026-12-28T14:00:00Z") });
    expect(nowMs()).toBe(Date.parse("2026-12-28T14:00:00Z"));
  });

  it("runs on from where it was set", () => {
    vi.useFakeTimers({ now: Date.parse("2026-12-28T14:00:00Z") });
    setClock(Date.parse("2026-11-02T09:55:00Z"));
    expect(nowDate().toISOString()).toBe("2026-11-02T09:55:00.000Z");
    vi.advanceTimersByTime(90_000);
    expect(nowDate().toISOString()).toBe("2026-11-02T09:56:30.000Z");
    resetClock();
    expect(nowMs()).toBe(Date.parse("2026-12-28T14:01:30Z"));
  });
});
