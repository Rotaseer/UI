import { describe, expect, it } from "vitest";
import { loadFixture } from "../../demo";
import { podFactsById } from "../overview/attention";
import { NO_CREDENTIAL_FILTERS, facetOptions, filterCredentialList, isFiltered, rolloutsOf } from "./credentialFilters";

const fixture = loadFixture(Date.parse("2026-01-01T00:00:00Z"));
const items = fixture.credentials;
const context = { details: fixture.details, facts: podFactsById(fixture.details), starred: new Set<string>() };

describe("credential filters", () => {
  it("returns everything with no filter", () => {
    expect(filterCredentialList(items, NO_CREDENTIAL_FILTERS, context)).toHaveLength(items.length);
    expect(isFiltered(NO_CREDENTIAL_FILTERS)).toBe(false);
  });

  it("filters by verdict, origin and search", () => {
    expect(filterCredentialList(items, { ...NO_CREDENTIAL_FILTERS, verdict: "BLOCKED" }, context).every((item) => item.verdict === "BLOCKED")).toBe(true);
    expect(filterCredentialList(items, { ...NO_CREDENTIAL_FILTERS, origin: "eso" }, context).map((item) => item.origin)).toEqual(["eso"]);
    expect(filterCredentialList(items, { ...NO_CREDENTIAL_FILTERS, query: "ORDERS" }, context).map((item) => item.displayName)).toEqual(["prod/orders-db"]);
  });

  it("filters by rotation state and by old pods", () => {
    const flagged = items.map((item, index) => (index === 0 ? { ...item, rotationState: "STALLED" } : item));
    expect(filterCredentialList(flagged, { ...NO_CREDENTIAL_FILTERS, state: "inflight" }, context)).toHaveLength(1);
    const old = filterCredentialList(items, { ...NO_CREDENTIAL_FILTERS, pods: "old" }, context);
    expect(old.every((item) => (context.facts[item.id]?.old ?? 0) > 0)).toBe(true);
  });

  it("filters by rollout from the bindings", () => {
    const auto = filterCredentialList(items, { ...NO_CREDENTIAL_FILTERS, rollout: "Auto" }, context);
    expect(auto.length).toBeGreaterThan(0);
    for (const item of auto) expect(rolloutsOf(fixture.details[item.id])).toContain("Auto");
    expect(filterCredentialList(items, { ...NO_CREDENTIAL_FILTERS, rollout: "Auto" }, { facts: context.facts })).toHaveLength(0);
  });

  it("keeps only starred credentials", () => {
    const starred = new Set([items[2].id]);
    expect(filterCredentialList(items, { ...NO_CREDENTIAL_FILTERS, starred: true }, { ...context, starred }).map((item) => item.id)).toEqual([items[2].id]);
  });

  it("counts a facet with the other filters applied but not its own", () => {
    const filters = { ...NO_CREDENTIAL_FILTERS, verdict: "BLOCKED" };
    const verdicts = facetOptions(items, filters, context, "verdict");
    expect(verdicts.map((option) => option.value)).toEqual(["BLOCKED", "UNKNOWN", "NEEDS_STEPS", "SAFE"]);
    expect(verdicts.reduce((sum, option) => sum + option.count, 0)).toBe(items.length);
    const providers = facetOptions(items, filters, context, "provider");
    expect(providers.reduce((sum, option) => sum + option.count, 0)).toBe(items.filter((item) => item.verdict === "BLOCKED").length);
    expect(facetOptions(items, filters, context, "origin").find((option) => option.value === "eso")!.count).toBe(0);
  });

  it("lists namespaces, sources and providers once each", () => {
    const namespaces = facetOptions(items, NO_CREDENTIAL_FILTERS, context, "namespace");
    expect(new Set(namespaces.map((option) => option.value)).size).toBe(namespaces.length);
    expect(facetOptions(items, NO_CREDENTIAL_FILTERS, context, "source").every((option) => option.count > 0)).toBe(true);
  });
});
