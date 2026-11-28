import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActionButton, SessionContext, SessionChip, type Me } from "./actions";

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
    expect(container.textContent).toContain("Done.");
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
});
