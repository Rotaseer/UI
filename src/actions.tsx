import { createContext, useContext, useEffect, useState } from "react";
import { Icon } from "./icons";

// Dashboard actions. The server runs every change as the signed in person, so
// their Kubernetes RBAC decides. Each button first asks for a dry run and shows
// what would change. Nothing is applied before the person confirms.

export interface Me {
  actions: boolean;
  signedIn: boolean;
  user?: string;
  groups?: string[];
  csrf?: string;
}

export interface ActionRequest {
  action: "sync" | "restart" | "apply";
  kind: string;
  namespace: string;
  name: string;
  manifest?: string;
  resourceVersion?: string;
  takeOver?: boolean;
}

export interface ActionResult {
  outcome: "allowed" | "applied" | "unchanged" | "conflict" | "forbidden" | "not_found" | "invalid" | "failed" | "unauthenticated";
  dryRun: boolean;
  change: string;
  diff?: string;
  resourceVersion?: string;
  managed?: string;
}

export interface EditableManifest {
  outcome: ActionResult["outcome"];
  manifest?: string;
  resourceVersion?: string;
  managed?: string;
}

const NO_ACTIONS: Me = { actions: false, signedIn: false };

export const SessionContext = createContext<Me>(NO_ACTIONS);

export async function fetchMe(signal?: AbortSignal): Promise<Me> {
  try {
    const response = await fetch("/api/v1/me", { headers: { Accept: "application/json" }, cache: "no-store", credentials: "same-origin", signal });
    if (!response.ok) return NO_ACTIONS;
    return (await response.json()) as Me;
  } catch {
    return NO_ACTIONS;
  }
}

export async function runAction(request: ActionRequest, dryRun: boolean, csrf: string): Promise<ActionResult> {
  const response = await fetch("/api/v1/actions", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", Accept: "application/json", "X-Rotaseer-Csrf": csrf },
    body: JSON.stringify({ ...request, dryRun }),
  });
  if (response.status === 401) return { outcome: "unauthenticated", dryRun, change: "" };
  try {
    return (await response.json()) as ActionResult;
  } catch {
    return { outcome: "failed", dryRun, change: "" };
  }
}

export async function fetchManifest(kind: string, namespace: string, name: string): Promise<EditableManifest> {
  const query = new URLSearchParams({ kind, namespace, name });
  try {
    const response = await fetch(`/api/v1/manifest?${query}`, { headers: { Accept: "application/json" }, cache: "no-store", credentials: "same-origin" });
    if (response.status === 401) return { outcome: "unauthenticated" };
    return (await response.json()) as EditableManifest;
  } catch {
    return { outcome: "failed" };
  }
}

export function useMe(enabled: boolean): Me {
  const [me, setMe] = useState<Me>(NO_ACTIONS);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    fetchMe(controller.signal).then(setMe);
    return () => controller.abort();
  }, [enabled]);
  return me;
}

export function SessionChip() {
  const me = useContext(SessionContext);
  if (!me.actions) return null;
  if (!me.signedIn) return <a className="button small sign-in" href="/auth/login" title="Sign in"><Icon name="signIn" /><span className="nav-label">Sign in</span></a>;
  const signOut = async () => {
    await fetch("/auth/logout", { method: "POST", credentials: "same-origin", headers: { "X-Rotaseer-Csrf": me.csrf ?? "" } });
    window.location.reload();
  };
  return (
    <span className="session-chip">
      <span className="session-avatar" aria-hidden="true" title={me.user}>{(me.user ?? "?").charAt(0).toUpperCase()}</span>
      <span className="session-user" title={me.groups?.length ? `Groups: ${me.groups.join(", ")}` : undefined}>{me.user}</span>
      <button type="button" className="button small" onClick={signOut}>Sign out</button>
    </span>
  );
}

const OUTCOME_TEXT: Record<ActionResult["outcome"], string> = {
  allowed: "Your access allows this.",
  applied: "Applied.",
  unchanged: "This changes nothing.",
  conflict: "Someone else changed or owns this. Nothing changed.",
  forbidden: "Your Kubernetes access does not allow this. Nothing changed.",
  not_found: "The object is gone. Nothing changed.",
  invalid: "The server refused the request. Nothing changed.",
  failed: "The Kubernetes API did not answer. Nothing changed.",
  unauthenticated: "Your session ended. Sign in again.",
};

type Phase = { step: "idle" } | { step: "checking" } | { step: "confirm"; result: ActionResult } | { step: "applying" } | { step: "done"; result: ActionResult };

// Set by a page that follows operations. A confirmed sync or restart then
// hands over to the operation panel instead of showing a line of text.
export const TrackContext = createContext<((request: ActionRequest, user: string) => void) | null>(null);

