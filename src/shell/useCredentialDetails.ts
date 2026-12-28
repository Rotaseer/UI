import { useEffect, useMemo, useState } from "react";
import { getJSON } from "../api";
import type { Credential, CredentialSummary } from "../types";

// The list pages show pods, rollout and Sync targets for each credential. Those live in the
// credential detail, so this loads them next to the inventory, a few at a time.

export const DETAIL_LIMIT = 40;
const PARALLEL = 6;

export interface Details {
  details: Record<string, Credential>;
  // True once every credential asked for has an answer, so a count made from it is whole.
  complete: boolean;
}

export function idsToLoad(credentials: CredentialSummary[] | undefined): string[] {
  return (credentials ?? []).filter((item) => item.bindingCount > 0).slice(0, DETAIL_LIMIT).map((item) => item.id);
}

export function useCredentialDetails(credentials: CredentialSummary[] | undefined, enabled: boolean, refreshKey?: number): Details {
  const ids = useMemo(() => idsToLoad(credentials), [credentials]);
  const idsKey = ids.join(",");
  const [state, setState] = useState<Details>({ details: {}, complete: false });

  useEffect(() => {
    if (!enabled || credentials === undefined) return;
    if (ids.length === 0) {
      setState({ details: {}, complete: true });
      return;
    }
    const controller = new AbortController();
    const found: Record<string, Credential> = {};
    let answered = 0;
    let next = 0;
    const finish = () => {
      answered += 1;
      if (controller.signal.aborted) return;
      setState((previous) => ({ details: { ...previous.details, ...found }, complete: answered >= ids.length }));
    };
    const worker = async () => {
      while (next < ids.length && !controller.signal.aborted) {
        const id = ids[next++];
        try {
          found[id] = (await getJSON<{ credential: Credential }>(`/api/v1/credentials/${encodeURIComponent(id)}`, controller.signal)).credential;
        } catch { /* a missing detail leaves the row without pod data */ }
        finish();
      }
    };
    for (let index = 0; index < Math.min(PARALLEL, ids.length); index += 1) void worker();
    return () => controller.abort();
  }, [idsKey, refreshKey, enabled, credentials === undefined]);

  return state;
}
