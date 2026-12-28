import { authLabel, readyBucket, readyState, scopeLabel, sortSources, sourceTitle } from "../../inventory";
import { sourceId } from "../../route";
import type { ObjectRef, SourceSummary } from "../../types";

export type StatusFilter = "" | "ready" | "failing" | "unknown";

export interface SourceFilters {
  query: string;
  provider: string;
  scope: string;
  status: StatusFilter;
  auth: string;
}

export const NO_SOURCE_FILTERS: SourceFilters = { query: "", provider: "", scope: "", status: "", auth: "" };

export const authKey = (source: SourceSummary) => source.authMethod || "none";
export const scopeKey = (source: SourceSummary) => (source.kind === "ClusterSecretSource" ? "cluster" : "namespace");

export function filterSources(items: SourceSummary[], filters: SourceFilters): SourceSummary[] {
  const needle = filters.query.trim().toLowerCase();
  return sortSources(items).filter((source) => {
    if (filters.provider && source.provider !== filters.provider) return false;
    if (filters.scope && scopeKey(source) !== filters.scope) return false;
    if (filters.status && readyBucket(source.ready) !== filters.status) return false;
    if (filters.auth && authKey(source) !== filters.auth) return false;
    if (!needle) return true;
    return [sourceTitle(source), source.kind, source.provider, source.location ?? "", source.mount ?? "", authLabel(source.authMethod)].join(" ").toLowerCase().includes(needle);
  });
}

export interface Facet {
  value: string;
  label: string;
  count: number;
}

export interface SourceFacets {
  provider: Facet[];
  scope: Facet[];
  auth: Facet[];
}

function tally(items: SourceSummary[], key: (source: SourceSummary) => string, label: (value: string) => string): Facet[] {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return [...counts].map(([value, count]) => ({ value, label: label(value), count })).sort((a, b) => a.label.localeCompare(b.label));
}

export function sourceFacets(items: SourceSummary[]): SourceFacets {
  return {
    provider: tally(items, (source) => source.provider, (value) => value),
    scope: tally(items, scopeKey, (value) => (value === "cluster" ? "Cluster" : "Namespace")),
    auth: tally(items, authKey, (value) => (value === "none" ? "None" : authLabel(value))),
  };
}

export interface SourceCounts {
  total: number;
  ready: number;
  failing: number;
  unknown: number;
}

export function sourceCounts(items: SourceSummary[]): SourceCounts {
  const counts = { total: items.length, ready: 0, failing: 0, unknown: 0 };
  for (const item of items) counts[readyBucket(item.ready)] += 1;
  return counts;
}

export function sourceTone(source: SourceSummary): string {
  return readyState(source.ready, source.reason).tone;
}

// The tile colors come from the verdict tone classes.
export function tileTone(source: SourceSummary): string {
  const tone = sourceTone(source);
  return tone === "ok" ? "safe" : tone === "failed" ? "blocked" : "unknown";
}

export function scopeText(source: ObjectRef): string {
  return source.namespace ? `${scopeLabel(source.kind)} ${source.namespace}` : scopeLabel(source.kind);
}

export function sourceKey(source: ObjectRef): string {
  return sourceId(source);
}
