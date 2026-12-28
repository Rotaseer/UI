import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SessionContext, type Me } from "../actions";
import { AppBar, refreshedText } from "./AppBar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("AppBar", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });
  function show(me: Me, props: Partial<Parameters<typeof AppBar>[0]> = {}) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    const node: ReactNode = (
      <SessionContext.Provider value={me}>
        <AppBar crumbs={[{ label: "Credentials", href: "#/credentials" }, { label: "orders" }]} demo={false} density="comfortable" onDensity={() => {}} onRefresh={() => {}} onHelp={() => {}} refreshedAt={Date.now()} {...props} />
      </SessionContext.Provider>
    );
    act(() => root.render(node));
  }

  it("shows the breadcrumb with the last item as the current page", () => {
    show({ actions: false, signedIn: false });
    expect(container.querySelector("[aria-current=page]")!.textContent).toBe("orders");
    expect(container.querySelector("nav a")!.getAttribute("href")).toBe("#/credentials");
  });

  it("links an Actions off chip to Scope when the server has actions off", () => {
    show({ actions: false, signedIn: false });
    const chip = container.querySelector<HTMLAnchorElement>(".chip-off")!;
    expect(chip.textContent).toBe("Actions off");
    expect(chip.getAttribute("href")).toBe("#/scope");
    expect(container.querySelector(".sign-in")).toBeNull();
  });

  it("offers Sign in when actions are on and nobody is signed in", () => {
    show({ actions: true, signedIn: false });
    expect(container.querySelector(".sign-in")!.getAttribute("href")).toBe("/auth/login");
    expect(container.querySelector(".chip-off")).toBeNull();
  });

  it("names the signed in user and offers Sign out", () => {
    const fetchMock = vi.fn(async () => new Response(""));
    vi.stubGlobal("fetch", fetchMock);
    show({ actions: true, signedIn: true, user: "dev@rotaseer.local", csrf: "token" });
    expect(container.querySelector(".session-user")!.textContent).toBe("Signed in as dev@rotaseer.local");
    expect(container.querySelector(".chip-on")).not.toBeNull();
    vi.unstubAllGlobals();
  });

  it("says Simulated in the demo build", () => {
    show({ actions: true, signedIn: true, user: "demo@rotaseer.example", csrf: "demo", simulated: true } as Me, { demo: true });
    expect(container.querySelector(".chip-sim")!.textContent).toBe("Simulated, nothing is changed");
    expect(container.querySelector(".session-user")!.textContent).toBe("Simulated session");
    expect(container.querySelector(".appbar-refresh")).toBeNull();
    expect(container.querySelector(".appbar-refreshed")!.textContent).toBe("Demo data");
    const refreshed = container.querySelector(".appbar-refreshed")!;
    // It changes on every poll, so it must not be announced.
    expect(refreshed.closest("[role=status], [aria-live]:not([aria-live=off])")).toBeNull();
  });

  it("refreshes, toggles density and opens the shortcut list", () => {
    const onRefresh = vi.fn();
    const onDensity = vi.fn();
    const onHelp = vi.fn();
    show({ actions: false, signedIn: false }, { onRefresh, onDensity, onHelp });
    act(() => { container.querySelector<HTMLButtonElement>(".appbar-refresh")!.click(); });
    act(() => { container.querySelector<HTMLButtonElement>(".appbar-density")!.click(); });
    act(() => { container.querySelector<HTMLButtonElement>(".appbar-help")!.click(); });
    expect(onRefresh).toHaveBeenCalledOnce();
    expect(onDensity).toHaveBeenCalledWith("compact");
    expect(onHelp).toHaveBeenCalledOnce();
  });

  it("formats the refresh text", () => {
    expect(refreshedText(true)).toBe("Demo data");
    expect(refreshedText(false)).toBe("Loading");
    expect(refreshedText(false, Date.now())).toMatch(/^Last refreshed \d/);
    // The same 24 hour clock as the pages, whatever the browser locale.
    expect(refreshedText(false, new Date(2026, 11, 28, 15, 7, 9).getTime())).toBe("Last refreshed 15:07:09");
  });
});
