import { createContext, useContext, useEffect, useState } from "react";
import { nowDate } from "./clock";
import { ActionButton, RESTARTABLE, SessionContext, type ActionRequest } from "./actions";
import { getJSON } from "./api";
import { simulatedCredential } from "./demo/simulate";
import { formatTime, refName } from "./format";
import { credentialHref, secretHref } from "./route";
import type { Binding, Consumer, Credential, ObjectRef } from "./types";

// An operation is a sync or a restart someone confirmed in the dashboard. The
// panel follows it in the cluster data until it succeeds, fails or needs a person.
export interface Operation {
  id: string;
  action: "sync" | "restart";
  target: ObjectRef;
  user: string;
  startedAt: string;
}

export type PhaseState = "done" | "running" | "failed" | "waiting" | "skipped" | "needs-you";
export type OperationState = "running" | "succeeded" | "failed" | "needs-you" | "slow";

export interface PhaseRow {
  key: string;
  label: string;
  state: PhaseState;
  detail: string;
  at?: string;
  restart?: ObjectRef;
}

const SLOW_MS = 5 * 60_000;
// In the demo a sync is done after this long.
const SIMULATED_SETTLE_MS = 2000;
// How long a notice away from the credential page stays. The server refreshes fast for two minutes
// after a change, so by then the page itself shows the result.
export const NOTICE_MS = 2 * 60_000;
const SIMULATED_NOTICE_MS = SIMULATED_SETTLE_MS + 8000;
const POLL_MS = 2_000;

export interface OperationsState {
  operations: Operation[];
  // Every operation started in this session, kept after it is closed. The demo replays them on its data.
  history?: Operation[];
  start: (request: ActionRequest, user: string) => void;
  dismiss: (id: string) => void;
}

export const OperationsContext = createContext<OperationsState | null>(null);

export function useOperationsState() {
  const [operations, setOperations] = useState<Operation[]>([]);
  const [history, setHistory] = useState<Operation[]>([]);
  const start = (request: ActionRequest, user: string) => {
    if (request.action === "apply") return;
    const operation: Operation = {
      id: `${Date.now()}-${request.action}-${request.namespace}-${request.name}`,
      action: request.action,
      target: { kind: request.kind, namespace: request.namespace, name: request.name },
      user,
      startedAt: nowDate().toISOString(),
    };
    setHistory((list) => [operation, ...list].slice(0, 50));
    setOperations((list) => [operation, ...list.filter((item) => !(item.action === operation.action && sameRef(item.target, operation.target)))].slice(0, 5));
  };
  const dismiss = (id: string) => setOperations((list) => list.filter((item) => item.id !== id));
  return { operations, history, start, dismiss };
}

function sameRef(a: ObjectRef, b: ObjectRef): boolean {
  return (a.kind || "") === (b.kind || "") && (a.namespace || "") === (b.namespace || "") && a.name === b.name;
}

function short(version?: string): string {
  if (!version) return "";
  return version.length > 12 ? version.slice(0, 8) : version;
}

export function concerns(operation: Operation, credential: Credential): boolean {
  if (operation.action === "sync") return credential.bindings.some((binding) => sameRef(binding.externalSecret, operation.target));
  return credential.bindings.some((binding) => binding.consumers.some((consumer) => sameRef(consumer.workload, operation.target)));
}

/** Turns the latest cluster data into the phases of an operation. */
export function operationPhases(operation: Operation, credential: Credential, now: Date): { state: OperationState; phases: PhaseRow[] } {
  const start = Date.parse(operation.startedAt);
  const after = (time?: string) => !!time && Date.parse(time) >= start - 1000;
  const phases: PhaseRow[] = [{
    key: "requested",
    label: operation.action === "sync" ? `Sync requested for ${refName(operation.target)}` : `Restart requested for ${refName(operation.target)}`,
    state: "done",
    detail: `By ${operation.user}, after a dry run.`,
    at: operation.startedAt,
  }];

  if (operation.action === "sync") {
    const binding = credential.bindings.find((item) => sameRef(item.externalSecret, operation.target));
    if (!binding) {
      phases.push({ key: "sync", label: "Controller sync", state: "running", detail: "Waiting for the server to see the SyncedSecret." });
    } else {
      phases.push(...syncPhases(binding, after));
    }
  } else {
    const consumer = credential.bindings.flatMap((binding) => binding.consumers).find((item) => sameRef(item.workload, operation.target));
    phases.push(rolloutPhase(operation.target, consumer, after, true));
  }

  const states = phases.map((phase) => phase.state);
  let state: OperationState = "succeeded";
  if (states.includes("failed")) state = "failed";
  else if (states.includes("running") || states.includes("waiting")) state = now.getTime() - start > SLOW_MS ? "slow" : "running";
  else if (states.includes("needs-you")) state = "needs-you";
  return { state, phases };
}

