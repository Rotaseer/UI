import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActionRunnerContext, SessionContext, type Me } from "../actions";
import { ManagedBanner } from "./ManagedBanner";
import { useManifest } from "./useManifest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Probe() {
  const state = useManifest("SyncedSecret", "payments", "stripe-api-key");
  return <p id="out">{state.step === "ready" ? `ready:${state.managed ?? "none"}` : state.step}</p>;
}

describe("useManifest", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => { act(() => root.unmount()); container.remove(); });
  async function show(me: Me, manifest: ReturnType<typeof vi.fn>) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    const runner = { run: vi.fn(), manifest } as never;
    await act(async () => root.render(
      <SessionContext.Provider value={me}><ActionRunnerContext.Provider value={runner}><Probe /></ActionRunnerContext.Provider></SessionContext.Provider> as ReactNode,
    ));
  }

  it("stays idle and reads nothing when actions are off", async () => {
    const manifest = vi.fn();
    await show({ actions: false, signedIn: false }, manifest);
    expect(container.textContent).toBe("off");
    expect(manifest).not.toHaveBeenCalled();
  });

  it("reads the manifest and reports the GitOps owner when actions run", async () => {
    const manifest = vi.fn(async () => ({ outcome: "allowed", manifest: "kind: SyncedSecret", managed: "Argo CD" }));
    await show({ actions: true, signedIn: true, user: "dev", csrf: "c" }, manifest);
    expect(manifest).toHaveBeenCalledWith("SyncedSecret", "payments", "stripe-api-key");
    expect(container.textContent).toBe("ready:Argo CD");
  });

  it("settles on a failed read instead of hanging", async () => {
    const manifest = vi.fn(async () => { throw new Error("down"); });
    await show({ actions: true, signedIn: true, user: "dev", csrf: "c" }, manifest);
    expect(container.textContent).toBe("ready:none");
  });
});

describe("ManagedBanner", () => {
  it("renders nothing without an owner and names the owner otherwise", () => {
    const holder = document.createElement("div");
    document.body.append(holder);
    const r = createRoot(holder);
    act(() => r.render(<ManagedBanner object="a/b" />));
    expect(holder.innerHTML).toBe("");
    act(() => r.render(<ManagedBanner owner="Argo CD" object="a/b" />));
    expect(holder.textContent).toContain("Managed by Argo CD. Change it in Git.");
    expect(holder.querySelector("code")!.textContent).toBe("a/b");
    act(() => r.unmount());
    holder.remove();
  });
});
