import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { SessionContext, type Me } from "../actions";
import { modeOf, useActionMode } from "./useActionMode";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Probe() {
  const state = useActionMode();
  return <p data-mode={state.mode} data-enabled={String(state.enabled)} data-user={state.user}>{state.reason}</p>;
}

describe("useActionMode", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });
  function read(me: Me, wrap: (node: ReactNode) => ReactNode = (node) => node) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(wrap(<SessionContext.Provider value={me}><Probe /></SessionContext.Provider>)));
    const p = container.querySelector("p")!;
    return { mode: p.dataset.mode, enabled: p.dataset.enabled, user: p.dataset.user, reason: p.textContent };
  }

  it("is live when actions are on and someone is signed in", () => {
    expect(read({ actions: true, signedIn: true, user: "ana@example.com" })).toEqual({ mode: "live", enabled: "true", user: "ana@example.com", reason: "" });
  });
  it("is signed-out when actions are on and nobody is signed in", () => {
    expect(read({ actions: true, signedIn: false })).toMatchObject({ mode: "signed-out", enabled: "false", reason: "Sign in to run this" });
  });
  it("is off when the server has actions off", () => {
    expect(read({ actions: false, signedIn: false })).toMatchObject({ mode: "off", enabled: "false", reason: "Actions are off on this server. Run this in your terminal." });
  });
  it("is simulated in the demo and stays enabled", () => {
    expect(read({ actions: true, signedIn: true, user: "demo@rotaseer.example", simulated: true })).toMatchObject({ mode: "simulated", enabled: "true", reason: "Simulated, nothing is changed" });
  });
  it("modeOf puts simulated first", () => {
    expect(modeOf({ actions: false, signedIn: false, simulated: true })).toBe("simulated");
  });
});
