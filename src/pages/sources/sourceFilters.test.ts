import { describe, expect, it } from "vitest";
import { NO_SOURCE_FILTERS, filterSources, sourceCounts, sourceFacets, tileTone } from "./sourceFilters";
import type { SourceSummary } from "../../types";

const make = (patch: Partial<SourceSummary>): SourceSummary => ({ kind: "SecretSource", namespace: "a", name: "one", provider: "aws", location: "eu-west-1", ready: "True", reason: "Reachable", authMethod: "workloadIdentity", syncedSecretCount: 1, ...patch });

const items = [
  make({ name: "one" }),
  make({ name: "two", provider: "vault", ready: "False", reason: "AuthFailed", authMethod: "kubernetes", location: "https://vault.example" }),
  make({ kind: "ClusterSecretSource", namespace: undefined, name: "wide", provider: "azure", ready: "", reason: "", authMethod: undefined }),
];

describe("source filters", () => {
  it("returns everything sorted by provider with no filters", () => {
    expect(filterSources(items, NO_SOURCE_FILTERS).map((item) => item.name)).toEqual(["one", "wide", "two"]);
  });

  it("filters by provider, scope, status and auth", () => {
    expect(filterSources(items, { ...NO_SOURCE_FILTERS, provider: "vault" }).map((item) => item.name)).toEqual(["two"]);
    expect(filterSources(items, { ...NO_SOURCE_FILTERS, scope: "cluster" }).map((item) => item.name)).toEqual(["wide"]);
    expect(filterSources(items, { ...NO_SOURCE_FILTERS, status: "failing" }).map((item) => item.name)).toEqual(["two"]);
    expect(filterSources(items, { ...NO_SOURCE_FILTERS, status: "unknown" }).map((item) => item.name)).toEqual(["wide"]);
    expect(filterSources(items, { ...NO_SOURCE_FILTERS, auth: "none" }).map((item) => item.name)).toEqual(["wide"]);
  });

  it("searches name, location and auth label", () => {
    expect(filterSources(items, { ...NO_SOURCE_FILTERS, query: "vault.example" }).map((item) => item.name)).toEqual(["two"]);
    expect(filterSources(items, { ...NO_SOURCE_FILTERS, query: "WORKLOAD" }).map((item) => item.name)).toEqual(["one"]);
    expect(filterSources(items, { ...NO_SOURCE_FILTERS, query: "nothing" })).toEqual([]);
  });

  it("counts facets and statuses", () => {
    const facets = sourceFacets(items);
    expect(facets.provider.map((facet) => `${facet.value}:${facet.count}`)).toEqual(["aws:1", "azure:1", "vault:1"]);
    expect(facets.scope.map((facet) => facet.label)).toEqual(["Cluster", "Namespace"]);
    expect(facets.auth.map((facet) => facet.value)).toContain("none");
    expect(sourceCounts(items)).toEqual({ total: 3, ready: 1, failing: 1, unknown: 1 });
  });

  it("maps health to a tile tone", () => {
    expect(items.map(tileTone)).toEqual(["safe", "blocked", "unknown"]);
  });
});
