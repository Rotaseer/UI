import { createContext } from "react";

// Who is using the dashboard and what the server allows. Kept apart from the
// components so the hooks can read it without importing them.

export interface Me {
  actions: boolean;
  signedIn: boolean;
  user?: string;
  groups?: string[];
  csrf?: string;
  /** Set by the demo build. Nothing leaves the browser. */
  simulated?: boolean;
}

export const NO_ACTIONS: Me = { actions: false, signedIn: false };

export const SessionContext = createContext<Me>(NO_ACTIONS);
