import { useContext } from "react";
import { SessionContext } from "./session";

/**
 * live: the server runs changes as the signed in person.
 * signed-out: actions are on, nobody is signed in.
 * off: the server has actions off, so the terminal is the way.
 * simulated: the demo build, nothing leaves the browser.
 */
export type ActionMode = "live" | "signed-out" | "off" | "simulated";

export const MODE_REASON: Record<ActionMode, string> = {
  live: "",
  "signed-out": "Sign in to run this",
  off: "Actions are off on this server. Run this in your terminal.",
  simulated: "Simulated, nothing is changed",
};

export interface ActionModeState {
  mode: ActionMode;
  /** True when the button can run the dry run flow, live or simulated. */
  enabled: boolean;
  reason: string;
  user: string;
}

export function modeOf(me: { actions: boolean; signedIn: boolean; simulated?: boolean }): ActionMode {
  if (me.simulated) return "simulated";
  if (!me.actions) return "off";
  return me.signedIn ? "live" : "signed-out";
}

export function useActionMode(): ActionModeState {
  const me = useContext(SessionContext);
  const mode = modeOf(me);
  return { mode, enabled: mode === "live" || mode === "simulated", reason: MODE_REASON[mode], user: me.user ?? "" };
}