function syncPhases(binding: Binding, after: (time?: string) => boolean): PhaseRow[] {
  const syncedAt = binding.lastSyncTime ?? binding.lastUpdatedEvent;
  const synced = after(syncedAt);
  const name = refName(binding.externalSecret);
  const rows: PhaseRow[] = [];
  if (synced) {
    rows.push({ key: "sync", label: `Controller synced ${name}`, state: "done", detail: binding.syncedVersion ? `Secret ${binding.targetSecret} holds version ${short(binding.syncedVersion)}.` : `Secret ${binding.targetSecret} is up to date.`, at: syncedAt });
  } else if (binding.syncState === "failed") {
    rows.push({ key: "sync", label: `Controller sync of ${name}`, state: "failed", detail: binding.syncReason ? `Sync failed: ${binding.syncReason}.` : "Sync failed. See the SyncedSecret for the reason." });
    return rows;
  } else {
    rows.push({ key: "sync", label: `Controller sync of ${name}`, state: "running", detail: "Waiting for the controller to read the provider and write the Secret." });
  }

  const changed = synced && after(binding.syncedAt ?? binding.lastUpdatedEvent);
  const auto = (binding.rollout ?? "").toLowerCase() === "auto";
  for (const consumer of binding.consumers) {
    if (!synced) {
      rows.push({ key: `rollout-${refName(consumer.workload)}`, label: `Roll out ${consumer.workload.name}`, state: "waiting", detail: "Starts after the sync." });
    } else if (!changed) {
      rows.push({ key: `rollout-${refName(consumer.workload)}`, label: `Roll out ${consumer.workload.name}`, state: "skipped", detail: "The value did not change, so no restart is needed." });
    } else {
      rows.push(rolloutPhase(consumer.workload, consumer, after, auto));
    }
  }
  return rows;
}

function rolloutPhase(workload: ObjectRef, consumer: Consumer | undefined, after: (time?: string) => boolean, expected: boolean): PhaseRow {
  const key = `rollout-${refName(workload)}`;
  const label = `Roll out ${workload.name}`;
  if (consumer && after(consumer.oldestReadyPodStart) && consumer.rolloutComplete) {
    return { key, label, state: "done", detail: "Every ready pod started after the change.", at: consumer.oldestReadyPodStart };
  }
  if (expected) return { key, label, state: "running", detail: consumer?.rolloutComplete === false ? "New pods are starting." : "Waiting for new pods." };
  if (RESTARTABLE.includes(workload.kind ?? "")) return { key, label, state: "needs-you", detail: "Rollout is Manual. Restart it to load the new value.", restart: workload };
  return { key, label, state: "needs-you", detail: `A ${workload.kind ?? "workload"} picks up the value the next time it starts.` };
}

const STATE_TEXT: Record<OperationState, string> = {
  running: "Running",
  succeeded: "Succeeded",
  failed: "Failed",
  "needs-you": "Needs a restart",
  slow: "Still running",
};

