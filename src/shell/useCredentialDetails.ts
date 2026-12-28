import { useEffect, useMemo, useState } from "react";
import { ApiError, fetchAll, getJSON } from "../api";
import type { Credential, CredentialSummary } from "../types";

// The list pages show pods, rollout and Sync targets for each credential. Those live in the
// credential detail, so this loads them next to the inventory, all in one paged request.

const PARALLEL = 6;

export interface Details {
  details: Record<string, Credential>;
  // True once every credential asked for has its detail, so a count made from it is whole.
  complete: boolean;
}

export function idsToLoad(credentials: CredentialSummary[] | undefined): string[] {
  return (credentials ?? []).filter((item) => item.bindingCount > 0).map((item) => item.id);
}

// A server older than the details route answers it as an unknown or invalid credential id.
function noDetailsRoute(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 400);
}

async function oneByOne(ids: string[], signal: AbortSignal, found: Record<string, Credential>, progress: () => void): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < ids.length && !signal.aborted) {
      const id = ids[next++];
      try {
        found[id] = (await getJSON<{ credential: Credential }>(`/api/v1/credentials/${encodeURIComponent(id)}`, signal)).credential;
      } catch { /* a missing detail leaves the row without pod data and the set incomplete */ }
      progress();
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, ids.length) }, worker));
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
    const publish = () => {
      if (controller.signal.aborted) return;
      setState((previous) => ({ details: { ...previous.details, ...found }, complete: ids.every((id) => id in found) }));
    };
    void (async () => {
      try {
        for (const credential of await fetchAll<Credential>("/api/v1/credentials/details", controller.signal)) found[credential.id] = credential;
      } catch (error) {
        if (controller.signal.aborted) return;
        if (noDetailsRoute(error)) await oneByOne(ids, controller.signal, found, publish);
      }
      publish();
    })();
    return () => controller.abort();
  }, [idsKey, refreshKey, enabled, credentials === undefined]);

  return state;
}
