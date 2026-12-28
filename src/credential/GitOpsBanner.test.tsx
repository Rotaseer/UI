import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import rawFixture from "../demo/fixture.json";
import type { Credential, Fixture } from "../types";
import { GITOPS_DEMO } from "../demo/simulate";
import { GitOpsBanner, managedObjects } from "./GitOpsBanner";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const credential = (rawFixture as unknown as Fixture).details["jywg7ybosv6rcfhh"];

function managed(owner: string): Credential {
  return { ...credential, bindings: credential.bindings.map((binding, index) => (index === 0 ? { ...binding, managedBy: owner } : binding)) };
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

  it("shows for the object the generated demo data says Argo CD owns", () => {
    const fixture = rawFixture as unknown as Fixture;
    const owned = Object.values(fixture.details).find((item) => item.bindings.some((binding) => binding.externalSecret.name === GITOPS_DEMO.name && binding.externalSecret.namespace === GITOPS_DEMO.namespace));
    expect(owned).toBeDefined();
    render(owned as Credential);
    expect(container.textContent).toContain(`Managed by ${GITOPS_DEMO.managedBy}. Change it in Git.`);
    expect(container.textContent).toContain(`${GITOPS_DEMO.kind} ${GITOPS_DEMO.namespace}/${GITOPS_DEMO.name}`);
    expect(fixture.secrets.find((item) => item.name === GITOPS_DEMO.name)?.managedBy).toBe(GITOPS_DEMO.managedBy);
  });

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
