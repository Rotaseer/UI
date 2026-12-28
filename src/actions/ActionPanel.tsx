import { useContext, useEffect, useRef, useState } from "react";
import { ActionReason, ActionRunnerContext, OUTCOME_TEXT, SIMULATED_NOTE, TrackContext, commandFor, type ActionRequest, type ActionResult } from "../actions";
import { Icon, StatusIcon } from "../icons";
import { EmptyState } from "../ui/EmptyState";
import { SideDrawer } from "../ui/SideDrawer";
import { CliBlock } from "./CliBlock";
import { SessionContext } from "./session";
import { useActionMode } from "./useActionMode";
import "./actions.css";

export interface ActionTarget {
  kind: string;
  namespace: string;
  name: string;
  /** A short state such as "out of date", "synced" or "failed". */
  state?: string;
  note?: string;
  /** Argo CD, Flux or Helm. The panel will not run a change on it. */
  managedBy?: string;
}

interface Props {
  title: string;
  action: "sync" | "restart";
  targets: ActionTarget[];
  onClose: () => void;
}

// States that mean the object is already where it should be.
const CURRENT = new Set(["synced", "ready", "up to date", "up-to-date", "current", "ok", "healthy"]);

export function isOutOfDate(target: ActionTarget): boolean {
  return !target.state || !CURRENT.has(target.state.toLowerCase());
}

const keyOf = (target: ActionTarget) => `${target.kind}/${target.namespace}/${target.name}`;
const requestOf = (action: Props["action"], target: ActionTarget): ActionRequest => ({ action, kind: target.kind, namespace: target.namespace, name: target.name });

type RowRun = "applying" | ActionResult;

const SHORT: Record<ActionResult["outcome"], string> = {
  allowed: "Allowed",
  applied: "Applied",
  unchanged: "No change",
  conflict: "Conflict",
  forbidden: "Not allowed",
  not_found: "Not found",
  invalid: "Refused",
  failed: "No answer",
  unauthenticated: "Signed out",
};

function tone(result: ActionResult | "applying" | undefined): string {
  if (!result || result === "applying") return "pending";
  return result.outcome === "allowed" || result.outcome === "applied" || result.outcome === "unchanged" ? "ok" : "failed";
}

/**
 * A side panel that syncs or restarts several objects. Each row gets a dry run.
 * Confirm then runs one request per checked row, in order, as the signed in person.
 */
