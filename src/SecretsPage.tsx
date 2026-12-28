import { SecretList } from "./pages/secrets/SecretList";
import type { SecretFilters } from "./route";
import type { SecretSummary } from "./types";

export { SecretDetail } from "./pages/secrets/SecretDetail";
export { rolloutText } from "./pages/secrets/secretText";

interface ListProps {
  secrets: SecretSummary[];
  filters: SecretFilters;
  now: Date;
  namespaces?: string[];
}

// Kept as a thin entry point: App.tsx imports SecretsPage and SecretDetail from here.
export function SecretsPage(props: ListProps) {
  return <SecretList {...props} />;
}
