import type { Credential } from "../types";
import "./credential.css";

export interface ManagedObject {
  object: string;
  owner: string;
}

const OWNERS: Record<string, string> = { argocd: "Argo CD", "argo cd": "Argo CD", argo: "Argo CD", flux: "Flux", fluxcd: "Flux", helm: "Helm" };

function ownerName(raw: string): string {
  return OWNERS[raw.trim().toLowerCase()] ?? raw.trim();
}

/**
 * Bound objects that a GitOps tool owns. The API may send a managedBy text on
 * a binding or on its object reference. Nothing is guessed from labels here.
 */
export function managedObjects(credential: Credential): ManagedObject[] {
  const found: ManagedObject[] = [];
  for (const binding of credential.bindings) {
    const raw = (binding as { managedBy?: string }).managedBy ?? (binding.externalSecret as { managedBy?: string }).managedBy;
    if (!raw) continue;
    const ref = binding.externalSecret;
    found.push({ object: `${ref.kind || "ExternalSecret"} ${ref.namespace ? `${ref.namespace}/` : ""}${ref.name}`, owner: ownerName(raw) });
  }
  return found;
}

// Shown above the tabs. A GitOps tool puts the object back on its next sync, so the dashboard only offers a diff.
export function GitOpsBanner({ credential }: { credential: Credential }) {
  const objects = managedObjects(credential);
  if (objects.length === 0) return null;
  const owners = [...new Set(objects.map((item) => item.owner))];
  return (
    <aside className="gitops-banner" role="note" aria-label="Managed by GitOps">
      <strong>Managed by {owners.join(" and ")}. Change it in Git.</strong>
      <span>
        {objects.length === 1 ? <code>{objects[0].object}</code> : <>{objects.length} objects</>} will be put back on the next sync. Edits here show a diff and cannot be confirmed.
      </span>
    </aside>
  );
}
