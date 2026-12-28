import { describe, expect, it } from "vitest";
import type { SecretSummary } from "../../types";
import { EMPTY_TEXT, calloutFor, healthLabel, rolloutText, secretTone, syncLabel } from "./secretText";

const base: SecretSummary = {
  namespace: "checkout", name: "orders-db", source: { kind: "ClusterSecretSource", name: "demo" }, sourceProvider: "fake", target: "orders-db", keyCount: 1,
  dataFromCount: 0, remoteKeys: ["orders-db"], refreshInterval: "1h", rollout: "Auto", ready: "True", reason: "Synced",
  syncedVersions: [{ key: "orders-db", version: "2" }],
};

describe("secret text", () => {
  it("explains TargetNotOwned without claiming a last value", () => {
    const callout = calloutFor({ ...base, ready: "False", reason: "TargetNotOwned" })!;
    expect(callout.tone).toBe("failed");
    expect(callout.title).toContain("not managed by Rotaseer");
    expect(callout.text).toContain("already exists");
    expect(callout.text).not.toContain("last value");
    expect(callout.command).toBe("kubectl get secret orders-db -n checkout -o jsonpath={.metadata.ownerReferences}");
  });

  it("gives RolloutDisabled its own text", () => {
    const callout = calloutFor({ ...base, reason: "RolloutDisabled" })!;
    expect(callout.title).toContain("Rollout is turned off");
    expect(callout.text).toContain("Restart the workloads by hand");
  });

  it("says nothing for a healthy secret and handles failing and unreported ones", () => {
    expect(calloutFor(base)).toBeNull();
    expect(calloutFor({ ...base, ready: "False", reason: "Unauthorized" })!.title).toBe("Sync failed: unauthorized.");
    expect(calloutFor({ ...base, ready: "Unknown", reason: undefined })!.tone).toBe("idle");
  });

  it("labels health and sync, with Not synced yet for no versions", () => {
    expect(healthLabel(base)).toBe("Healthy");
    expect(syncLabel(base)).toBe("Synced");
    expect(syncLabel({ ...base, syncedVersions: [] })).toBe("Not synced yet");
    expect(syncLabel({ ...base, ready: "False" })).toBe("Sync failed");
    expect(healthLabel({ ...base, ready: "Unknown" })).toBe("Not reported yet");
    expect(secretTone({ ...base, ready: "False" })).toBe("failed");
    expect(secretTone({ ...base, ready: "Unknown" })).toBe("idle");
  });

  it("describes both rollout modes and keeps the empty states short", () => {
    expect(rolloutText("Auto")).toMatch(/^Auto\./);
    expect(rolloutText("Manual")).toMatch(/^Manual\./);
    for (const text of Object.values(EMPTY_TEXT)) expect(text.length).toBeLessThan(120);
  });
});
