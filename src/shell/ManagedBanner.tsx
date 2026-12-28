import "./shell.css";

// Shown when Argo CD, Flux or Helm owns the object. The dashboard shows a diff and refuses to confirm.
export function ManagedBanner({ owner, object }: { owner?: string; object: string }) {
  if (!owner) return null;
  return (
    <aside className="managed-banner" role="note" aria-label="Managed by GitOps">
      <strong>Managed by {owner}. Change it in Git.</strong>
      <span><code>{object}</code> is put back on the next sync. An edit here shows a diff and cannot be confirmed.</span>
    </aside>
  );
}
