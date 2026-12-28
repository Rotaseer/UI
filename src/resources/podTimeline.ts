import type { Tone } from "../pods";
import { podHealth } from "../pods";
import type { Consumer, Pod } from "../types";

// A short story of one pod, built from fields the server already sends. It reads no Kubernetes events.

export interface TimelineEntry {
  id: string;
  at?: string; // entries without a time sort last
  title: string;
  detail?: string;
  tone: Tone;
}

export interface TimelineInput {
  pod: Pod;
  consumer?: Pick<Consumer, "mode" | "reloadHint" | "rolloutComplete">;
  syncedAt?: string; // when the Secret got the version it holds now
  previousVersion?: boolean;
}

export const EVENTS_NOTE = "Kubernetes events are not read by this server.";

function time(iso: string | undefined): number {
  const value = iso ? Date.parse(iso) : Number.NaN;
  return Number.isNaN(value) ? Number.NaN : value;
}

export function podTimeline({ pod, consumer, syncedAt, previousVersion }: TimelineInput): TimelineEntry[] {
  const entries: TimelineEntry[] = [];
  const started = time(pod.startedAt);
  const synced = time(syncedAt);
  const health = podHealth(pod);
  const holdsCopy = !consumer || consumer.mode === "env" || consumer.mode === "envFrom" || consumer.mode === "subPath";

  if (!Number.isNaN(synced)) {
    entries.push({ id: "synced", at: syncedAt, title: "Secret got its current version", detail: previousVersion ? "The version before it is still known." : undefined, tone: "idle" });
  }
  if (!Number.isNaN(started)) {
    entries.push({ id: "started", at: pod.startedAt, title: "Pod started", tone: "idle" });
    if (holdsCopy && !Number.isNaN(synced)) {
      entries.push(started >= synced
        ? { id: "adopted", at: pod.startedAt, title: "Read the new value at start", detail: "It started after the Secret changed.", tone: "ok" }
        : { id: "older", at: syncedAt, title: "Still runs an older value", detail: "It started before the Secret changed. Restart it to pick up the new value.", tone: "pending" });
    } else if (consumer?.mode === "volume") {
      entries.push({ id: "file", at: syncedAt, title: "File follows the Secret", detail: "Whether the app reloads the file depends on the app.", tone: "idle" });
    }
  } else {
    entries.push({ id: "not-started", title: "Not started yet", detail: pod.reason ? `Waiting: ${pod.reason}` : undefined, tone: "pending" });
  }
  if (pod.restarts > 0) {
    entries.push({ id: "restarts", title: `Restarted ${pod.restarts} ${pod.restarts === 1 ? "time" : "times"}`, detail: "A container restart keeps the value the pod already read.", tone: "pending" });
  }
  if (pod.reason && (!pod.ready || health.tone === "failed")) {
    entries.push({ id: "waiting", title: `Now: ${pod.reason}`, tone: health.tone === "failed" ? "failed" : "pending" });
  } else if (!pod.ready && pod.phase === "Running") {
    entries.push({ id: "waiting", title: "Now: not ready", tone: "pending" });
  }
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => {
      const ta = time(a.entry.at);
      const tb = time(b.entry.at);
      if (Number.isNaN(ta) !== Number.isNaN(tb)) return Number.isNaN(ta) ? 1 : -1;
      return (Number.isNaN(ta) ? 0 : ta - tb) || a.index - b.index;
    })
    .map((item) => item.entry);
}
