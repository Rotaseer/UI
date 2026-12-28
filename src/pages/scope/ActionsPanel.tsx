import { useActionMode } from "../../actions/useActionMode";
import { CliBlock } from "../../actions/CliBlock";
import { StatusIcon } from "../../icons";

const STATE: Record<string, { title: string; tone: "ok" | "pending" | "idle"; text: string }> = {
  live: { title: "Actions are on", tone: "ok", text: "Buttons run a dry run first, then ask you to confirm." },
  "signed-out": { title: "Actions are on, you are signed out", tone: "pending", text: "Sign in to run a button. Until then each button shows the terminal way." },
  off: { title: "Actions are off", tone: "idle", text: "The server only reads. Each button shows the command to run in your terminal." },
  simulated: { title: "Simulated session", tone: "pending", text: "This is a demo. Buttons show the full flow, and nothing leaves your browser." },
};

const ENABLE = "scripts/dev-actions.sh up";

// What the buttons can do right now, and how to turn them on. The server never gets write verbs of its own.
export function ActionsPanel() {
  const { mode, user } = useActionMode();
  const state = STATE[mode];
  return (
    <section className="actions-panel" aria-labelledby="actions-title">
      <p id="actions-title" className="actions-title">Dashboard actions</p>
      <p className={`actions-state state-${state.tone}`}>
        <StatusIcon tone={state.tone} /> <strong>{state.title}</strong>
      </p>
      <p>{state.text}</p>
      <dl className="actions-facts">
        <div><dt>Mode</dt><dd>{mode}</dd></div>
        <div><dt>Signed in as</dt><dd>{user ? <code>{user}</code> : "Nobody"}</dd></div>
      </dl>
      <p className="scope-note">Every change runs as the signed-in person, through impersonation, after a dry run and a confirm. The server ServiceAccount has no write verbs and cannot read Secret values. If you cannot change an object in kubectl, you cannot change it here.</p>
      {(mode === "off" || mode === "signed-out") && (
        <div className="actions-enable">
          <p className="actions-title">How to turn actions on</p>
          <p>The server needs actions on and an OIDC sign in. On the local k3d cluster one script sets up both. It is for local use only.</p>
          <CliBlock command={ENABLE} label="Local cluster" />
          <p className="scope-note">The steps, the dev user and the undo are in <code>docs/dev-actions.md</code>. On a real cluster, set the chart values for actions and OIDC.</p>
        </div>
      )}
    </section>
  );
}
