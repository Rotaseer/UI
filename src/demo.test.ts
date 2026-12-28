import { describe, expect, it } from "vitest";
import rawFixture from "./demo/fixture.json";
import { clampStep, loadFixture, shiftTimestamps, storyCredential, storyOffset, withStoryBindings, withStorySecrets } from "./demo";
import { podFacts } from "./pages/overview/attention";
import type { Fixture } from "./types";

const raw = rawFixture as unknown as Fixture;

describe("demo timestamp shift", () => {
  it("moves full timestamps and timestamps inside sentences", () => {
    const shifted = shiftTimestamps({ at: "2026-11-02T10:00:00Z", text: "Secret updated at 2026-11-02T10:02:00Z.", n: 3 }, 90 * 60_000);
    expect(shifted).toEqual({ at: "2026-11-02T11:30:00Z", text: "Secret updated at 2026-11-02T11:32:00Z.", n: 3 });
  });

  it("moves day resolution values by whole days only", () => {
    expect(shiftTimestamps("2026-11-02T00:00:00Z", 26 * 3_600_000)).toBe("2026-11-03T00:00:00Z");
  });

  it("puts the last story step at the current minute", () => {
    const now = Date.parse("2027-03-15T08:42:31Z");
    const fixture = loadFixture(now);
    const last = fixture.story[fixture.story.length - 1];
    expect(last.at).toBe("2027-03-15T08:42:00Z");
    expect(storyOffset(raw, now) % 60_000).toBe(0);
  });

  it("keeps the gaps between story steps", () => {
    const fixture = loadFixture(Date.parse("2027-03-15T08:42:00Z"));
    const gaps = (story: Fixture["story"]) => story.slice(1).map((step, index) => Date.parse(step.at) - Date.parse(story[index].at));
    expect(gaps(fixture.story)).toEqual(gaps(raw.story));
    expect(fixture.story[1].rotation?.t0).toBe(fixture.story[1].at);
  });

  it("leaves no original timestamp behind", () => {
    const text = JSON.stringify(loadFixture(Date.parse("2030-01-01T12:00:00Z")));
    expect(text).not.toMatch(/2026-1[01]-\d\dT/);
  });
});

describe("story navigation", () => {
  it("stays inside the story", () => {
    expect(clampStep(-1, 5)).toBe(0);
    expect(clampStep(2, 5)).toBe(2);
    expect(clampStep(9, 5)).toBe(4);
  });

  it("starts with a plan and ends with retire recommended", () => {
    const { story } = raw;
    expect(story).toHaveLength(5);
    expect(story[0].rotation).toBeNull();
    expect(story.slice(1).every((step) => step.rotation?.credentialId === step.credentialId)).toBe(true);
    expect(story[4].rotation?.retire.recommended).toBe(true);
  });
});

describe("story secrets", () => {
  it("swaps in the two orders-db rows of each step", () => {
    const step = raw.story[2];
    const rows = withStorySecrets(raw.secrets, step.secrets);
    expect(rows).toHaveLength(raw.secrets.length);
    const held = rows.filter((row) => row.name === "orders-db").map((row) => row.syncedVersions[0].version.slice(0, 8));
    expect(held).toEqual(["7f3c9a2e", "7f3c9a2e"]);
    expect(withStorySecrets(raw.secrets, undefined)).toBe(raw.secrets);
    expect(raw.story.every((item) => item.secrets?.length === 2)).toBe(true);
  });
});

describe("story credential", () => {
  const fixture = rawFixture as unknown as Fixture;
  const orders = fixture.details[fixture.story[0].credentialId];
  const versions = (step: number) => storyCredential(orders, fixture.story[step]).bindings.map((binding) => binding.syncedVersion?.slice(0, 8));

  it("moves the SyncedSecrets to the versions of the step", () => {
    expect(versions(0)).toEqual(["2c81e5f0", "2c81e5f0"]);
    expect(versions(2)).toEqual(["7f3c9a2e", "7f3c9a2e"]);
    expect(versions(4)).toEqual(["7f3c9a2e", "7f3c9a2e"]);
    expect(storyCredential(orders, fixture.story[4]).bindings[0].previousVersion?.slice(0, 8)).toBe("2c81e5f0");
  });

  it("gives the Overview the same pods on an old value as the credential page", () => {
    // At step 3 the new value is synced and two consumers still run the old one.
    expect(podFacts(storyCredential(orders, fixture.story[2])).old).toBe(2);
    expect(podFacts(orders).old).toBe(0);
  });

  it("leaves other credentials and steps without secrets alone", () => {
    const other = Object.values(fixture.details).find((item) => item.id !== orders.id)!;
    expect(storyCredential(other, fixture.story[2])).toBe(other);
    expect(storyCredential(orders, undefined)).toBe(orders);
    expect(withStoryBindings(orders, undefined)).toBe(orders);
    expect(withStoryBindings(orders, [])).toBe(orders);
  });
});
