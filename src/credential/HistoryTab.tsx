import { useMemo } from "react";
import { CliBlock } from "../actions/CliBlock";
import { putCommand } from "../actions/commands";
import { formatTime, refName } from "../format";
import { shortVersion } from "../inventory";
import type { Credential, Rotation } from "../types";
import "./credential.css";

export interface HistoryEvent {
  id: string;
  at: string;
  kind: "rotation" | "synced" | "updated" | "previous";
  title: string;
  object: string;
  version?: string;
}

/** Events newest first. Only versions, times and names, never a value. */
export function historyEvents(credential: Credential, rotation: Rotation | null): HistoryEvent[] {
  const events: HistoryEvent[] = [];
  if (rotation) {
    events.push({ id: `t0:${rotation.id}`, at: rotation.t0, kind: "rotation", title: "New version became current (T0)", object: credential.displayName, version: rotation.newVersion || undefined });
    for (const item of rotation.bindings) {
      if (item.status === "updated" && item.updatedAt) events.push({ id: `upd:${refName(item.externalSecret)}`, at: item.updatedAt, kind: "updated", title: "Updated event", object: refName(item.externalSecret), version: item.version });
    }
  }
  for (const binding of credential.bindings) {
    if (binding.syncedAt && binding.syncedVersion) {
      events.push({ id: `sync:${refName(binding.externalSecret)}:${binding.syncedVersion}`, at: binding.syncedAt, kind: "synced", title: "Synced", object: refName(binding.externalSecret), version: binding.syncedVersion });
    }
  }
  return events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

export function HistoryTab({ credential, rotation, now }: { credential: Credential; rotation: Rotation | null; now: Date }) {
  const events = useMemo(() => historyEvents(credential, rotation), [credential, rotation]);
  const previous = useMemo(() => {
    const rows = credential.bindings.flatMap((binding) => (binding.previousVersion ? [{ object: refName(binding.externalSecret), version: binding.previousVersion }] : []));
    if (rotation?.oldVersion && !rows.some((row) => row.version === rotation.oldVersion)) rows.push({ object: credential.displayName, version: rotation.oldVersion });
    return rows;
  }, [credential, rotation]);
  const put = putCommand({ source: credential.key.storeRef, key: credential.key.key });
  const imported = credential.origin === "eso";
  return (
    <section id="history" aria-labelledby="history-title" className="history">
      <div className="section-head">
        <h2 id="history-title">History</h2>
        <p className="lede">{imported ? "ESO does not report versions, so only the times of its Updated events show here." : "Versions this credential held, with the time each SyncedSecret picked them up."}</p>
      </div>
      {events.length === 0 ? (
        <p className="empty">Nothing recorded yet. A row appears after the first sync or rotation.</p>
      ) : (
        <div className="table-wrap" role="region" aria-label="Version history" tabIndex={0}>
          <table className="history-table">
            <thead><tr><th scope="col">When</th><th scope="col">Event</th><th scope="col">Object</th><th scope="col">Version</th></tr></thead>
            <tbody>
              {events.map((event) => (
                <tr key={event.id} className={`history-${event.kind}`}>
                  <td title={event.at}>{formatTime(event.at, now)}</td>
                  <td>{event.title}</td>
                  <td><code title={event.object}>{event.object}</code></td>
                  <td>{event.version ? <code title={event.version}>{shortVersion(event.version)}</code> : <span className="sub">Not known</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {previous.length > 0 && (
        <p className="sub history-previous">Previous {previous.length === 1 ? "version" : "versions"}: {previous.map((row) => <span key={`${row.object}:${row.version}`}><code title={row.version}>{shortVersion(row.version)}</code> ({row.object}) </span>)}</p>
      )}
      <div className="history-rollback">
        <h3>Roll back</h3>
        <p>Put the old value back with <code>rotaseer put</code>. It writes a new version, so every consumer moves again. Rotaseer never deletes a version.</p>
        <CliBlock command={put.command} label="Roll back" why="Read the old value from your provider, save it to a local file, then run this. The dashboard never takes a value." />
      </div>
    </section>
  );
}
