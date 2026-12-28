import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActionButton, ActionRunnerContext, EditButton, ModeChip, SessionContext, SessionChip, templateFor, type Me } from "./actions";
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

  it("renders the button with a reason and the terminal command when actions are off", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    render({ actions: false, signedIn: false });
    const restart = button("Restart")!;
    expect(restart.getAttribute("aria-disabled")).toBe("true");
    expect(restart.title).toContain("Actions are off on this server. Run this in your terminal.");
    expect(container.textContent).toContain("Actions off");
    await act(async () => restart.click());
    expect(container.querySelector("[data-testid=action-reason]")!.textContent).toContain("Run this in your terminal.");
    expect(container.querySelector("[data-testid=action-reason] a")!.getAttribute("href")).toBe("#/scope");
    expect(container.querySelector(".cli-body")!.textContent).toContain("kubectl rollout restart deployment/orders-api -n billing");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("asks to sign in first and still shows the command", async () => {
    render({ actions: true, signedIn: false });
    expect(button("Restart")!.getAttribute("aria-disabled")).toBe("true");
    expect(button("Restart")!.title).toContain("Sign in to run this");
    await act(async () => button("Restart")!.click());
    const links = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(links).toContain("/auth/login");
    expect(container.querySelector(".cli-body")!.textContent).toContain("kubectl rollout restart");
  });

  it("runs the whole flow in a simulated session without fetch", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const run = vi.fn(async (_request: unknown, dryRun: boolean) => ({ outcome: dryRun ? "allowed" : "applied", dryRun, change: "Restart the pods of Deployment billing/orders-api" }) as const);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(
      <SessionContext.Provider value={{ actions: true, signedIn: true, user: "demo@rotaseer.example", csrf: "demo", simulated: true }}>
        <ActionRunnerContext.Provider value={{ run, manifest: async () => ({ outcome: "not_found" }) }}>
          <SessionChip />
          <ActionButton label="Restart" request={request} />
        </ActionRunnerContext.Provider>
      </SessionContext.Provider>,
    ));
    expect(container.textContent).toContain("Simulated session");
    expect(button("Restart")!.getAttribute("aria-disabled")).toBeNull();
    await act(async () => button("Restart")!.click());
    expect(container.textContent).toContain("Simulated. Nothing runs.");
    expect(container.textContent).toContain("kubectl rollout restart deployment/orders-api -n billing");
    await act(async () => button("Confirm")!.click());
    expect(run).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain("Applied.");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("shows the command with the output line in the confirm card", async () => {
    stubFetch("allowed");
    render(signedIn);
    await act(async () => button("Restart")!.click());
    expect(container.querySelector(".cli-output")!.textContent).toContain("deployment.apps/orders-api restarted");
  });

  it("renders the icon variant with an accessible name", () => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<SessionContext.Provider value={signedIn}><ActionButton label="Sync orders-db" variant="icon" request={{ action: "sync", kind: "SyncedSecret", namespace: "billing", name: "orders-db" }} /></SessionContext.Provider>));
    expect(container.querySelector("button")!.getAttribute("aria-label")).toBe("Sync orders-db");
    expect(container.querySelector("button")!.textContent).toBe("");
  });

  it("shows the sign out button for a signed in person", () => {
    render(signedIn);
    expect(container.textContent).toContain("Signed in as ana@example.com");
    expect(button("Sign out")).toBeDefined();
  });

  it("offers the edit drawer in the terminal when actions are off", async () => {
    renderOff(<EditButton kind="SyncedSecret" namespace="billing" name="orders-db" />);
    expect(button("Edit SyncedSecret")!.getAttribute("aria-disabled")).toBe("true");
    await act(async () => button("Edit SyncedSecret")!.click());
    expect(container.textContent).toContain("kubectl apply --server-side -f orders-db.yaml -n billing");
    expect(container.querySelector("textarea")).toBeNull();
  });

  it("shows the mode chip only outside live mode", () => {
    renderOff(<ModeChip />);
    expect(container.textContent).toBe("Actions off");
    act(() => root.unmount());
    container.remove();
    renderNode(<ModeChip />);
    expect(container.textContent).toBe("");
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

  function renderOff(node: React.ReactNode) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<SessionContext.Provider value={{ actions: false, signedIn: false }}>{node}</SessionContext.Provider>));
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
    const terminal = () => container.querySelector(".action-confirm")!.textContent ?? "";
    expect(terminal()).toContain("kubectl apply --server-side -f orders-db.yaml");
    expect(terminal()).toContain("Apply failed with conflicts");
    expect(terminal()).not.toContain("serverside-applied");
    await act(async () => button("Take over these fields")!.click());
    expect(posts[1]).toMatchObject({ dryRun: true, takeOver: true });
    expect(terminal()).toContain("kubectl apply --server-side --force-conflicts -f orders-db.yaml -n billing");
    expect(terminal()).toContain("serverside-applied");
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
    const input = container.querySelector(".editor-target input") as HTMLInputElement;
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
    expect((container.querySelector(".editor-target input") as HTMLInputElement).value).toBe("");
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
