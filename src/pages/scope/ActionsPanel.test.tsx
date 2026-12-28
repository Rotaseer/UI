import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { SessionContext, type Me } from "../../actions";
import { ActionsPanel } from "./ActionsPanel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("ActionsPanel", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => { act(() => root.unmount()); container.remove(); });
  function mount(me: Me) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<SessionContext.Provider value={me}><ActionsPanel /></SessionContext.Provider>));
  }

  it("says actions are off and shows how to turn them on", () => {
    mount({ actions: false, signedIn: false });
    expect(container.textContent).toContain("Actions are off");
    expect(container.textContent).toContain("Nobody");
    expect(container.textContent).toContain("scripts/dev-actions.sh up");
    expect(container.textContent).toContain("docs/dev-actions.md");
    expect(container.textContent).toContain("impersonation");
  });

  it("tells a signed out user to sign in", () => {
    mount({ actions: true, signedIn: false });
    expect(container.textContent).toContain("you are signed out");
    expect(container.textContent).toContain("How to turn actions on");
  });

  it("shows the user and no enable steps when actions are live", () => {
    mount({ actions: true, signedIn: true, user: "dev@rotaseer.local" });
    expect(container.textContent).toContain("Actions are on");
    expect(container.querySelector(".actions-facts code")!.textContent).toBe("dev@rotaseer.local");
    expect(container.querySelector(".actions-enable")).toBeNull();
  });

  it("marks the demo as simulated", () => {
    mount({ actions: true, signedIn: true, simulated: true, user: "demo@rotaseer.local" });
    expect(container.textContent).toContain("Simulated session");
    expect(container.textContent).toContain("nothing leaves your browser");
  });
});