function elapsed(from: string, now: Date): string {
  const seconds = Math.max(0, Math.round((now.getTime() - Date.parse(from)) / 1000));
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`;
}

function took(startedAt: string, phases: PhaseRow[]): string {
  const ends = phases.map((phase) => (phase.at ? Date.parse(phase.at) : NaN)).filter((time) => !Number.isNaN(time));
  if (!ends.length) return "";
  return `Took ${elapsed(startedAt, new Date(Math.max(...ends)))}.`;
}

export function StatusMark({ state }: { state: PhaseState | OperationState }) {
  if (state === "running" || state === "slow") return <span className="op-mark op-spin" aria-hidden="true" />;
  const glyph = state === "done" || state === "succeeded" ? "M5 10.5l3 3 7-7" : state === "failed" ? "M6 6l8 8M14 6l-8 8" : state === "needs-you" ? "M10 5v6M10 14.5v.01" : state === "skipped" ? "M6 10h8" : "";
  return (
    <span className={`op-mark op-mark-${state}`} aria-hidden="true">
      {glyph && <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={glyph} /></svg>}
    </span>
  );
}

const RESULT_TEXT: Record<PhaseState, string> = {
  done: "Done",
  running: "Running",
  failed: "Failed",
  waiting: "Waiting",
  skipped: "Skipped",
  "needs-you": "Needs a restart",
};

/** One row per step with its result, for a finished operation. */
export function ResultTable({ phases, now }: { phases: PhaseRow[]; now: Date }) {
  return (
    <table className="op-table">
      <thead><tr><th scope="col">Step</th><th scope="col">Result</th><th scope="col">When</th></tr></thead>
      <tbody>
        {phases.map((phase) => (
          <tr key={phase.key} className={`op-row-${phase.state}`}>
            <td><span className="op-row-label" title={phase.detail}>{phase.label}</span><span className="op-row-detail">{phase.detail}</span></td>
            <td><span className="op-row-state"><StatusMark state={phase.state} />{RESULT_TEXT[phase.state]}</span></td>
            <td className="op-phase-at">{phase.at ? formatTime(phase.at, now) : ""}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Where "Done" goes: the SyncedSecret page for a sync, the credential for a restart. */
export function doneHref(operation: Operation, credential: Credential): string {
  return operation.action === "sync" && operation.target.namespace ? secretHref(operation.target.namespace, operation.target.name) : credentialHref(credential.id);
}

/** Follows the operations on this credential, polling the API while one runs. */
export function OperationPanel({ credential, overlaid = false }: { credential: Credential; overlaid?: boolean }) {
  const ops = useContext(OperationsContext);
  const me = useContext(SessionContext);
  const [polled, setLatest] = useState<Credential>(credential);
  const [now, setNow] = useState(() => nowDate());
  const simulated = !!me.simulated;
  const mine = (ops?.operations ?? []).filter((operation) => concerns(operation, credential));
  // In the demo the cluster is simulated on the real clock. The app can do that for the whole page, see
  // demo/overlay.ts, and then passes `overlaid`. Otherwise the credential is polled.
  const latest = simulated
    ? (overlaid ? credential : mine.reduce((current, operation) => simulatedCredential(current, operation, Math.max(0, now.getTime() - Date.parse(operation.startedAt))), credential))
    : polled;
  const results = mine.map((operation) => ({ operation, ...operationPhases(operation, latest, now) }));
  const active = results.some((result) => result.state === "running" || result.state === "slow");

  useEffect(() => setLatest(credential), [credential]);
  useEffect(() => {
    if (!active) return;
    const tick = window.setInterval(() => setNow(nowDate()), simulated ? 500 : 1000);
    const controller = new AbortController();
    if (simulated) {
      return () => window.clearInterval(tick);
    }
    const poll = window.setInterval(() => {
      getJSON<{ credential: Credential }>(`/api/v1/credentials/${encodeURIComponent(credential.id)}`, controller.signal)
        .then((body) => setLatest((previous) => ({ ...body.credential, plan: previous.plan })))
        .catch(() => undefined);
    }, POLL_MS);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(poll);
      controller.abort();
    };
  }, [active, credential.id, simulated]);
  // When the last operation settles, the rest of the page reloads once.
  useEffect(() => {
    if (mine.length && !active) window.dispatchEvent(new Event("rotaseer:refresh"));
  }, [active, mine.length]);

  if (!ops || !results.length) return null;
  return (
    <div className="operations">
      {results.map(({ operation, state, phases }) => (
        <section key={operation.id} className={`operation op-${state}`} aria-label={`${operation.action} ${refName(operation.target)}`}>
          <header className="op-head">
            <StatusMark state={state} />
            <div className="op-title">
              <h2>{operation.action === "sync" ? "Sync" : "Restart"} <code>{refName(operation.target)}</code></h2>
              <p className="sub">Started at {formatTime(operation.startedAt, now)} by {operation.user}. {state === "running" || state === "slow" ? `Running for ${elapsed(operation.startedAt, now)}.` : took(operation.startedAt, phases)}</p>
            </div>
            <span className="op-state" role="status">{STATE_TEXT[state]}</span>
            {simulated && <span className="sim-note">Simulated. Nothing runs.</span>}
            {state !== "running" && state !== "slow" && <button type="button" className="button small" onClick={() => ops.dismiss(operation.id)}>Close</button>}
          </header>
          {(state === "succeeded" || state === "failed") && <ResultTable phases={phases} now={now} />}
          {state !== "running" && state !== "slow" && (
            <>
              <footer className="op-foot">
                <a className="button small primary" href={doneHref(operation, credential)} onClick={() => ops.dismiss(operation.id)}>Done</a>
                {state === "needs-you" && <span className="sub">Restart the workload above to load the new value.</span>}
              </footer>
            </>
          )}
          {(state === "running" || state === "slow" || state === "needs-you") && <ol className="op-phases">
            {phases.map((phase) => (
              <li key={phase.key} className={`op-phase op-phase-${phase.state}`}>
                <StatusMark state={phase.state} />
                <div className="op-phase-body">
                  <span className="op-phase-label">{phase.label}</span>
                  <span className="op-phase-detail">{phase.detail}</span>
                </div>
                <span className="op-phase-at">{phase.at ? formatTime(phase.at, now) : ""}</span>
                {phase.restart && me.actions && (
                  <ActionButton
                    label={`Restart ${phase.restart.name}`}
                    request={{ action: "restart", kind: phase.restart.kind ?? "Deployment", namespace: phase.restart.namespace ?? "", name: phase.restart.name }}
                  />
                )}
              </li>
            ))}
          </ol>}
        </section>
      ))}
    </div>
  );
}

/**
 * A line for each operation started away from its credential page, such as the Sync on the Overview.
 * The credential page shows the full card instead. Each line links to the object and can be closed.
 */
export function OperationNotices() {
  const ops = useContext(OperationsContext);
  const me = useContext(SessionContext);
  const [now, setNow] = useState(() => nowDate());
  const keep = me.simulated ? SIMULATED_NOTICE_MS : NOTICE_MS;
  const list = (ops?.operations ?? []).filter((operation) => now.getTime() - Date.parse(operation.startedAt) < keep);
  const showing = list.length > 0;
  useEffect(() => {
    if (!showing) return;
    const tick = window.setInterval(() => setNow(nowDate()), 500);
    return () => window.clearInterval(tick);
  }, [showing]);
  if (!ops || !showing) return null;
  const verb = (operation: Operation) => (operation.action === "sync" ? "Sync" : "Restart");
  const where = (operation: Operation) => refName(operation.target);
  const text = (operation: Operation) => {
    const age = now.getTime() - Date.parse(operation.startedAt);
    if (!me.simulated) return `${verb(operation)} requested for ${where(operation)} by ${operation.user} at ${formatTime(operation.startedAt, now)}.`;
    return age < SIMULATED_SETTLE_MS ? `${verb(operation)} of ${where(operation)} is running.` : `${verb(operation)} of ${where(operation)} finished.`;
  };
  const href = (operation: Operation) => (operation.action === "sync" && operation.target.namespace ? secretHref(operation.target.namespace, operation.target.name) : "");
  return (
    <ul className="op-notices" aria-label="Recent actions">
      {list.map((operation) => (
        <li key={operation.id} className="op-notice" role="status">
          <span>{text(operation)}{me.simulated && " Simulated, nothing runs."}</span>
          {href(operation) && <a href={href(operation)}>Open it</a>}
          <button type="button" className="button small" onClick={() => ops.dismiss(operation.id)}>Close</button>
        </li>
      ))}
    </ul>
  );
}
