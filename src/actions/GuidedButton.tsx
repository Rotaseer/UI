import { useId } from "react";
import { Icon, type IconName } from "../icons";
import { CliBlock, type CliWatch } from "./CliBlock";
import type { CliCommand } from "./commands";
import { useActionMode } from "./useActionMode";
import { usePopover } from "./usePopover";
import "./actions.css";

interface Props {
  label: string;
  command: CliCommand | string;
  why?: string;
  watch?: CliWatch;
  /** The button stays visible and says why it cannot be used. */
  disabledReason?: string;
  /** True, or a list of blockers, when the step must wait. The command stays hidden. */
  locked?: boolean | string[];
  tone?: "default" | "primary" | "danger";
  icon?: IconName;
}

/**
 * A button for a step that only the CLI can do, such as writing a new version.
 * It opens a small panel with the command, a Copy button and a live watcher.
 */
export function GuidedButton({ label, command, why, watch, disabledReason, locked, tone = "default", icon = "terminal" }: Props) {
  const id = useId();
  const { open, setOpen, style, triggerRef, popRef } = usePopover();
  const { mode } = useActionMode();
  const blockers = Array.isArray(locked) ? locked : [];
  const isLocked = !!locked;
  const parsed: CliCommand = typeof command === "string" ? { command, output: "" } : command;
  const blocked = isLocked || !!disabledReason;

  return (
    <span className="guided">
      <button
        ref={triggerRef}
        type="button"
        className={`button small guided-button guided-${tone}${blocked ? " is-disabled" : ""}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-disabled={blocked || undefined}
        title={disabledReason ?? (isLocked ? "Locked until the proof allows it" : "Shows the command to run in your terminal")}
        onClick={() => setOpen(!open)}
      >
        <Icon name={isLocked ? "lock" : icon} />
        <span>{label}</span>
      </button>
      {open && (
        <div id={id} ref={popRef} className="pop" style={style} role="dialog" aria-label={label}>
          {isLocked && (
            <>
              <p className="pop-title"><Icon name="lock" /> Locked for now</p>
              {blockers.length > 0 ? (
                <>
                  <p className="pop-caption">Keep the old version until these clear.</p>
                  <ul className="pop-list">{blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul>
                </>
              ) : <p className="pop-caption">{disabledReason ?? "The proof does not allow this yet."}</p>}
            </>
          )}
          {!isLocked && disabledReason && <p className="pop-caption">{disabledReason}</p>}
          {!isLocked && !disabledReason && (
            <>
              <p className="pop-title">{label}</p>
              <p className="pop-caption">Run this in your terminal. Copy it, then watch the result here.</p>
              {mode === "simulated" && <p className="sim-note">Simulated. Nothing runs here. In the demo, Next in the story bar shows the result of this step.</p>}
              <CliBlock command={parsed.command} output={parsed.output} why={why} watch={watch} />
            </>
          )}
        </div>
      )}
    </span>
  );
}
