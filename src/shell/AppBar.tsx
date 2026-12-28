import { useContext } from "react";
import { SessionContext } from "../actions";
import { useActionMode } from "../actions/useActionMode";
import { clockTime } from "../format";
import { Icon } from "../icons";
import { ThemeButton } from "./ThemeButton";
import "./shell.css";

export interface Crumb { label: string; href?: string }
export type Density = "comfortable" | "compact";

interface Props {
  crumbs: Crumb[];
  refreshedAt?: number;
  demo: boolean;
  density: Density;
  onDensity: (density: Density) => void;
  onRefresh: () => void;
  onHelp: () => void;
}

export function refreshedText(demo: boolean, refreshedAt?: number): string {
  if (demo) return "Demo data";
  if (!refreshedAt) return "Loading";
  return `Last refreshed ${clockTime(refreshedAt)}`;
}

// The top bar of every page: where you are, what the session can do, and the view controls.
export function AppBar({ crumbs, refreshedAt, demo, density, onDensity, onRefresh, onHelp }: Props) {
  const { mode, user } = useActionMode();
  const me = useContext(SessionContext);
  const signOut = async () => {
    await fetch("/auth/logout", { method: "POST", credentials: "same-origin", headers: { "X-Rotaseer-Csrf": me.csrf ?? "" } });
    window.location.reload();
  };

  return (
    <div className="appbar">
      <nav className="appbar-crumbs" aria-label="Breadcrumb">
        <ol>{crumbs.map((crumb, index) => <li key={index} aria-current={index === crumbs.length - 1 ? "page" : undefined}>{crumb.href ? <a href={crumb.href}>{crumb.label}</a> : crumb.label}</li>)}</ol>
      </nav>
      <div className="appbar-end">
        {/* Not a live region: it changes on every poll and a screen reader would read it out each time. */}
        <span className="appbar-refreshed">{refreshedText(demo, refreshedAt)}</span>
        {!demo && (
          <button type="button" className="appbar-icon appbar-refresh" aria-label="Refresh now" title="Refresh now" onClick={onRefresh}><Icon name="refresh" /></button>
        )}
        <button
          type="button"
          className="appbar-density"
          aria-pressed={density === "compact"}
          title={density === "compact" ? "Switch to roomy rows" : "Switch to compact rows"}
          onClick={() => onDensity(density === "compact" ? "comfortable" : "compact")}
        >
          {density === "compact" ? "Compact rows" : "Roomy rows"}
        </button>
        <ThemeButton />
        <button type="button" className="appbar-icon appbar-help" aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)" onClick={onHelp}>?</button>

        {mode === "off" && (
          <a className="chip chip-off" href="#/scope" title="Actions are off on this server. Open Scope to see how to turn them on.">
            <Icon name="lock" /><span>Actions off</span>
          </a>
        )}
        {mode === "simulated" && (
          <span className="chip chip-sim" title="The buttons run on demo data. Nothing is changed.">
            <Icon name="terminal" /><span>Simulated, nothing is changed</span>
          </span>
        )}
        {mode === "live" && <a className="chip chip-on" href="#/scope" title="Changes run as you, after a dry run and a confirm."><Icon name="sync" /><span>Actions on</span></a>}

        {mode === "simulated" && <span className="session-chip"><span className="session-avatar" aria-hidden="true">D</span><span className="session-user">Simulated session</span></span>}
        {mode === "live" && (
          <span className="session-chip">
            <span className="session-avatar" aria-hidden="true">{(user ?? "?").charAt(0).toUpperCase()}</span>
            <span className="session-user" title={me.groups?.length ? `Groups: ${me.groups.join(", ")}` : undefined}>Signed in as {user}</span>
            <button type="button" className="button small" onClick={signOut}>Sign out</button>
          </span>
        )}
        {mode === "signed-out" && (
          <a className="button small primary sign-in" href="/auth/login"><Icon name="signIn" /><span>Sign in</span></a>
        )}
      </div>
    </div>
  );
}
