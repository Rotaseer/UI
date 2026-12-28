import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import App, { crumbsFor, navBadges } from "./App";
import rawFixture from "./demo/fixture.json";
import type { Fixture } from "./types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const fixture = rawFixture as unknown as Fixture;

function reply(status: number, body?: unknown): Response {
  return new Response(body === undefined ? "" : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
const list = (items: unknown[]) => reply(200, { items, count: items.length, total: items.length, observedAt: "2026-11-02T10:00:00Z" });

function mockAPI() {
  vi.stubGlobal("fetch", vi.fn(async (input: unknown) => {
    const url = String(input);
    const detail = url.match(/\/credentials\/([a-z2-7]{16})/);
    if (url.endsWith("/rotation")) return reply(404);
    if (url.endsWith("/plan")) return reply(200, { plan: fixture.details[detail![1]].plan });
    if (detail) return reply(200, { credential: fixture.details[detail[1]] });
    if (url.startsWith("/api/v1/credentials/details")) return list(Object.values(fixture.details));
    if (url.startsWith("/api/v1/credentials")) return list(fixture.credentials);
    if (url.startsWith("/api/v1/sources")) return list(fixture.sources);
    if (url.startsWith("/api/v1/secrets")) return list(fixture.secrets);
    if (url.endsWith("/settings")) return reply(200, fixture.settings);
    return reply(404);
  }));
}

describe("shell", () => {
  let container: HTMLDivElement | undefined;
  let root: Root | undefined;
  afterEach(() => {
    if (root) act(() => root!.unmount());
    container?.remove();
    container = root = undefined;
    vi.unstubAllGlobals();
    window.location.hash = "";
  });

  async function open(hash: string) {
    window.scrollTo = () => {};
    window.location.hash = hash;
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root!.render(<App />));
    await act(async () => {});
    return container;
  }

  it("shows counts and a failing dot in the nav from the loaded data", async () => {
    mockAPI();
    const page = await open("");
    const badge = (label: string) => [...page.querySelectorAll("nav a")].find((link) => link.querySelector(".nav-label")!.textContent === label)!.querySelector(".nav-count");
    expect(badge("Sources")!.querySelector("[aria-hidden]:not(.nav-fail)")!.textContent).toBe(String(fixture.sources.length));
    expect(badge("Secrets")!.textContent).toContain(`${fixture.secrets.length} in total`);
    expect(badge("Credentials")!.querySelector(".nav-fail")).not.toBeNull();
    expect(badge("Credentials")!.textContent).toContain("some failing");
    expect(badge("Overview")).toBeNull();
    expect(badge("CLI")).toBeNull();
  });

  it.each(["#/credentials/jywg7ybosv6rcfhh", "#/scope", "#/cli"])("shows the nav counts when %s is the first page opened", async (hash) => {
    mockAPI();
    const page = await open(hash);
    const badge = [...page.querySelectorAll("nav a")].find((link) => link.querySelector(".nav-label")!.textContent === "Secrets")!.querySelector(".nav-count");
    expect(badge?.textContent).toContain(`${fixture.secrets.length} in total`);
  });

  it("shows breadcrumbs, the last refresh time and a refresh button", async () => {
    mockAPI();
    const page = await open("#/credentials");
    const crumbs = page.querySelector(".appbar nav[aria-label=Breadcrumb]")!;
    expect(crumbs.textContent).toBe("Credentials");
    expect(page.querySelector(".appbar-refreshed")!.textContent).toMatch(/^Last refreshed \d/);
    const before = vi.mocked(fetch).mock.calls.length;
    await act(async () => page.querySelector<HTMLButtonElement>(".appbar-refresh")!.click());
    await act(async () => {});
    expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThan(before);
  });

  it("puts the credential name in the breadcrumbs of its page", async () => {
    mockAPI();
    const id = "jywg7ybosv6rcfhh";
    const page = await open(`#/credentials/${id}`);
    const items = [...page.querySelectorAll(".appbar-crumbs li")].map((item) => item.textContent);
    expect(items).toEqual(["Credentials", fixture.details[id].displayName]);
    expect(page.querySelector(".appbar-crumbs a")!.getAttribute("href")).toBe("#/credentials");
  });

  it("opens the credentials list on a verdict from the overview tile", async () => {
    mockAPI();
    const page = await open("#/credentials?verdict=BLOCKED");
    const checked = page.querySelector<HTMLInputElement>("input[name=verdict]:checked")!;
    expect(checked.value).toBe("BLOCKED");
    expect(page.querySelectorAll(".obj-tile").length).toBe(fixture.credentials.filter((item) => item.verdict === "BLOCKED").length);
  });

  it("links the overview tiles to the pages they count", async () => {
    mockAPI();
    const page = await open("");
    const links = [...page.querySelectorAll<HTMLAnchorElement>(".attn-tile a")].map((link) => link.getAttribute("href"));
    expect(links[0]).toBe("#/credentials?verdict=BLOCKED");
    expect(links[1]).toBe("#/credentials?state=inflight");
    expect(links[2]).toBe("#/secrets?ready=failing");
    expect(links[3]).toBe("#/credentials?pods=old");
    expect(links[4]).toBe("#/credentials?state=retire");
  });
});

describe("shell helpers", () => {
  it("builds badges only once the inventory is loaded", () => {
    expect(navBadges(undefined)).toEqual({});
    const badges = navBadges({ sources: fixture.sources, secrets: fixture.secrets, credentials: fixture.credentials });
    expect(badges.credentials).toEqual({ count: fixture.credentials.length, failing: true });
    expect(badges.sources!.count).toBe(fixture.sources.length);
  });

  it("builds crumbs for every kind of page", () => {
    expect(crumbsFor({ page: "overview" })).toEqual([{ label: "Overview" }]);
    expect(crumbsFor({ page: "scope" })).toEqual([{ label: scopeLabel }]);
    expect(crumbsFor({ page: "source", kind: "SecretSource", namespace: "a", name: "b" })).toEqual([{ label: "Sources", href: "#/sources" }, { label: "a/b" }]);
    expect(crumbsFor({ page: "source", kind: "ClusterSecretSource", name: "b" })[1]).toEqual({ label: "b" });
    expect(crumbsFor({ page: "secret", namespace: "a", name: "b" })[1]).toEqual({ label: "a/b" });
    expect(crumbsFor({ page: "credential", id: "x" })[1]).toEqual({ label: "x" });
    expect(crumbsFor({ page: "credential", id: "x" }, "orders")[1]).toEqual({ label: "orders" });
  });
});

const scopeLabel = "Scope";
