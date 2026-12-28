import { describe, expect, it } from "vitest";
import { loadFixture } from "../../demo";
import { attentionRows, attentionTiles, matchesPods, matchesState, podFacts, podFactsById } from "./attention";

const fixture = loadFixture(Date.parse("2026-01-01T00:00:00Z"));
const input = { credentials: fixture.credentials, secrets: fixture.secrets, sources: fixture.sources, facts: podFactsById(fixture.details) };

describe("attentionTiles", () => {
  const tiles = attentionTiles(input);
  const tile = (id: string) => tiles.find((item) => item.id === id)!;

  it("counts blocked credentials like the verdict filter does", () => {
    expect(tile("blocked").count).toBe(fixture.credentials.filter((item) => item.verdict === "BLOCKED").length);
    expect(tile("blocked").href).toBe("#/credentials?verdict=BLOCKED");
  });

  it("counts failing syncs from the secrets", () => {
    expect(tile("failing").count).toBe(fixture.secrets.filter((item) => item.ready === "False").length);
    expect(tile("failing").href).toBe("#/secrets?ready=failing");
  });

  it("says how many pods run the new value", () => {
    const old = tile("oldpods");
    expect(old.href).toBe("#/credentials?pods=old");
    const facts = Object.values(input.facts);
    const tracked = facts.reduce((sum, item) => sum + item.tracked, 0);
    const current = facts.reduce((sum, item) => sum + item.current, 0);
    expect(old.count).toBe(facts.reduce((sum, item) => sum + item.old, 0));
    if (tracked) expect(old.detail).toBe(`${current} of ${tracked} pods run the new value`);
  });

  it("waits for pod data instead of showing zero", () => {
    const loading = attentionTiles({ ...input, facts: undefined }).find((item) => item.id === "oldpods")!;
    expect(loading.count).toBeNull();
  });

  it("has an in flight and a retire tile that link to filters", () => {
    const credentials = [{ ...fixture.credentials[0], rotationState: "STALLED" }, { ...fixture.credentials[1], rotationState: "RETIRE_READY" }];
    const next = attentionTiles({ ...input, credentials });
    expect(next.find((item) => item.id === "inflight")).toMatchObject({ count: 1, tone: "failed", href: "#/credentials?state=inflight" });
    expect(next.find((item) => item.id === "retire")).toMatchObject({ count: 1, href: "#/credentials?state=retire" });
  });
});

describe("filters", () => {
  it("matches rotation states", () => {
    expect(matchesState({ rotationState: "CONSUMERS_PENDING" }, "inflight")).toBe(true);
    expect(matchesState({ rotationState: "RETIRE_READY" }, "inflight")).toBe(false);
    expect(matchesState({ rotationState: "RETIRE_READY" }, "retire")).toBe(true);
    expect(matchesState({}, "")).toBe(true);
  });

  it("matches credentials with old pods", () => {
    expect(matchesPods({ tracked: 3, current: 1, old: 2 }, "old")).toBe(true);
    expect(matchesPods({ tracked: 3, current: 3, old: 0 }, "old")).toBe(false);
    expect(matchesPods(undefined, "old")).toBe(false);
    expect(matchesPods(undefined, "")).toBe(true);
  });

  it("counts pods by value age", () => {
    const detail = Object.values(fixture.details)[0];
    const facts = podFacts(detail);
    expect(facts.current + facts.old).toBe(facts.tracked);
  });
});

describe("attentionRows", () => {
  it("lists failing objects first and links to them", () => {
    const rows = attentionRows(input);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0].tone).toBe("failed");
    expect(rows.some((row) => row.kind === "source" && row.source?.name === "ledger-keyvault")).toBe(true);
    expect(rows.find((row) => row.kind === "secret")?.href).toMatch(/^#\/secrets\//);
  });

  it("does not repeat a blocked credential whose secret already fails", () => {
    const rows = attentionRows(input);
    const ledger = fixture.credentials.find((item) => item.displayName === "ledger-signing-key")!;
    const secretRow = rows.find((row) => row.key === "secret:ledger/ledger-signing-key");
    if (ledger.reason?.includes("ledger/ledger-signing-key")) {
      expect(secretRow).toBeDefined();
      expect(rows.some((row) => row.credentialId === ledger.id)).toBe(false);
    }
  });

  it("returns every row, past the twelve the Overview shows at first", () => {
    const failing = Array.from({ length: 16 }, (_, index) => ({ ...input.secrets[0], name: `load-${index}`, ready: "False", reason: "SyncFailed" }));
    expect(attentionRows({ ...input, secrets: failing }).length).toBeGreaterThanOrEqual(16);
  });
});
