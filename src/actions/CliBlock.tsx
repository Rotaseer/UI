import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "../icons";
import { CopyButton } from "../ui";
import "./actions.css";

export interface CliWatch {
  /** True when the cluster shows the result. */
  done: boolean;
  /** Shown while waiting, for example "Waiting for syncedVersion to change". */
  waiting: string;
  /** Shown when done, for example "New version synced". */
  doneText: string;
  /** A reason. When set, the block shows it as a failure. */
  failed?: string;
}

interface Props {
  command: string;
  /** An example of what the command prints. Never a value. */
  output?: string;
  label?: string;
  why?: string;
  watch?: CliWatch;
}

function ago(from: number, now: number): string {
  const seconds = Math.max(0, Math.round((now - from) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  return `${Math.floor(seconds / 60)}m ago`;
}

// A flag such as --overwrite stays whole when the line wraps.
function withFlags(line: string) {
  return line.split(/(\s+)/).map((part, index) => (part.startsWith("-") && part.length > 1 ? <span key={index} className="cli-flag">{part}</span> : part));
}

/** The CLI in the browser: a dark console with the command, Copy and a live status line. */
export function CliBlock({ command, output, label = "Terminal", why, watch }: Props) {
  const id = useId();
  const doneAt = useRef<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const done = !!watch?.done && !watch.failed;

  useEffect(() => {
    if (!done) {
      doneAt.current = null;
      return;
    }
    doneAt.current ??= Date.now();
    setNow(Date.now());
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [done]);

  const lines = command.split("\n");
  const state = !watch ? null : watch.failed ? "failed" : watch.done ? "done" : "waiting";
  return (
    <figure className="cli" aria-labelledby={`${id}-label`}>
      <figcaption className="cli-head">
        <Icon name="terminal" />
        <span id={`${id}-label`} className="cli-label">{label}</span>
        <CopyButton text={command} label="Copy" name={`Copy ${label.toLowerCase()} command`} />
      </figcaption>
      <pre className="cli-body" tabIndex={0} aria-label={`${label} command`}>
        {lines.map((line, index) => (
          <span key={index} className={line.startsWith("#") ? "cli-comment" : "cli-command"}>
            {!line.startsWith("#") && <span className="cli-prompt" aria-hidden="true">$ </span>}{withFlags(line)}{"\n"}
          </span>
        ))}
        {output && <span className="cli-output" title="Example output">{output}{"\n"}</span>}
      </pre>
      {why && <p className="cli-why">{why}</p>}
      {watch && state && (
        <p className={`cli-watch cli-watch-${state}`} role="status">
          {state === "waiting" && <span className="cli-spin" aria-hidden="true" />}
          {state === "done" && <svg className="cli-mark" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 10.5l3 3 7-7" /></svg>}
          {state === "failed" && <svg className="cli-mark" viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 6l8 8M14 6l-8 8" /></svg>}
          <span>
            {state === "waiting" && watch.waiting}
            {state === "done" && <>{watch.doneText} <span className="cli-ago">{doneAt.current ? ago(doneAt.current, now) : "just now"}</span></>}
            {state === "failed" && `Failed: ${watch.failed}`}
          </span>
        </p>
      )}
    </figure>
  );
}
