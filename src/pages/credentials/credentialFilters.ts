import { verdictLabel } from "../../format";
import { canonicalProvider, providerName } from "../../inventory";
import type { Credential, CredentialSummary } from "../../types";
import { matchesPods, matchesState, type PodFacts } from "../overview/attention";

// Count filters for the credential list, like the side filters of an Argo CD application list.
// One value per group. Each count tells how many rows a click would show.

export type FilterGroup = "verdict" | "provider" | "source" | "namespace" | "rollout" | "origin" | "state" | "pods";

export interface CredentialFilters {
  query: string;
  verdict: string;
  provider: string;
  source: string;
  namespace: string;
  rollout: string;
  origin: string;
  state: string;
  pods: string;
  starred: boolean;
}

export const NO_CREDENTIAL_FILTERS: CredentialFilters = { query: "", verdict: "", provider: "", source: "", namespace: "", rollout: "", origin: "", state: "", pods: "", starred: false };

export interface FilterContext {
  details?: Record<string, Credential>;
  facts?: Record<string, PodFacts>;
  starred?: Set<string>;
}

export function rolloutsOf(detail: Credential | undefined): string[] {
  if (!detail) return [];
  return [...new Set(detail.bindings.map((binding) => binding.rollout).filter((value): value is string => Boolean(value)))];
}

function matchesQuery(item: CredentialSummary, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [item.displayName, item.key.storeRef, item.key.region, item.key.location ?? "", item.origin === "eso" ? "eso import" : "", ...item.namespaces].join(" ").toLowerCase().includes(needle);
}

const TESTS: Record<FilterGroup, (item: CredentialSummary, value: string, context: FilterContext) => boolean> = {
  verdict: (item, value) => item.verdict === value,
  provider: (item, value) => canonicalProvider(item.key.provider) === value,
  source: (item, value) => item.key.storeRef === value,
  namespace: (item, value) => item.namespaces.includes(value),
  rollout: (item, value, context) => rolloutsOf(context.details?.[item.id]).includes(value),
  origin: (item, value) => (item.origin ?? "rotaseer") === value,
  state: (item, value) => matchesState(item, value),
  pods: (item, value, context) => matchesPods(context.facts?.[item.id], value),
};

const GROUPS = Object.keys(TESTS) as FilterGroup[];

// Rows that pass every filter. A group can be left out, to count what a click in that group would show.
export function filterCredentialList(items: CredentialSummary[], filters: CredentialFilters, context: FilterContext = {}, skip?: FilterGroup): CredentialSummary[] {
  return items.filter((item) => {
    if (!matchesQuery(item, filters.query)) return false;
    if (filters.starred && !context.starred?.has(item.id)) return false;
    return GROUPS.every((group) => group === skip || !filters[group] || TESTS[group](item, filters[group], context));
  });
}

// Credentials can share a name, for example orders-db read through two sources. The source then tells them apart.
export function credentialLabels(items: CredentialSummary[]): Record<string, string> {
  const seen = new Map<string, number>();
  for (const item of items) seen.set(item.displayName, (seen.get(item.displayName) ?? 0) + 1);
  return Object.fromEntries(items.map((item) => [item.id, (seen.get(item.displayName) ?? 0) > 1 ? `${item.displayName} (${sourceLabel(item.key.storeRef)})` : item.displayName]));
}

export interface FacetOption { value: string; label: string; count: number }

const VERDICT_ORDER = ["BLOCKED", "UNKNOWN", "NEEDS_STEPS", "SAFE"];

const sourceLabel = (storeRef: string) => storeRef.split("/").slice(1).join("/") || storeRef;

// Two sources can share a path, for example a SecretSource and an ESO SecretStore. The kind then tells them apart.
function sourceOptions(options: FacetOption[]): FacetOption[] {
  return options.map((option) => (options.filter((other) => other.label === option.label).length > 1 ? { ...option, label: `${option.value.split("/")[0]} ${option.label}` } : option));
}

export function facetOptions(items: CredentialSummary[], filters: CredentialFilters, context: FilterContext, group: FilterGroup): FacetOption[] {
  const rows = filterCredentialList(items, filters, context, group);
  const count = (value: string) => rows.filter((item) => TESTS[group](item, value, context)).length;
  const all = (values: string[], label: (value: string) => string) => [...new Set(values)].map((value) => ({ value, label: label(value), count: count(value) }));
  const byLabel = (a: FacetOption, b: FacetOption) => a.label.localeCompare(b.label);
  switch (group) {
    case "verdict": return VERDICT_ORDER.map((value) => ({ value, label: verdictLabel(value), count: count(value) }));
    case "provider": return all(items.map((item) => canonicalProvider(item.key.provider)), providerName).sort(byLabel);
    case "source": return sourceOptions(all(items.map((item) => item.key.storeRef), sourceLabel)).sort(byLabel);
    case "namespace": return all(items.flatMap((item) => item.namespaces), (value) => value).sort(byLabel);
    case "rollout": return ["Auto", "Manual"].map((value) => ({ value, label: value, count: count(value) }));
    case "origin": return [{ value: "rotaseer", label: "Rotaseer", count: count("rotaseer") }, { value: "eso", label: "Imported from ESO", count: count("eso") }];
    case "state": return [{ value: "inflight", label: "Rotation in flight", count: count("inflight") }, { value: "retire", label: "Retire ready", count: count("retire") }];
    case "pods": return [{ value: "old", label: "Pods on an old value", count: count("old") }];
  }
}

export function isFiltered(filters: CredentialFilters): boolean {
  return JSON.stringify(filters) !== JSON.stringify(NO_CREDENTIAL_FILTERS);
}
