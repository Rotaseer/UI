import { useEffect, useMemo, useRef } from "react";
import { ActionButton, EditButton, RESTARTABLE } from "../actions";
import { CliBlock, type CliWatch } from "../actions/CliBlock";
import { describeCommand, putCommand, restartCommand, retireCommand, syncCommand } from "../actions/commands";
import { formatTime, refName, stepLabel } from "../format";
import { shortVersion } from "../inventory";
import type { Credential, Rotation } from "../types";
import { buildStepViews, currentIndex, progress, windowLeft, type StepStatus, type StepView } from "./stepModel";
import "./credential.css";

export const POLL_MS = 2000;

const FINISHED = ["VERIFIED", "RETIRE_READY"];

export const OLD_VERSION_PLACEHOLDER = "<old-version-id>";

// Without provider metadata the old version is unknown, so the placeholder stays for the human to fill in.
export function retireCommandFor(command: string, oldVersion: string): string {
  return oldVersion ? command.replace(OLD_VERSION_PLACEHOLDER, oldVersion) : command;
}

/**
 * True once a version the page did not know when it opened shows up, or a
 * rotation exists. This is what the "Write new version" watcher waits for.
 */
export function useNewVersionSeen(credential: Credential, rotation: Rotation | null): boolean {
  const versions = credential.bindings.map((binding) => binding.syncedVersion ?? "").join("|");
  const newVersion = rotation?.newVersion ?? "";
  const base = useRef<{ id: string; versions: string; newVersion: string }>({ id: credential.id, versions, newVersion });
  if (base.current.id !== credential.id) base.current = { id: credential.id, versions, newVersion };
  // A rotation that was already there when the page opened is not a new version.
  return (!!newVersion && newVersion !== base.current.newVersion) || versions !== base.current.versions;
}

const LABELS: Record<StepStatus, string> = { done: "Done", current: "Do this now", waiting: "Waiting", locked: "Locked", automatic: "Automatic" };

function Marker({ status, order }: { status: StepStatus; order: number }) {
  return (
    <span className={`stepper-marker marker-${status}`} aria-hidden="true">
      {status === "done" ? (
        <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 10.5l3 3 7-7" /></svg>
      ) : status === "locked" ? (
        <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="9" width="10" height="7" rx="1.5" /><path d="M7 9V7a3 3 0 016 0v2" /></svg>
      ) : order}
    </span>
  );
}

