import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { useActionMode } from "../../actions/useActionMode";
import { StatusIcon } from "../../icons";
import type { Settings } from "../../types";

type Watch = NonNullable<Settings["eventsWatch"]>;
export type Tone = "ok" | "pending" | "failed" | "idle";

export function watchState(watch: Watch): string {
  switch (watch.state) {
    case "watching": return "watching";
    case "polling": return "polling, the watch is down";
    case "unavailable": return "unavailable";
    case "off": return "off";
    default: return watch.enabled ? "on" : "off";
  }
}

export function watchTone(watch: Watch): Tone {
  switch (watch.state) {
    case "watching": return "ok";
    case "unavailable": return "failed";
    case "polling": case "off": return "pending";
    default: return watch.enabled ? "ok" : "pending";
  }
}

const TONE_RANK: Record<Tone, number> = { idle: 0, ok: 1, pending: 2, failed: 3 };

export interface ScopeCard {
  title: string;
  value: string;
  detail: string;
  tone: Tone;
}

// One card per fact an operator checks first. A part that is not connected gets a warning tone.
export function scopeCards(settings: Settings, simulated = false): ScopeCard[] {
  const { permissions, eventsWatch, syncEventsWatch, verification, persistence, aws } = settings;
  const readOnly = permissions.mode.toLowerCase() === "read-only";
  const watches = [eventsWatch, syncEventsWatch].filter((watch): watch is Watch => Boolean(watch));
  const worst = watches.reduce<Watch | undefined>((acc, watch) => (!acc || TONE_RANK[watchTone(watch)] > TONE_RANK[watchTone(acc)] ? watch : acc), undefined);
  return [
    {
      title: "Mode",
      value: simulated ? "Demo" : readOnly ? "Read-only" : permissions.mode === "actions" ? "Actions" : permissions.mode,
      detail: simulated ? "Buttons run on demo data. Nothing leaves your browser." : permissions.mutationsEnabled ? "Changes run as the signed-in person." : "This server changes nothing.",
      tone: "ok",
    },
    {
      title: "Secret access",
      value: permissions.secretObjectsRequested ? "Requested" : "None",
      detail: permissions.secretObjectsRequested ? "It asks for Secret objects." : "No Secret objects and no values.",
      tone: permissions.secretObjectsRequested ? "failed" : "ok",
    },
    {
      title: "Events watch",
      value: worst ? watchState(worst) : "Not reported",
      detail: worst ? "Rotaseer and ESO events." : "The server did not report a watch.",
      tone: worst ? watchTone(worst) : "idle",
    },
    {
      title: "Verification",
      value: verification ? (verification.enabled ? "On" : "Off") : "Not reported",
      detail: verification?.soak ? `Soak time ${verification.soak}.` : "No soak time set.",
      tone: verification ? (verification.enabled ? "ok" : "pending") : "idle",
    },
    {
      title: "Storage",
      value: persistence ? (persistence.mode === "memory" ? "Memory" : persistence.mode) : "Not reported",
      detail: persistence?.mode === "memory" ? "Data is gone after a restart." : "Data survives a restart.",
      tone: persistence ? (persistence.mode === "memory" ? "pending" : "ok") : "idle",
    },
    {
      title: "AWS metadata",
      value: aws ? (aws.connected ? "Connected" : "Not connected") : "Not reported",
      detail: aws?.message ?? "Used for ESO imports.",
      tone: aws ? (aws.connected ? "ok" : "pending") : "idle",
    },
  ];
}

export function ScopeStrip({ settings }: { settings: Settings }) {
  const { mode } = useActionMode();
  return (
    <div className="status-strip scope-strip" role="list" aria-label="Status">
      {scopeCards(settings, mode === "simulated").map((card) => (
        <div key={card.title} className={`status-card state-${card.tone}`} role="listitem">
          <span className="status-title">{card.title}</span>
          <span className="status-value"><StatusIcon tone={card.tone} />{card.value}</span>
          <span className="status-detail" title={card.detail}>{card.detail}</span>
        </div>
      ))}
    </div>
  );
}

// A yes or no mark with a text label, so the state never relies on color alone.
export function Mark({ yes, children }: { yes: boolean; children?: ReactNode }) {
  return (
    <span className={`mark ${yes ? "mark-yes" : "mark-no"}`}>
      <StatusIcon tone={yes ? "ok" : "failed"} />
      <span className="mark-text">{children ?? (yes ? "Yes" : "No")}</span>
    </span>
  );
}

export interface TabItem { id: string; label: string }

// Tabs with one tab stop. Arrow keys, Home and End move between them.
export function RovingTabs({ tabs, active, onChange, label, prefix }: { tabs: TabItem[]; active: string; onChange: (id: string) => void; label: string; prefix: string }) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = tabs.findIndex((tab) => tab.id === active);
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    onChange(tabs[next].id);
    refs.current[tabs[next].id]?.focus();
  };
  return (
    <div className="tabs" role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          ref={(node) => { refs.current[tab.id] = node; }}
          type="button"
          role="tab"
          id={`${prefix}-tab-${tab.id}`}
          aria-controls={`${prefix}-panel-${tab.id}`}
          aria-selected={active === tab.id}
          tabIndex={active === tab.id ? 0 : -1}
          className="tab"
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
