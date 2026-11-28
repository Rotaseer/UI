import { createContext, useContext, useEffect, useState } from "react";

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
  action: "sync" | "restart";
  kind: string;
  namespace: string;
  name: string;
}

export interface ActionResult {
  outcome: "allowed" | "applied" | "forbidden" | "not_found" | "invalid" | "failed" | "unauthenticated";
  dryRun: boolean;
  change: string;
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
  if (!me.signedIn) return <a className="button small" href="/auth/login">Sign in</a>;
  const signOut = async () => {
    await fetch("/auth/logout", { method: "POST", credentials: "same-origin", headers: { "X-Rotaseer-Csrf": me.csrf ?? "" } });
    window.location.reload();
  };
  return (
    <span className="session-chip">
      <span className="session-user" title={me.groups?.length ? `Groups: ${me.groups.join(", ")}` : undefined}>{me.user}</span>
      <button type="button" className="button small" onClick={signOut}>Sign out</button>
    </span>
  );
}

const OUTCOME_TEXT: Record<ActionResult["outcome"], string> = {
  allowed: "Your access allows this.",
  applied: "Done.",
  forbidden: "Your Kubernetes access does not allow this. Nothing changed.",
  not_found: "The object is gone. Nothing changed.",
  invalid: "The server refused the request. Nothing changed.",
  failed: "The Kubernetes API did not answer. Nothing changed.",
  unauthenticated: "Your session ended. Sign in again.",
};

type Phase = { step: "idle" } | { step: "checking" } | { step: "confirm"; result: ActionResult } | { step: "applying" } | { step: "done"; result: ActionResult };

export function ActionButton({ request, label }: { request: ActionRequest; label: string }) {
  const me = useContext(SessionContext);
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
    setPhase({ step: "done", result: await runAction(request, false, csrf) });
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
