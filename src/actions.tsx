import { createContext, useContext, useEffect, useState } from "react";
import { applyCommand, describeCommand, restartCommand, syncCommand, type CliCommand } from "./actions/commands";
import { CliBlock, type CliWatch } from "./actions/CliBlock";
import { SessionContext, NO_ACTIONS, type Me } from "./actions/session";
import { useActionMode, type ActionMode } from "./actions/useActionMode";
import { usePopover } from "./actions/usePopover";
import { Icon } from "./icons";
import { SideDrawer } from "./ui/SideDrawer";
import "./actions/actions.css";

// Dashboard actions. The server runs every change as the signed in person, so
// their Kubernetes RBAC decides. Each button first asks for a dry run and shows
// what would change. Nothing is applied before the person confirms. A button
// always renders: when it cannot run, it says why and shows the terminal command.

export { SessionContext, type Me };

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

/** How the buttons reach the server. The demo swaps these for a simulation. */
export interface ActionRunner {
  run: (request: ActionRequest, dryRun: boolean, csrf: string) => Promise<ActionResult>;
  manifest: (kind: string, namespace: string, name: string) => Promise<EditableManifest>;
}

export const ActionRunnerContext = createContext<ActionRunner>({ run: runAction, manifest: fetchManifest });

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

export const SIMULATED_NOTE = "Simulated. Nothing runs.";

/** The terminal command for a request, with an example output line. */
export function commandFor(request: Pick<ActionRequest, "action" | "kind" | "namespace" | "name">): CliCommand {
  if (request.action === "sync") return syncCommand(request.kind, request.namespace, request.name);
  if (request.action === "restart") return restartCommand(request.kind, request.namespace, request.name);
  return applyCommand(request.kind, request.namespace, request.name);
}

export function SessionChip() {
  const me = useContext(SessionContext);
  const { mode } = useActionMode();
  if (mode === "simulated") {
    return (
      <span className="session-chip" title="Simulated, nothing is changed">
        <span className="session-avatar" aria-hidden="true">S</span>
        <span className="session-user">Simulated session</span>
      </span>
    );
  }
  if (mode === "off") {
    return <a className="button small sign-in mode-link" href="#/scope" title="Actions are off on this server. Open Scope for how to turn them on."><Icon name="lock" /><span className="nav-label">Actions off</span></a>;
  }
  if (mode === "signed-out") return <a className="button small sign-in" href="/auth/login" title="Sign in"><Icon name="signIn" /><span className="nav-label">Sign in</span></a>;
  const signOut = async () => {
    await fetch("/auth/logout", { method: "POST", credentials: "same-origin", headers: { "X-Rotaseer-Csrf": me.csrf ?? "" } });
    window.location.reload();
  };
  return (
    <span className="session-chip">
      <span className="session-avatar" aria-hidden="true" title={me.user}>{(me.user ?? "?").charAt(0).toUpperCase()}</span>
      <span className="session-user" title={me.groups?.length ? `Groups: ${me.groups.join(", ")}` : undefined}>Signed in as {me.user}</span>
      <button type="button" className="button small" onClick={signOut}>Sign out</button>
    </span>
  );
}

/** A small label for the end of a toolbar. Renders nothing when actions are live. */
export function ModeChip() {
  const { mode } = useActionMode();
  if (mode === "live") return null;
  const text: Record<Exclude<ActionMode, "live">, string> = {
    off: "Actions off",
    "signed-out": "Sign in to run actions",
    simulated: "Simulated, nothing is changed",
  };
  const body = text[mode];
  const href = mode === "off" ? "#/scope" : mode === "signed-out" ? "/auth/login" : undefined;
  return href
    ? <a className={`mode-chip mode-${mode}`} href={href}>{body}</a>
    : <span className={`mode-chip mode-${mode}`}>{body}</span>;
}

