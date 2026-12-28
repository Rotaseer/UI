import { providerName, type SecretCounts, type SecretFacets } from "../../inventory";
import type { SecretFilters } from "../../route";
import { FacetGroup, FilterSidebar } from "../../shell/ListKit";

interface Props {
  facets: SecretFacets;
  counts: SecretCounts;
  filters: SecretFilters;
  provider: string;
  providers: string[];
  onFilters: (patch: Partial<SecretFilters>) => void;
  onProvider: (provider: string) => void;
}

// One choice per group. A second click on the same box clears it.
export function SecretFilterSidebar({ facets, counts, filters, provider, providers, onFilters, onProvider }: Props) {
  return (
    <FilterSidebar>
      <FacetGroup title="Health" name="ready" selected={filters.ready} onPick={(ready) => onFilters({ ready })} options={[
        { value: "ready", label: "In sync", count: counts.ready.ready },
        { value: "failing", label: "Failing", count: counts.ready.failing },
        { value: "unknown", label: "Not reported yet", count: counts.ready.unknown },
      ]} />
      <FacetGroup title="Source" name="source" selected={filters.source} onPick={(source) => onFilters({ source })} options={facets.sources.map((item) => ({ value: item.id, label: item.label, count: counts.sources[item.id] ?? 0 }))} />
      <FacetGroup title="Namespace" name="namespace" selected={filters.namespace} onPick={(namespace) => onFilters({ namespace })} options={facets.namespaces.map((value) => ({ value, label: value, count: counts.namespaces[value] ?? 0 }))} />
      <FacetGroup title="Rollout" name="rollout" selected={filters.rollout} onPick={(rollout) => onFilters({ rollout })} options={["Auto", "Manual"].map((value) => ({ value, label: value, count: counts.rollouts[value] ?? 0 }))} />
      <FacetGroup title="Provider" name="provider" selected={provider} onPick={onProvider} options={providers.map((value) => ({ value, label: providerName(value), count: counts.providers[value] ?? 0 }))} />
    </FilterSidebar>
  );
}
