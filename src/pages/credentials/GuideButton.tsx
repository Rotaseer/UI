import { useId } from "react";
import { ActionGuide } from "../../actions";
import { useActionMode } from "../../actions/useActionMode";
import { usePopover } from "../../actions/usePopover";
import { Icon, type IconName } from "../../icons";

interface Props {
  label: string;
  icon?: IconName;
  /** One or more commands, one per line. */
  command: string;
  /** Replaces the reason of the current mode, for a case that is not about sign in. */
  reason?: string;
  why?: string;
  title?: string;
}

// A button that is not able to run here. It stays visible and opens the terminal way, with Copy.
export function GuideButton({ label, icon = "sync", command, reason, why, title }: Props) {
  const { mode, reason: modeReason } = useActionMode();
  const id = useId();
  const { open, setOpen, style, triggerRef, popRef } = usePopover<HTMLButtonElement, HTMLDivElement>({ width: 440 });
  const said = reason ?? modeReason;
  return (
    <span className="action">
      <button ref={triggerRef} type="button" className="button small action-button action-quiet is-disabled" aria-disabled="true" aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} title={title ?? `${label}. ${said}`} onClick={() => setOpen(!open)}>
        <Icon name={icon} /><span>{label}</span>
      </button>
      {open && (
        <div id={id} ref={popRef} className="pop" style={style} role="dialog" aria-label={`${label}, run in your terminal`}>
          <p className="pop-title">{label}</p>
          <ActionGuide mode={reason ? "live" : mode} reason={said} command={{ command, output: "" }} why={why} />
        </div>
      )}
    </span>
  );
}