function left(ms: number): string {
  const minutes = Math.ceil(ms / 60000);
  if (minutes < 1) return "under a minute";
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

interface BodyProps {
  view: StepView;
  credential: Credential;
  rotation: Rotation | null;
  now: Date;
  newVersionSeen: boolean;
  onPoll?: () => void;
}

// What the person does in a step. The tier decides: a button, a CLI block, a timer or a check.
function StepBody({ view, credential, rotation, now, newVersionSeen, onPoll }: BodyProps) {
  const { step, status } = view;
  const target = step.target;
  const ns = target.namespace ?? "";
  const done = status === "done";
  switch (view.tier) {
    case "edit": {
      const editable = (target.kind === "SyncedSecret" || target.kind === "SecretSource") && ns;
      return (
        <>
          {editable && <div className="step-actions"><EditButton kind={target.kind as "SyncedSecret" | "SecretSource"} namespace={ns} name={target.name} /></div>}
          <CliBlock label="Look at it" command={describeCommand(target.kind, ns, target.name).command} why="Read the status and conditions first, then edit the manifest." />
        </>
      );
    }
    case "cli-write": {
      const put = putCommand({ source: credential.key.storeRef, key: credential.key.key });
      const watch: CliWatch = { done: done || newVersionSeen, waiting: "Waiting for syncedVersion to change", doneText: "New version seen" };
      return (
        <CliBlock label="Write the new value" command={put.command} output={put.output} watch={watch}
          why="Only the CLI writes a value. Save the new value to new-value.json on your machine, then run this. The dashboard never takes a value, and the server cannot read it." />
      );
    }
    case "sync": {
      const cmd = syncCommand(target.kind, ns, target.name);
      const watch: CliWatch = { done, waiting: "Waiting for lastSyncTime and syncedVersion to change", doneText: "Synced the new version" };
      return (
        <>
          {ns && !done && <div className="step-actions"><ActionButton label="Sync now" request={{ action: "sync", kind: target.kind, namespace: ns, name: target.name }} /></div>}
          <CliBlock label="Same as the CLI" command={cmd.command} output={cmd.output} watch={watch} />
        </>
      );
    }
    case "restart": {
      const cmd = restartCommand(target.kind, ns, target.name);
      const watch: CliWatch = { done, waiting: "Waiting for new pods to start and read the value", doneText: "Pods replaced" };
      return (
        <>
          {ns && RESTARTABLE.includes(target.kind) && !done && <div className="step-actions"><ActionButton label="Restart" request={{ action: "restart", kind: target.kind, namespace: ns, name: target.name }} /></div>}
          <CliBlock label="Same as the CLI" command={cmd.command} output={cmd.output} watch={watch} />
        </>
      );
    }
    case "timer": {
      const remaining = windowLeft(credential, rotation, now);
      return (
        <>
          <p className="step-timer">
            {remaining === null ? `Wait up to the stale window${credential.plan.maxStaleWindow ? ` of ${credential.plan.maxStaleWindow}` : ""} after the sync.` : remaining === 0 ? "The stale window is over." : `About ${left(remaining)} left of the ${credential.plan.maxStaleWindow} stale window.`}
          </p>
          {step.command && <CliBlock label="Check" command={step.command} />}
        </>
      );
    }
    case "verify":
      return (
        <>
          {!done && onPoll && <div className="step-actions"><button type="button" className="button small" onClick={onPoll}>Re-check</button></div>}
          {step.command ? <CliBlock label="Check" command={step.command} watch={{ done, waiting: "Waiting for the proof to reach grade B", doneText: "Verified" }} /> : <p className="sub">No exact command for this step. Use your provider tools.</p>}
        </>
      );
    case "retire": {
      if (status === "locked") return null;
      const command = retireCommandFor(step.command || retireCommand(credential.key.provider, rotation?.oldVersion ?? "", credential.key.key).command, rotation?.oldVersion ?? "");
      return (
        <CliBlock label="Retire" command={command}
          why={`This disables the old version${rotation?.oldVersion ? ` ${shortVersion(rotation.oldVersion)}` : ""}. It does not delete it, so you can undo it. Rotaseer never deletes a version.${command.includes(OLD_VERSION_PLACEHOLDER) ? ` Replace ${OLD_VERSION_PLACEHOLDER} with the previous version id from the provider.` : ""}`} />
      );
    }
    default:
      return step.command ? <CliBlock label="Command" command={step.command} /> : <p className="sub">No exact command for this step. Use your provider tools.</p>;
  }
}

interface Props {
  credential: Credential;
  rotation: Rotation | null;
  now: Date;
  /** Called every 2 seconds while the rotation is not finished. The page reloads the credential. */
  onPoll?: () => void;
  pollMs?: number;
}

// The rotation plan as numbered steps with a state each. It follows the cluster and moves on by itself.
export function RotateStepper({ credential, rotation, now, onPoll, pollMs = POLL_MS }: Props) {
  const views = useMemo(() => buildStepViews(credential, rotation), [credential, rotation]);
  const newVersionSeen = useNewVersionSeen(credential, rotation);
  const poll = useRef(onPoll);
  poll.current = onPoll;
  const finished = !!rotation && FINISHED.includes(rotation.state);
  useEffect(() => {
    if (!poll.current || finished) return;
    const timer = window.setInterval(() => poll.current?.(), pollMs);
    return () => window.clearInterval(timer);
  }, [finished, pollMs]);

  const { done, total } = progress(views);
  const index = currentIndex(views);
  const imported = credential.origin === "eso";
  if (views.length === 0) return <p className="empty">This credential has no rotation plan yet.</p>;
  return (
    <section className="stepper" id="rotate" aria-labelledby="rotate-title">
      <header className="stepper-head">
        <h2 id="rotate-title">Rotate</h2>
        <p className="stepper-count" aria-live="polite">{done} of {total} steps done{index >= 0 ? `. Next: ${stepLabel(views[index].step.kind).toLowerCase()}.` : "."}</p>
        {!finished && onPoll && <span className="stepper-live" title="Checks the cluster every 2 seconds"><span className="live-dot" aria-hidden="true" />Watching the cluster</span>}
      </header>
      <ol className="stepper-list">
        {views.map((view) => {
          const { step, status } = view;
          const showBody = status === "current";
          return (
            <li key={step.order} className={`stepper-step status-${status} kind-${step.kind}`} aria-current={status === "current" ? "step" : undefined}>
              <Marker status={status} order={step.order} />
              <div className="stepper-main">
                <h3>
                  <span className="sr-only">Step {step.order}. </span>{stepLabel(step.kind)}
                  {step.target.kind !== "Credential" && <span className="step-target"><span className="step-target-kind">{step.target.kind}</span> <code title={refName(step.target)}>{refName(step.target)}</code></span>}
                  <span className={`step-state state-${status}`}>{status === "automatic" && imported ? "Automatic if Reloader runs" : LABELS[status]}</span>
                </h3>
                <p className="stepper-note">{status === "done" || status === "current" ? view.note : step.reason}</p>
                {status === "current" && step.reason && view.tier !== "retire" && <p className="stepper-reason">{step.reason}</p>}
                {status === "locked" && (
                  <div className="retire-lock">
                    <p><strong>Keep the old version until these clear.</strong></p>
                    <ul className="blockers">{view.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul>
                    {rotation?.retire.notes?.map((note) => <p key={note} className="sub">{note}</p>)}
                  </div>
                )}
                {showBody && <StepBody view={view} credential={credential} rotation={rotation} now={now} newVersionSeen={newVersionSeen} onPoll={onPoll} />}
                {status === "done" && view.tier !== "edit" && step.command && (
                  <details className="step-again"><summary>Show command</summary><CliBlock label="Command" command={step.command} watch={{ done: true, waiting: "", doneText: view.note }} /></details>
                )}
                {rotation && status === "done" && view.tier === "sync" && (() => {
                  const proof = rotation.bindings.find((item) => refName(item.externalSecret) === refName(step.target));
                  return proof?.updatedAt ? <p className="sub">Updated {formatTime(proof.updatedAt, now)}.</p> : null;
                })()}
                {status === "automatic" && <p className="sub">{view.note}</p>}
                {status === "automatic" && step.command && <CliBlock label="Only if it did not happen" command={step.command} />}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
