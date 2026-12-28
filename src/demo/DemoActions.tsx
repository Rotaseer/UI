import { useContext, type ReactNode } from "react";
import { ActionRunnerContext, SessionContext, TrackContext, type ActionRunner, type Me } from "../actions";
import { OperationsContext, useOperationsState } from "../operation";
import { simulateManifest, simulateRun } from "./simulate";

export const DEMO_ME: Me = { actions: true, signedIn: true, user: "demo@rotaseer.example", csrf: "demo", simulated: true };

const RUNNER: ActionRunner = { run: (request, dryRun) => simulateRun(request, dryRun), manifest: simulateManifest };

/**
 * Wraps the demo build. Buttons run the full dry run, confirm and operation
 * flow on the demo data. Nothing is sent anywhere.
 */
export function DemoActionProvider({ children }: { children: ReactNode }) {
  const parent = useContext(OperationsContext);
  const own = useOperationsState();
  const operations = parent ?? own;
  const inner = (
    <SessionContext.Provider value={DEMO_ME}>
      <ActionRunnerContext.Provider value={RUNNER}>
        <TrackContext.Provider value={operations.start}>{children}</TrackContext.Provider>
      </ActionRunnerContext.Provider>
    </SessionContext.Provider>
  );
  return parent ? inner : <OperationsContext.Provider value={own}>{inner}</OperationsContext.Provider>;
}
