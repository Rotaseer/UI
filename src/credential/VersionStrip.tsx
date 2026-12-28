import { useMemo } from "react";
import { shortVersion } from "../inventory";
import { age } from "../pods";
import type { Credential, Rotation } from "../types";
import { heldVersion } from "./stepModel";
import "./credential.css";

export type VersionRole = "previous" | "current" | "new";

export interface VersionCard {
  role: VersionRole;
  version: string;
  // SyncedSecrets that hold this version, and the workloads behind them.
  bindings: number;
  workloads: number;
  since?: string;
}

export interface VersionModel {
  tracked: boolean;
  cards: VersionCard[];
  totalBindings: number;
  totalWorkloads: number;
}

/**
 * Previous, current and new version with who holds which. ESO credentials do
 * not carry versions. Without a rotation there is no new version.
 */
export function versionModel(credential: Credential, rotation: Rotation | null): VersionModel {
  const totalBindings = credential.bindings.length;
  const totalWorkloads = credential.bindings.reduce((sum, binding) => sum + binding.consumers.length, 0);
  if (credential.origin === "eso") return { tracked: false, cards: [], totalBindings, totalWorkloads };
  const holders = new Map<string, { bindings: number; workloads: number; since?: string }>();
  for (const binding of credential.bindings) {
    const held = heldVersion(binding, rotation);
    if (!held.version) continue;
    const entry = holders.get(held.version) ?? { bindings: 0, workloads: 0 };
    entry.bindings += 1;
    entry.workloads += binding.consumers.length;
    if (held.at && (!entry.since || held.at < entry.since)) entry.since = held.at;
    holders.set(held.version, entry);
  }
  const card = (role: VersionRole, version: string): VersionCard => ({ role, version, bindings: holders.get(version)?.bindings ?? 0, workloads: holders.get(version)?.workloads ?? 0, since: holders.get(version)?.since });
  const cards: VersionCard[] = [];
  const newVersion = rotation?.newVersion ?? "";
  const oldVersion = rotation?.oldVersion || credential.bindings.find((binding) => binding.previousVersion)?.previousVersion || "";
  if (rotation && newVersion) {
    const settled = totalBindings > 0 && (holders.get(newVersion)?.bindings ?? 0) === totalBindings;
    if (settled) {
      if (oldVersion) cards.push(card("previous", oldVersion));
      cards.push(card("current", newVersion));
    } else {
      const older = oldVersion || [...holders.keys()].find((version) => version !== newVersion) || "";
      if (older) cards.push(card("current", older));
      cards.push(card("new", newVersion));
    }
  } else {
    const [top] = [...holders.entries()].sort((a, b) => b[1].bindings - a[1].bindings);
    if (oldVersion && oldVersion !== top?.[0]) cards.push(card("previous", oldVersion));
    if (top) cards.push(card("current", top[0]));
  }
  return { tracked: true, cards, totalBindings, totalWorkloads };
}

const TITLES: Record<VersionRole, string> = { previous: "Previous", current: "Current", new: "New" };

function plural(count: number, one: string): string {
  return `${count} ${one}${count === 1 ? "" : "s"}`;
}

export function VersionStrip({ credential, rotation, now }: { credential: Credential; rotation: Rotation | null; now: Date }) {
  const model = useMemo(() => versionModel(credential, rotation), [credential, rotation]);
  if (!model.tracked) {
    return (
      <section className="version-strip version-untracked" aria-label="Versions">
        <p><strong>Versions are not tracked for ESO credentials.</strong> ESO does not say which provider version a Secret holds, so the proof stops at what ESO reports. Convert to Rotaseer for exact versions.</p>
      </section>
    );
  }
  if (model.cards.length === 0) {
    return (
      <section className="version-strip version-untracked" aria-label="Versions">
        <p><strong>No version recorded yet.</strong> A SyncedSecret records the provider version after its first sync.</p>
      </section>
    );
  }
  return (
    <section className="version-strip" aria-label="Versions">
      {model.cards.map((card) => (
        <div key={card.role} className={`version-card version-${card.role}`}>
          <span className="version-role">{TITLES[card.role]}</span>
          <code className="version-id" title={card.version}>{shortVersion(card.version)}</code>
          <span className="version-holders">
            {card.role === "new" && card.bindings === 0
              ? "Not synced anywhere yet"
              : `Held by ${card.bindings} of ${plural(model.totalBindings, "SyncedSecret")}, ${card.workloads} of ${plural(model.totalWorkloads, "workload")}`}
          </span>
          {card.since && <span className="version-since" title={card.since}>Since {age(card.since, now)} ago</span>}
        </div>
      ))}
    </section>
  );
}