export function ActionButton({ request, label, onApplied }: { request: ActionRequest; label: string; onApplied?: (request: ActionRequest) => void }) {
  const me = useContext(SessionContext);
  const track = useContext(TrackContext);
  const [phase, setPhase] = useState<Phase>({ step: "idle" });
  if (!me.actions) return null;
  if (!me.signedIn) return <a className="button small" href="/auth/login">Sign in to {label.toLowerCase()}</a>;
  const csrf = me.csrf ?? "";

  const check = async () => {
    setPhase({ step: "checking" });
    setPhase({ step: "confirm", result: await runAction(request, true, csrf) });
  };
  const apply = async () => {
    setPhase({ step: "applying" });
    const result = await runAction(request, false, csrf);
    const follow = onApplied ?? (track ? (applied: ActionRequest) => track(applied, me.user ?? "") : null);
    if (result.outcome === "applied" && follow) {
      setPhase({ step: "idle" });
      follow(request);
      return;
    }
    setPhase({ step: "done", result });
  };
  const busy = phase.step === "checking" || phase.step === "applying";

  return (
    <div className="action">
      {(phase.step === "idle" || phase.step === "done" || busy) && (
        <button type="button" className="button small" onClick={check} disabled={busy} aria-disabled={busy}>
          {phase.step === "checking" ? "Checking" : phase.step === "applying" ? "Applying" : label}
        </button>
      )}
      {phase.step === "confirm" && (
        <div className="action-confirm" role="alertdialog" aria-label={`Confirm ${label.toLowerCase()}`}>
          <p><strong>{phase.result.change || label}</strong></p>
          <p className={phase.result.outcome === "allowed" ? "action-ok" : "action-no"}>{OUTCOME_TEXT[phase.result.outcome]}</p>
          <p className="sub">Runs as {me.user}.</p>
          <div className="action-buttons">
            {phase.result.outcome === "allowed" && <button type="button" className="button small primary" onClick={apply}>Confirm</button>}
            <button type="button" className="button small" onClick={() => setPhase({ step: "idle" })}>Cancel</button>
          </div>
        </div>
      )}
      {phase.step === "done" && (
        <p role="status" className={phase.result.outcome === "applied" ? "action-ok" : "action-no"}>{OUTCOME_TEXT[phase.result.outcome]}</p>
      )}
    </div>
  );
}

export const RESTARTABLE = ["Deployment", "StatefulSet", "DaemonSet"];

const NAME = /^[a-z0-9]([-a-z0-9.]*[a-z0-9])?$/;

export function templateFor(kind: string, namespace: string, name: string): string {
  const head = `apiVersion: rotaseer.io/v1alpha1\nkind: ${kind}\nmetadata:\n  name: ${name || "NAME"}\n  namespace: ${namespace}\n`;
  if (kind === "SecretSource") {
    return head + "spec:\n  provider:\n    aws:\n      region: eu-west-1\n      auth:\n        serviceAccount:\n          name: SERVICE_ACCOUNT\n";
  }
  return head + "spec:\n  sourceRef:\n    kind: SecretSource\n    name: SOURCE\n  refreshInterval: 1h\n  data:\n    - secretKey: KEY\n      remoteRef:\n        key: REMOTE_KEY\n";
}

type EditPhase =
  | { step: "closed" }
  | { step: "loading" }
  | { step: "editing"; error?: string }
  | { step: "checking" }
  | { step: "confirm"; result: ActionResult }
  | { step: "applying" }
  | { step: "done"; result: ActionResult };

/**
 * Edit or create a SyncedSecret or SecretSource. Every change is a server-side
 * dry run first and shows the diff. Confirm applies exactly that, and fails
 * if the object changed in between.
 */