export const OUTCOME_TEXT: Record<ActionResult["outcome"], string> = {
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

/** Says why an action cannot run here, with the way out. */
export function ActionReason({ mode, reason }: { mode: ActionMode; reason: string }) {
  return (
    <p className="pop-caption" data-testid="action-reason">
      {reason}
      {mode === "signed-out" && <> <a href="/auth/login">Sign in</a></>}
      {mode === "off" && <> <a href="#/scope">How to turn actions on</a></>}
    </p>
  );
}

/** Explains a disabled action and shows the terminal way. */
export function ActionGuide({ mode, reason, command, why, watch }: { mode: ActionMode; reason: string; command: CliCommand; why?: string; watch?: CliWatch }) {
  return (
    <>
      <ActionReason mode={mode} reason={reason} />
      <CliBlock command={command.command} output={command.output} why={why} watch={watch} />
    </>
  );
}

type Phase = { step: "idle" } | { step: "checking" } | { step: "confirm"; result: ActionResult } | { step: "applying" } | { step: "done"; result: ActionResult };

// Set by a page that follows operations. A confirmed sync or restart then
// hands over to the operation panel instead of showing a line of text.
export const TrackContext = createContext<((request: ActionRequest, user: string) => void) | null>(null);

interface ActionButtonProps {
  request: ActionRequest;
  label: string;
  onApplied?: (request: ActionRequest) => void;
  variant?: "primary" | "quiet" | "icon";
  /** Shown under the command when the person runs it in a terminal. */
  watch?: CliWatch;
}

export function ActionButton({ request, label, onApplied, variant = "quiet", watch }: ActionButtonProps) {
  const { mode, enabled, reason, user } = useActionMode();
  const me = useContext(SessionContext);
  const runner = useContext(ActionRunnerContext);
  const track = useContext(TrackContext);
  const [phase, setPhase] = useState<Phase>({ step: "idle" });
  const { open, setOpen, style, triggerRef, popRef } = usePopover({ width: 440 });
  const csrf = me.csrf ?? "";
  const cli = commandFor(request);

  useEffect(() => {
    if (!open) setPhase((current) => (current.step === "confirm" || current.step === "done" ? { step: "idle" } : current));
  }, [open]);

  const check = async () => {
    setPhase({ step: "checking" });
    const result = await runner.run(request, true, csrf);
    setPhase({ step: "confirm", result });
    setOpen(true);
  };
  const apply = async () => {
    setPhase({ step: "applying" });
    const result = await runner.run(request, false, csrf);
    const follow = onApplied ?? (track ? (applied: ActionRequest) => track(applied, user) : null);
    if (result.outcome === "applied" && follow) {
      setPhase({ step: "idle" });
      setOpen(false);
      follow(request);
      return;
    }
    setPhase({ step: "done", result });
  };
  const busy = phase.step === "checking" || phase.step === "applying";
  const onClick = () => {
    if (busy) return;
    if (!enabled) setOpen(!open);
    else if (open) setOpen(false);
    else void check();
  };
  const icon = request.action === "sync" ? "sync" : request.action === "restart" ? "restart" : "edit";
  const text = phase.step === "checking" ? "Checking" : phase.step === "applying" ? "Applying" : label;

  return (
    <span className="action">
      <button
        ref={triggerRef}
        type="button"
        className={`button small action-button action-${variant}${variant === "primary" ? " primary" : ""}${!enabled ? " is-disabled" : ""}`}
        aria-disabled={!enabled || busy || undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={variant === "icon" ? label : undefined}
        title={enabled ? (variant === "icon" ? label : undefined) : `${label}. ${reason}`}
        onClick={onClick}
      >
        <Icon name={icon} />
        {variant !== "icon" && <span>{text}</span>}
      </button>
      {open && !enabled && (
        <div ref={popRef} className="pop" style={style} role="dialog" aria-label={`${label}, run in your terminal`}>
          <p className="pop-title">{label}</p>
          <ActionGuide mode={mode} reason={reason} command={cli} watch={watch} />
        </div>
      )}
      {open && enabled && phase.step === "confirm" && (
        <div ref={popRef} className="pop action-confirm" style={style} role="alertdialog" aria-label={`Confirm ${label.toLowerCase()}`}>
          <p className="pop-title">{phase.result.change || label}</p>
          <p className={phase.result.outcome === "allowed" ? "action-ok" : "action-no"}>{OUTCOME_TEXT[phase.result.outcome]}</p>
          {mode === "simulated" ? <p className="sim-note">{SIMULATED_NOTE}</p> : <p className="sub">Runs as {user}.</p>}
          <CliBlock command={cli.command} output={cli.output} label="Same in your terminal" watch={watch} />
          <div className="action-buttons">
            {phase.result.outcome === "allowed" && <button type="button" className="button small primary" onClick={apply}>Confirm</button>}
            <button type="button" className="button small" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </div>
      )}
      {open && enabled && phase.step === "done" && (
        <div ref={popRef} className="pop" style={style} role="dialog" aria-label={`${label} result`}>
          <p role="status" className={phase.result.outcome === "applied" ? "action-ok" : "action-no"}>{OUTCOME_TEXT[phase.result.outcome]}</p>
          <div className="action-buttons"><button type="button" className="button small" onClick={() => setOpen(false)}>Close</button></div>
        </div>
      )}
    </span>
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
  | { step: "loading" }
  | { step: "editing"; error?: string }
  | { step: "checking" }
  | { step: "confirm"; result: ActionResult }
  | { step: "applying" }
  | { step: "done"; result: ActionResult };

interface EditProps {
  kind: "SyncedSecret" | "SecretSource";
  namespace?: string;
  name?: string;
  namespaces?: string[];
}

/**
 * The edit drawer for a SyncedSecret or SecretSource. Every change is a server
 * side dry run first and shows the diff. Confirm applies exactly that, and fails
 * if the object changed in between. Without live actions it shows the terminal way.
 */
export function EditDrawer({ kind, namespace, name, namespaces, onClose }: EditProps & { onClose: () => void }) {
  const { mode, enabled, reason, user } = useActionMode();
  const me = useContext(SessionContext);
  const runner = useContext(ActionRunnerContext);
  const creating = !name;
  const [phase, setPhase] = useState<EditPhase>(creating ? { step: "editing" } : { step: "loading" });
  const [targetNs, setTargetNs] = useState(namespace ?? namespaces?.[0] ?? "");
  const [targetName, setTargetName] = useState(name ?? "");
  const [text, setText] = useState(() => (creating ? templateFor(kind, namespace ?? namespaces?.[0] ?? "", "") : ""));
  const [takeOver, setTakeOver] = useState(false);
  const csrf = me.csrf ?? "";
  const title = creating ? `New ${kind}` : name;

  useEffect(() => {
    if (!enabled || creating) return;
    let alive = true;
    runner.manifest(kind, namespace ?? "", name ?? "").then((found) => {
      if (!alive) return;
      if (found.outcome !== "allowed" || !found.manifest) {
        setPhase({ step: "done", result: { outcome: found.outcome === "allowed" ? "failed" : found.outcome, dryRun: true, change: "" } });
        return;
      }
      setText(found.manifest);
      setPhase({ step: "editing" });
    });
    return () => { alive = false; };
  }, [enabled, creating, runner, kind, namespace, name]);

  if (!enabled) {
    const target = commandFor({ action: "apply", kind, namespace: targetNs || namespace || "", name: targetName || name || "NAME" });
    return (
      <SideDrawer focusKey={`edit-${kind}-${name ?? "new"}`} icon={<Icon name="edit" />} kind={kind} title={title} wide onClose={onClose}>
        <div className="drawer-body">
          <ActionGuide mode={mode} reason={reason} command={target} why="Edit the file, then apply it. Kubernetes checks your access." />
          {!creating && <CliBlock label="See it first" command={describeCommand(kind, namespace ?? "", name ?? "").command} output={describeCommand(kind, namespace ?? "", name ?? "").output} />}
        </div>
      </SideDrawer>
    );
  }

  const retarget = (ns: string, objectName: string) => {
    if (text === templateFor(kind, targetNs, targetName)) setText(templateFor(kind, ns, objectName));
    setTargetNs(ns);
    setTargetName(objectName);
  };
  const request = (): ActionRequest => ({ action: "apply", kind, namespace: targetNs, name: targetName, manifest: text, ...(takeOver ? { takeOver } : {}) });
  const check = async (force = takeOver) => {
    setTakeOver(force);
    if (!NAME.test(targetName) || !targetNs) {
      setPhase({ step: "editing", error: "Give a valid name and namespace." });
      return;
    }
    setPhase({ step: "checking" });
    setPhase({ step: "confirm", result: await runner.run({ ...request(), takeOver: force || undefined }, true, csrf) });
  };
  const apply = async (resourceVersion: string) => {
    setPhase({ step: "applying" });
    setPhase({ step: "done", result: await runner.run({ ...request(), resourceVersion }, false, csrf) });
  };
  const busy = phase.step === "checking" || phase.step === "applying";
  const cli = applyCommand(kind, targetNs, targetName || "NAME");

  return (
    <SideDrawer focusKey={`edit-${kind}-${name ?? "new"}`} icon={<Icon name="edit" />} kind={creating ? "New object" : kind} title={title} wide onClose={onClose}>
      <div className="drawer-body" role="group" aria-label={creating ? `New ${kind}` : `Edit ${kind}`}>
        {mode === "simulated" && <p className="sim-note">{SIMULATED_NOTE}</p>}
        {phase.step === "loading" && <p className="sub" role="status">Loading the manifest.</p>}
        {phase.step === "done" && (
          <p role="status" className={phase.result.outcome === "applied" ? "action-ok" : "action-no"}>{OUTCOME_TEXT[phase.result.outcome]} {phase.result.change}</p>
        )}
        {phase.step !== "loading" && phase.step !== "done" && (
          <>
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
            <textarea className="editor-text" name="manifest" aria-label="Manifest" spellCheck={false} value={text} rows={Math.min(24, text.split("\n").length + 2)}
              onChange={(e) => setText(e.target.value)} readOnly={phase.step !== "editing"} />
            <p className="sub">Never put a secret value in a manifest. Values are written with <code>rotaseer put</code>.</p>
          </>
        )}
        {phase.step === "editing" && phase.error && <p className="action-no">{phase.error}</p>}
        {phase.step === "confirm" && (
          <div className="action-confirm inline" role="alertdialog" aria-label={`Confirm ${creating ? "create" : "edit"}`}>
            <p className="pop-title">{phase.result.change || title}</p>
            <p className={phase.result.outcome === "allowed" && !phase.result.managed ? "action-ok" : "action-no"}>{phase.result.managed ? "Not allowed here." : OUTCOME_TEXT[phase.result.outcome]}</p>
            {phase.result.managed && <p className="action-no">{phase.result.managed} manages this object and will put it back on its next sync. Change it in Git instead.</p>}
            {phase.result.diff && <pre className="diff" aria-label="Diff">{phase.result.diff.split("\n").filter(Boolean).map((line, i) => (
              <span key={i} className={line.startsWith("+ ") ? "diff-add" : line.startsWith("- ") ? "diff-del" : undefined}>{line}{"\n"}</span>
            ))}</pre>}
            {mode === "simulated" ? <p className="sim-note">{SIMULATED_NOTE}</p> : <p className="sub">Runs as {user}.</p>}
            <CliBlock command={cli.command} output={cli.output} label="Same in your terminal" />
          </div>
        )}
        <div className="action-buttons drawer-foot">
          {phase.step === "confirm" && phase.result.outcome === "allowed" && !phase.result.managed && (
            <button type="button" className="button small primary" onClick={() => apply(phase.result.resourceVersion ?? "")}>Confirm</button>
          )}
          {phase.step === "confirm" && phase.result.outcome === "conflict" && !phase.result.managed && /conflict with/.test(phase.result.diff ?? "") && (
            <button type="button" className="button small" onClick={() => check(true)}>Take over these fields</button>
          )}
          {phase.step === "confirm" && <button type="button" className="button small" onClick={() => { setTakeOver(false); setPhase({ step: "editing" }); }}>Back to edit</button>}
          {(phase.step === "editing" || busy) && (
            <button type="button" className="button small primary" onClick={() => check()} disabled={busy} aria-disabled={busy}>{phase.step === "checking" ? "Checking" : phase.step === "applying" ? "Applying" : "Check change"}</button>
          )}
          <button type="button" className="button small" onClick={onClose} disabled={busy}>{phase.step === "done" ? "Close" : "Cancel"}</button>
        </div>
      </div>
    </SideDrawer>
  );
}

/** The Edit button. It always renders and opens the edit drawer. */
export function EditButton({ kind, namespace, name, namespaces, variant = "quiet", onClosed }: EditProps & { variant?: "primary" | "quiet"; onClosed?: () => void }) {
  const { enabled, reason } = useActionMode();
  const [open, setOpen] = useState(false);
  const label = name ? `Edit ${kind}` : `New ${kind}`;
  return (
    <span className="action">
      <button type="button" className={`button small action-button action-${variant}${variant === "primary" ? " primary" : ""}${!enabled ? " is-disabled" : ""}`}
        aria-disabled={!enabled || undefined} aria-haspopup="dialog" title={enabled ? undefined : `${label}. ${reason}`} onClick={() => setOpen(true)}>
        <Icon name="edit" /><span>{label}</span>
      </button>
      {open && <EditDrawer kind={kind} namespace={namespace} name={name} namespaces={namespaces} onClose={() => { setOpen(false); onClosed?.(); }} />}
    </span>
  );
}
