import { useState } from "react";
import { StatusIcon } from "./icons";
import { ActionsPanel } from "./pages/scope/ActionsPanel";
import { Mark, RovingTabs, ScopeStrip, watchState, watchTone } from "./pages/scope/ScopeStatus";
import "./pages/scope/scope.css";
import type { Settings } from "./types";

export { watchState };

type ApiGroup = { state: string; groupVersion?: string; [resource: string]: unknown } | undefined;

// What the chart gives the controller by default. This is not read from the cluster.
export const CONTROLLER_RBAC: Array<{ resource: string; verbs: string; scope: string }> = [
  { resource: "Secrets", verbs: "get, create, update, patch", scope: "A Role in each listed namespace. No list or watch." },
  { resource: "Auth Secrets", verbs: "get", scope: "Its own namespace, for sources that name auth Secrets." },
  { resource: "Rotaseer resources", verbs: "get, list, watch, and update status", scope: "SecretSources, SyncedSecrets and ClusterSecretSources." },
  { resource: "Events", verbs: "create, patch", scope: "Synced, TargetNotOwned and RolloutDisabled." },
  { resource: "Workloads", verbs: "list, patch", scope: "Deployments, StatefulSets and DaemonSets, when the chart value controller.rollout.auto is on." },
  { resource: "ServiceAccount tokens", verbs: "create", scope: "Short lived tokens, when controller.serviceAccountTokens is on." },
];

const ROTASEER_KINDS = ["SecretSource", "ClusterSecretSource", "SyncedSecret"];
const ESO_KINDS = ["ExternalSecret", "SecretStore", "ClusterSecretStore", "ClusterExternalSecret", "PushSecret"];

export interface ApiRow { type: string; group: string; ok: boolean; note: string }

function groupRow(type: string, group: string, state: ApiGroup): ApiRow {
  if (!state || !state.groupVersion) return { type, group, ok: false, note: "Not found in the cluster" };
  const key = `${type.charAt(0).toLowerCase()}${type.slice(1)}s`;
  const listed = state[key];
  if (listed === false) return { type, group: state.groupVersion, ok: false, note: "Not served" };
  return { type, group: state.groupVersion, ok: state.state === "supported", note: state.state === "supported" ? "Listed" : state.state };
}

export function apiRows(settings: Settings): ApiRow[] {
  return settings.supportedResourceTypes.map((type) => {
    if (ROTASEER_KINDS.includes(type)) return groupRow(type, "rotaseer.io", settings.rotaseer);
    if (ESO_KINDS.includes(type)) return groupRow(type, "external-secrets.io", settings.eso);
    return { type, group: "core and apps", ok: true, note: "Listed" };
  });
}

const TABS = [
  { id: "server", label: "Server access" },
  { id: "rbac", label: "Controller RBAC" },
  { id: "namespaces", label: "Namespaces" },
  { id: "api", label: "API resources" },
  { id: "verification", label: "Verification" },
];

export function ScopePage({ settings }: { settings: Settings }) {
  const [tab, setTab] = useState("server");
  const rows = apiRows(settings);
  const panel = (id: string) => ({ id: `scope-panel-${id}`, role: "tabpanel" as const, "aria-labelledby": `scope-tab-${id}`, hidden: tab !== id, className: "scope-panel" });
  const watches = [
    settings.syncEventsWatch ? { name: "Rotaseer events", watch: settings.syncEventsWatch } : null,
    settings.eventsWatch ? { name: "ESO events", watch: settings.eventsWatch } : null,
  ].filter((item): item is { name: string; watch: NonNullable<Settings["eventsWatch"]> } => item !== null);

  return (
    <div className="scope-view app-view">
      <header className="page-head">
        <h1 tabIndex={-1}>Scope</h1>
        <p>What this server can see and what the controller can do.</p>
      </header>

      <ScopeStrip settings={settings} />
      <ActionsPanel />
      <RovingTabs tabs={TABS} active={tab} onChange={setTab} label="Scope views" prefix="scope" />

      <div {...panel("server")}>
        <table className="scope-table">
          <thead><tr><th scope="col">Access</th><th scope="col">Allowed</th><th scope="col">Detail</th></tr></thead>
          <tbody>
            <tr><td>Names, namespaces, conditions and version ids</td><td><Mark yes /></td><td>Of sources and SyncedSecrets.</td></tr>
            <tr><td>Workloads, pods and events</td><td><Mark yes /></td><td>To find consumers and grade them.</td></tr>
            <tr><td>ESO objects</td><td><Mark yes /></td><td>A read-only import view.</td></tr>
            <tr><td>Secret objects and values</td><td><Mark yes={settings.permissions.secretObjectsRequested} /></td><td>{settings.permissions.secretObjectsRequested ? "It requests Secret objects." : "Its ServiceAccount has no access to Secrets."}</td></tr>
            <tr><td>Auth material from sources</td><td><Mark yes={false} /></td><td>Never read.</td></tr>
            <tr>
              <td>Changes to the cluster</td>
              <td><Mark yes={settings.permissions.mutationsEnabled} /></td>
              <td>{settings.permissions.mutationsEnabled ? "Dashboard actions are on. Changes run as the signed-in person, after a dry run and a confirm. Its own ServiceAccount has no write verbs." : "Plans print commands for a human to run."}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div {...panel("rbac")}>
        <p className="scope-note">Default chart posture. These are the chart defaults for the controller, not live state read from the cluster. It never puts values, or hashes of values, in status, annotations, events or logs.</p>
        <table className="scope-table">
          <thead><tr><th scope="col">Resource</th><th scope="col">Verbs</th><th scope="col">Scope</th></tr></thead>
          <tbody>
            {CONTROLLER_RBAC.map((row) => <tr key={row.resource}><td>{row.resource}</td><td><code>{row.verbs}</code></td><td>{row.scope}</td></tr>)}
          </tbody>
        </table>
      </div>

      <div {...panel("namespaces")}>
        {settings.namespaces.length === 0 ? <p className="scope-note">No namespaces in scope.</p> : (
          <ul className="scope-chips plain" aria-label="Namespaces in scope">
            {settings.namespaces.map((ns) => <li key={ns} className="scope-chip"><StatusIcon tone="ok" /><code>{ns}</code></li>)}
          </ul>
        )}
      </div>

      <div {...panel("api")}>
        <table className="scope-table">
          <thead><tr><th scope="col">Resource</th><th scope="col">API group</th><th scope="col">Status</th></tr></thead>
          <tbody>
            {rows.map((row) => <tr key={row.type}><td><code>{row.type}</code></td><td>{row.group}</td><td><Mark yes={row.ok}>{row.note}</Mark></td></tr>)}
          </tbody>
        </table>
      </div>

      <div {...panel("verification")}>
        <table className="scope-table">
          <thead><tr><th scope="col">Check</th><th scope="col">State</th><th scope="col">Detail</th></tr></thead>
          <tbody>
            {watches.map(({ name, watch }) => <tr key={name}><td>{name}</td><td><Mark yes={watchTone(watch) === "ok"}>{watchState(watch)}</Mark></td><td>{watch.message}</td></tr>)}
            {settings.verification && (
              <tr><td>Verification</td><td><Mark yes={settings.verification.enabled}>{settings.verification.enabled ? "on" : "off"}{settings.verification.soak ? `, soak ${settings.verification.soak}` : ""}</Mark></td><td>{settings.verification.message}</td></tr>
            )}
          </tbody>
        </table>
        {watches.length === 0 && !settings.verification && <p className="scope-note">The server reported no verification settings.</p>}
      </div>
    </div>
  );
}