export function EditButton({ kind, namespace, name, namespaces }: { kind: "SyncedSecret" | "SecretSource"; namespace?: string; name?: string; namespaces?: string[] }) {
  const me = useContext(SessionContext);
  const creating = !name;
  const [phase, setPhase] = useState<EditPhase>({ step: "closed" });
  const [text, setText] = useState("");
  const [targetNs, setTargetNs] = useState(namespace ?? namespaces?.[0] ?? "");
  const [targetName, setTargetName] = useState(name ?? "");
  const [takeOver, setTakeOver] = useState(false);
  const label = creating ? `New ${kind}` : `Edit ${kind}`;
  if (!me.actions) return null;
  if (!me.signedIn) return <a className="button small" href="/auth/login">Sign in to {creating ? "create" : "edit"}</a>;
  const csrf = me.csrf ?? "";

  // A new object starts from the template. It follows the namespace and name
  // fields until the person edits the text.
  const retarget = (ns: string, objectName: string) => {
    if (text === templateFor(kind, targetNs, targetName)) setText(templateFor(kind, ns, objectName));
    setTargetNs(ns);
    setTargetName(objectName);
  };
  const open = async () => {
    setTakeOver(false);
    if (creating) {
      const ns = namespace ?? namespaces?.[0] ?? "";
      setTargetNs(ns);
      setTargetName("");
      setText(templateFor(kind, ns, ""));
      setPhase({ step: "editing" });
      return;
    }
    setPhase({ step: "loading" });
    const found = await fetchManifest(kind, namespace ?? "", name ?? "");
    if (found.outcome !== "allowed" || !found.manifest) {
      setPhase({ step: "done", result: { outcome: found.outcome === "allowed" ? "failed" : found.outcome, dryRun: true, change: "" } });
      return;
    }
    setText(found.manifest);
    setPhase({ step: "editing" });
  };
  const request = (): ActionRequest => ({ action: "apply", kind, namespace: targetNs, name: targetName, manifest: text, ...(takeOver ? { takeOver } : {}) });
  const check = async (force = takeOver) => {
    setTakeOver(force);
    if (!NAME.test(targetName) || !targetNs) {
      setPhase({ step: "editing", error: "Give a valid name and namespace." });
      return;
    }
    setPhase({ step: "checking" });
    setPhase({ step: "confirm", result: await runAction({ ...request(), takeOver: force || undefined }, true, csrf) });
  };
  const apply = async (resourceVersion: string) => {
    setPhase({ step: "applying" });
    setPhase({ step: "done", result: await runAction({ ...request(), resourceVersion }, false, csrf) });
  };

  if (phase.step === "closed") return <button type="button" className="button small" onClick={open}>{label}</button>;
  if (phase.step === "loading") return <button type="button" className="button small" disabled aria-disabled>Loading</button>;
  if (phase.step === "done") {
    return (
      <div className="action">
        <p role="status" className={phase.result.outcome === "applied" ? "action-ok" : "action-no"}>{OUTCOME_TEXT[phase.result.outcome]} {phase.result.change}</p>
        <button type="button" className="button small" onClick={() => setPhase({ step: "closed" })}>Close</button>
      </div>
    );
  }
  const busy = phase.step === "checking" || phase.step === "applying";
  return (
    <div className="editor" role="group" aria-label={label}>
      {creating && (
        <div className="editor-target">
          <label>Namespace{" "}
            <select name="namespace" value={targetNs} onChange={(e) => retarget(e.target.value, targetName)} disabled={phase.step !== "editing"}>
              {(namespaces ?? []).map((ns) => <option key={ns} value={ns}>{ns}</option>)}
            </select>
          </label>
          <label>Name <input name="name" value={targetName} onChange={(e) => retarget(targetNs, e.target.value.trim())} disabled={phase.step !== "editing"} /></label>
        </div>
      )}
      <textarea className="editor-text" aria-label="Manifest" spellCheck={false} value={text} rows={Math.min(30, text.split("\n").length + 2)}
        onChange={(e) => setText(e.target.value)} readOnly={phase.step !== "editing"} />
      {phase.step === "editing" && phase.error && <p className="action-no">{phase.error}</p>}
      {phase.step === "confirm" && (
        <div className="action-confirm" role="alertdialog" aria-label={`Confirm ${label.toLowerCase()}`}>
          <p><strong>{phase.result.change || label}</strong></p>
          <p className={phase.result.outcome === "allowed" ? "action-ok" : "action-no"}>{OUTCOME_TEXT[phase.result.outcome]}</p>
          {phase.result.managed && <p className="action-no">{phase.result.managed} manages this object and will put it back on its next sync. Change it in Git instead.</p>}
          {phase.result.diff && <pre className="diff" aria-label="Diff">{phase.result.diff.split("\n").filter(Boolean).map((line, i) => (
            <span key={i} className={line.startsWith("+ ") ? "diff-add" : line.startsWith("- ") ? "diff-del" : undefined}>{line}{"\n"}</span>
          ))}</pre>}
          <p className="sub">Runs as {me.user}.</p>
        </div>
      )}
      <div className="action-buttons">
        {phase.step === "confirm" && phase.result.outcome === "allowed" && !phase.result.managed && (
          <button type="button" className="button small primary" onClick={() => apply(phase.result.resourceVersion ?? "")}>Confirm</button>
        )}
        {phase.step === "confirm" && phase.result.outcome === "conflict" && !phase.result.managed && /conflict with/.test(phase.result.diff ?? "") && (
          <button type="button" className="button small" onClick={() => check(true)}>Take over these fields</button>
        )}
        {phase.step === "confirm" && <button type="button" className="button small" onClick={() => { setTakeOver(false); setPhase({ step: "editing" }); }}>Back to edit</button>}
        {(phase.step === "editing" || busy) && (
          <button type="button" className="button small" onClick={() => check()} disabled={busy} aria-disabled={busy}>{phase.step === "checking" ? "Checking" : phase.step === "applying" ? "Applying" : "Check change"}</button>
        )}
        <button type="button" className="button small" onClick={() => setPhase({ step: "closed" })} disabled={busy}>Cancel</button>
      </div>
    </div>
  );
}