export function ActionPanel({ title, action, targets, onClose }: Props) {
  const { mode, enabled, reason, user } = useActionMode();
  const me = useContext(SessionContext);
  const runner = useContext(ActionRunnerContext);
  const track = useContext(TrackContext);
  const csrf = me.csrf ?? "";
  const verb = action === "sync" ? "Sync" : "Restart";
  const [override, setOverride] = useState<Record<string, boolean>>({});
  const [onlyStale, setOnlyStale] = useState(false);
  const [dry, setDry] = useState<Record<string, ActionResult>>({});
  const [runs, setRuns] = useState<Record<string, RowRun>>({});
  const [stage, setStage] = useState<"review" | "running" | "finished">("review");
  const all = useRef<HTMLInputElement>(null);
  const signature = targets.map(keyOf).join("|");

  const isChecked = (target: ActionTarget) => override[keyOf(target)] ?? !target.managedBy;
  const shown = onlyStale ? targets.filter(isOutOfDate) : targets;
  const selectable = shown.filter((target) => !target.managedBy);
  const checkedShown = selectable.filter(isChecked);
  const runnable = targets.filter((target) => !target.managedBy && isChecked(target) && dry[keyOf(target)]?.outcome === "allowed" && (!onlyStale || isOutOfDate(target)));
  const waiting = targets.some((target) => !target.managedBy && isChecked(target) && !dry[keyOf(target)]);

  useEffect(() => {
    if (all.current) all.current.indeterminate = checkedShown.length > 0 && checkedShown.length < selectable.length;
  });

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    setDry({});
    const queue = targets.filter((target) => !target.managedBy);
    let next = 0;
    const worker = async () => {
      while (alive && next < queue.length) {
        const target = queue[next++];
        const result = await runner.run(requestOf(action, target), true, csrf);
        if (alive) setDry((current) => ({ ...current, [keyOf(target)]: result }));
      }
    };
    void Promise.all([worker(), worker(), worker()]);
    return () => { alive = false; };
    // The targets are compared by their keys, so a new array with the same objects does not rerun.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, action, enabled, runner, csrf]);

  const toggleAll = (on: boolean) => setOverride((current) => ({ ...current, ...Object.fromEntries(selectable.map((target) => [keyOf(target), on])) }));

  const confirm = async () => {
    const list = [...runnable];
    setStage("running");
    for (const target of list) {
      const key = keyOf(target);
      setRuns((current) => ({ ...current, [key]: "applying" }));
      const request = requestOf(action, target);
      const result = await runner.run(request, false, csrf);
      setRuns((current) => ({ ...current, [key]: result }));
      if (result.outcome === "applied") track?.(request, user);
    }
    setStage("finished");
  };

  const commands = (enabled ? runnable : targets.filter(isChecked)).map((target) => commandFor(requestOf(action, target)));
  const applied = Object.values(runs).filter((run) => run !== "applying" && run.outcome === "applied").length;
  const failed = Object.values(runs).filter((run) => run !== "applying" && run.outcome !== "applied").length;
  const staleCount = targets.filter(isOutOfDate).length;

  return (
    <SideDrawer focusKey={`panel-${action}-${signature}`} icon={<Icon name={action === "sync" ? "sync" : "restart"} />} kind={verb} title={title} wide onClose={onClose}
      footer={<>
        {enabled && stage === "review" && (
          <button type="button" className="button small primary" onClick={confirm} disabled={runnable.length === 0 || waiting} aria-disabled={runnable.length === 0 || waiting}>
            {waiting ? "Checking" : `Confirm ${verb.toLowerCase()} for ${runnable.length}`}
          </button>
        )}
        <button type="button" className="button small" onClick={onClose} disabled={stage === "running"}>{stage === "finished" ? "Done" : "Cancel"}</button>
      </>}
    >
      <div className="drawer-body ap">
        {mode === "simulated" ? <p className="sim-note">{SIMULATED_NOTE}</p> : enabled && <p className="sub">Runs as {user}.</p>}
        {!enabled && <ActionReason mode={mode} reason={reason} />}
        {targets.length === 0 ? (
          <EmptyState title={`Nothing to ${action}`}>No objects were passed to this panel.</EmptyState>
        ) : (
          <>
            <div className="ap-tools">
              <label className="ap-check"><input type="checkbox" name="only-stale" checked={onlyStale} onChange={(event) => setOnlyStale(event.target.checked)} disabled={stage !== "review"} /> Only out of date <span className="ap-count">{staleCount}</span></label>
              <span className="ap-summary" role="status">{checkedShown.length} of {shown.length} selected</span>
            </div>
            {shown.length === 0 ? (
              <EmptyState title="Everything is up to date">Turn off the filter to see every object.</EmptyState>
            ) : (
              <div className="ap-scroll">
                <table className="ap-table">
                  <thead>
                    <tr>
                      <th scope="col" className="ap-col-check"><input ref={all} type="checkbox" name="select-all" aria-label="Select all" checked={selectable.length > 0 && checkedShown.length === selectable.length} onChange={(event) => toggleAll(event.target.checked)} disabled={stage !== "review" || selectable.length === 0} /></th>
                      <th scope="col">Object</th>
                      <th scope="col">State</th>
                      <th scope="col">{enabled ? (stage === "review" ? "Dry run" : "Result") : "Command"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((target) => {
                      const key = keyOf(target);
                      const run = runs[key];
                      const applying = run === "applying";
                      const finished = run && run !== "applying" ? run : undefined;
                      const result = finished ?? dry[key];
                      const managed = !!target.managedBy;
                      const text = managed ? `Managed by ${target.managedBy}. Change it in Git.`
                        : !enabled ? commandFor(requestOf(action, target)).command
                        : applying ? "Applying"
                        : result ? (finished ? OUTCOME_TEXT[result.outcome] : SHORT[result.outcome]) : "Checking";
                      return (
                        <tr key={key} className={managed ? "ap-managed" : undefined}>
                          <td className="ap-col-check"><input type="checkbox" name="select-target" aria-label={`Select ${target.name}`} checked={!managed && isChecked(target)} disabled={managed || stage !== "review"} onChange={(event) => setOverride((current) => ({ ...current, [key]: event.target.checked }))} /></td>
                          <td className="ap-object"><span className="ap-name" title={`${target.kind} ${target.namespace}/${target.name}`}>{target.name}</span><span className="ap-meta">{target.kind}{target.namespace ? ` in ${target.namespace}` : ""}</span>{target.note && <span className="ap-note">{target.note}</span>}</td>
                          <td className="ap-state">{target.state ?? "Unknown"}</td>
                          <td className="ap-result" title={result?.change || text}>
                            {enabled && !managed ? <span className={`ap-status ap-status-${tone(applying ? "applying" : result)}`}><StatusIcon tone={tone(applying ? "applying" : result)} /><span>{text}</span></span>
                              : <span className={managed ? "ap-status ap-status-failed" : "ap-cmd"}>{managed && <StatusIcon tone="failed" />}<span>{text}</span></span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {enabled && stage !== "review" && (
              <p className="ap-done" role="status">{stage === "running" ? "Running in order." : `${applied} applied${failed ? `, ${failed} did not apply` : ""}. Follow it on the page.`}</p>
            )}
            {commands.length > 0 && (
              <CliBlock label="Same in your terminal" command={commands.map((entry) => entry.command).join("\n")} output={commands.length === 1 ? commands[0].output : undefined} />
            )}
          </>
        )}
      </div>
    </SideDrawer>
  );
}
