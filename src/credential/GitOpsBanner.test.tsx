import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import rawFixture from "../demo/fixture.json";
import type { Credential, Fixture } from "../types";
import { GitOpsBanner, managedObjects } from "./GitOpsBanner";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const credential = (rawFixture as unknown as Fixture).details["jywg7ybosv6rcfhh"];

function managed(owner: string): Credential {
  return { ...credential, bindings: credential.bindings.map((binding, index) => (index === 0 ? ({ ...binding, managedBy: owner } as typeof binding) : binding)) };
}

describe("gitops banner", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });
  function render(item: Credential) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<GitOpsBanner credential={item} />));
  }

  it("renders nothing when no object is managed", () => {
    render(credential);
    expect(container.innerHTML).toBe("");
    expect(managedObjects(credential)).toEqual([]);
  });

  it("says who manages it and to change it in Git", () => {
    render(managed("argocd"));
    expect(container.textContent).toContain("Managed by Argo CD. Change it in Git.");
    expect(container.textContent).toContain("billing/orders-db");
  });

  it("keeps an unknown owner as written", () => {
    expect(managedObjects(managed("Kustomize"))[0].owner).toBe("Kustomize");
  });
});
