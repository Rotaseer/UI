import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActionButton, EditButton, SessionContext, SessionChip, templateFor, type Me } from "./actions";
import { StepAction } from "./CredentialPage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const request = { action: "restart" as const, kind: "Deployment", namespace: "billing", name: "orders-api" };
const signedIn: Me = { actions: true, signedIn: true, user: "ana@example.com", csrf: "c1" };

describe("dashboard actions", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  function render(me: Me) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<SessionContext.Provider value={me}><SessionChip /><ActionButton label="Restart" request={request} /></SessionContext.Provider>));
  }

  const button = (text: string) => [...container.querySelectorAll("button")].find((b) => b.textContent === text);

  function stubFetch(...outcomes: string[]) {
    const calls: Array<{ body: Record<string, unknown>; csrf: string }> = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      calls.push({ body, csrf: (init.headers as Record<string, string>)["X-Rotaseer-Csrf"] });
      const outcome = outcomes[calls.length - 1];
      return new Response(JSON.stringify({ outcome, dryRun: body.dryRun, change: "Restart the pods of Deployment billing/orders-api" }), { status: outcome === "forbidden" ? 403 : 200 });
    }));
    return calls;
  }

  it("shows nothing when actions are off", () => {
    render({ actions: false, signedIn: false });
    expect(container.textContent).toBe("");
  });

  it("asks to sign in first", () => {
    render({ actions: true, signedIn: false });
    const links = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(links).toEqual(["/auth/login", "/auth/login"]);
  });

  it("runs a dry run, then applies only after confirm", async () => {
    const calls = stubFetch("allowed", "applied");
    render(signedIn);
    expect(container.textContent).toContain("ana@example.com");
    await act(async () => button("Restart")!.click());
    expect(calls).toHaveLength(1);
    expect(calls[0].body.dryRun).toBe(true);
    expect(calls[0].csrf).toBe("c1");
    expect(container.textContent).toContain("Restart the pods of Deployment billing/orders-api");
    expect(container.textContent).toContain("Runs as ana@example.com");
    await act(async () => button("Confirm")!.click());
    expect(calls).toHaveLength(2);
    expect(calls[1].body.dryRun).toBe(false);
    expect(container.textContent).toContain("Applied.");
  });

  it("offers no confirm when RBAC refuses", async () => {
    const calls = stubFetch("forbidden");
    render(signedIn);
    await act(async () => button("Restart")!.click());
    expect(container.textContent).toContain("does not allow this");
    expect(button("Confirm")).toBeUndefined();
    expect(calls).toHaveLength(1);
  });

  it("cancel applies nothing", async () => {
    const calls = stubFetch("allowed");
    render(signedIn);
    await act(async () => button("Restart")!.click());
    await act(async () => button("Cancel")!.click());
    expect(calls).toHaveLength(1);
    expect(button("Restart")).toBeDefined();
  });

  function renderNode(node: React.ReactNode) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<SessionContext.Provider value={signedIn}>{node}</SessionContext.Provider>));
  }

  function stubEdit(results: Array<Record<string, unknown>>) {
    const posts: Array<Record<string, unknown>> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith("/api/v1/manifest")) {
        return new Response(JSON.stringify({ outcome: "allowed", manifest: "kind: SyncedSecret\n", resourceVersion: "7" }));
      }
      posts.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify(results[posts.length - 1]));
    }));
    return posts;
  }

  it("edits with a diff and applies the checked version", async () => {
    const posts = stubEdit([
      { outcome: "allowed", dryRun: true, change: "Edit SyncedSecret billing/orders-db", diff: "- a\n+ b\n", resourceVersion: "7" },
      { outcome: "applied", dryRun: false, change: "Edit SyncedSecret billing/orders-db" },
    ]);
    renderNode(<EditButton kind="SyncedSecret" namespace="billing" name="orders-db" />);
    await act(async () => button("Edit SyncedSecret")!.click());
    expect(container.querySelector("textarea")!.value).toBe("kind: SyncedSecret\n");
    await act(async () => button("Check change")!.click());
    expect(posts[0]).toMatchObject({ action: "apply", dryRun: true, name: "orders-db" });
    expect(container.querySelector(".diff-add")!.textContent).toContain("+ b");
    await act(async () => button("Confirm")!.click());
    expect(posts[1]).toMatchObject({ dryRun: false, resourceVersion: "7" });
    expect(container.textContent).toContain("Applied.");
  });

  it("offers no confirm for an object a GitOps tool manages", async () => {
    stubEdit([{ outcome: "allowed", dryRun: true, change: "Edit", diff: "+ b\n", resourceVersion: "7", managed: "Argo CD" }]);
    renderNode(<EditButton kind="SyncedSecret" namespace="billing" name="orders-db" />);
    await act(async () => button("Edit SyncedSecret")!.click());
    await act(async () => button("Check change")!.click());
    expect(container.textContent).toContain("Argo CD manages this object");
    expect(button("Confirm")).toBeUndefined();
  });

  it("takes over fields only after a second check", async () => {
    const posts = stubEdit([
      { outcome: "conflict", dryRun: true, change: "Edit", diff: "Apply failed with 1 conflict: conflict with \"kubectl-client-side-apply\": .spec.refreshInterval" },
      { outcome: "allowed", dryRun: true, change: "Edit, taking over", diff: "- a\n+ b\n", resourceVersion: "7" },
      { outcome: "applied", dryRun: false, change: "Edit" },
      { outcome: "allowed", dryRun: true, change: "Edit", resourceVersion: "8" },
    ]);
    renderNode(<EditButton kind="SyncedSecret" namespace="billing" name="orders-db" />);
    await act(async () => button("Edit SyncedSecret")!.click());
    await act(async () => button("Check change")!.click());
    expect(button("Confirm")).toBeUndefined();
    await act(async () => button("Take over these fields")!.click());
    expect(posts[1]).toMatchObject({ dryRun: true, takeOver: true });
    await act(async () => button("Confirm")!.click());
    expect(posts[2]).toMatchObject({ dryRun: false, takeOver: true, resourceVersion: "7" });
    expect(posts[0].takeOver).toBeUndefined();
    await act(async () => button("Close")!.click());
    await act(async () => button("Edit SyncedSecret")!.click());
    await act(async () => button("Check change")!.click());
    expect(posts[3].takeOver).toBeUndefined();
  });

  it("creates from a template in a chosen namespace", async () => {
    const posts = stubEdit([{ outcome: "allowed", dryRun: true, change: "Create", resourceVersion: "new" }]);
    renderNode(<EditButton kind="SecretSource" namespaces={["billing", "checkout"]} />);
    await act(async () => button("New SecretSource")!.click());
    await act(async () => button("Check change")!.click());
    expect(container.textContent).toContain("valid name");
    expect(posts).toHaveLength(0);
    expect(templateFor("SecretSource", "billing", "aws")).toContain("namespace: billing");
    const select = container.querySelector("select")!;
    const input = container.querySelector(".editor input") as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, "checkout");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "aws");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(container.querySelector("textarea")!.value).toBe(templateFor("SecretSource", "checkout", "aws"));
    await act(async () => button("Check change")!.click());
    expect(posts[0]).toMatchObject({ namespace: "checkout", name: "aws", manifest: templateFor("SecretSource", "checkout", "aws") });
    await act(async () => button("Cancel")!.click());
    await act(async () => button("New SecretSource")!.click());
    expect((container.querySelector(".editor input") as HTMLInputElement).value).toBe("");
  });

  it("puts the right button on each plan step", () => {
    renderNode(<>
      <StepAction kind="force_sync" target={{ kind: "ExternalSecret", namespace: "billing", name: "legacy" }} />
      <StepAction kind="restart" target={{ kind: "Deployment", namespace: "billing", name: "api" }} />
      <StepAction kind="rotate_remote" target={{ kind: "Credential", name: "orders/db" }} />
      <StepAction kind="force_sync" target={{ kind: "ClusterExternalSecret", name: "all" }} />
    </>);
    expect([...container.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Sync now", "Restart"]);
  });
});
