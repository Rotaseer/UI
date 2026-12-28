import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { SessionContext } from "../../actions";
import type { SourceSummary } from "../../types";
import { SourceEdit } from "./SourceEdit";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ns: SourceSummary = { kind: "SecretSource", namespace: "ledger", name: "kv", provider: "azure", location: "x", ready: "True", authMethod: "workloadIdentity", syncedSecretCount: 1 };
const cluster: SourceSummary = { ...ns, kind: "ClusterSecretSource", namespace: undefined, name: "wide" };

describe("SourceEdit", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => { act(() => root.unmount()); container.remove(); });
  function show(source: SourceSummary) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<SessionContext.Provider value={{ actions: false, signedIn: false }}><SourceEdit source={source} /></SessionContext.Provider>));
  }

  it("shows the edit button for a namespaced source", () => {
    show(ns);
    expect(container.querySelector("button")!.textContent).toBe("Edit SecretSource");
  });

  it("shows the kubectl way for a cluster wide source", () => {
    show(cluster);
    const button = container.querySelector("button")!;
    expect(button.textContent).toBe("Edit ClusterSecretSource");
    act(() => button.click());
    expect(document.body.textContent).toContain("kubectl apply");
  });
});
