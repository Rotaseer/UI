import { useContext, useEffect, useState } from "react";
import { ActionRunnerContext, type EditableManifest } from "../actions";
import { useActionMode } from "../actions/useActionMode";

export type ManifestState =
  | { step: "off" }
  | { step: "loading" }
  | { step: "ready"; manifest?: string; managed?: string; outcome: EditableManifest["outcome"] };

// Reads the manifest of one object when actions run, so a page can show it and tell if Argo CD, Flux or Helm owns it.
// With actions off or signed out it stays idle and the page shows the kubectl command instead.
// The server edits only these kinds, and only in a namespace. A ClusterSecretSource has none, so nothing is asked.
export const MANIFEST_KINDS = ["SyncedSecret", "SecretSource"];

export function useManifest(kind: string, namespace: string, name: string): ManifestState {
  const { enabled: live } = useActionMode();
  const enabled = live && MANIFEST_KINDS.includes(kind) && namespace !== "";
  const runner = useContext(ActionRunnerContext);
  const [state, setState] = useState<ManifestState>({ step: enabled ? "loading" : "off" });
  useEffect(() => {
    if (!enabled) {
      setState({ step: "off" });
      return;
    }
    let live = true;
    setState({ step: "loading" });
    runner.manifest(kind, namespace, name).then((result) => {
      if (live) setState({ step: "ready", manifest: result.manifest, managed: result.managed, outcome: result.outcome });
    }).catch(() => {
      if (live) setState({ step: "ready", outcome: "failed" });
    });
    return () => { live = false; };
  }, [enabled, kind, namespace, name, runner]);
  return state;
}
