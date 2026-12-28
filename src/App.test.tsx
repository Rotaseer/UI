import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { fetchAll, fetchCredential, fetchSecretDetail } from "./api";
import rawFixture from "./demo/fixture.json";
import type { Fixture } from "./types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const fixture = rawFixture as unknown as Fixture;
const id = "jywg7ybosv6rcfhh";
const credential = fixture.details[id];
const rotation = fixture.story[4].rotation;

function reply(status: number, body?: unknown): Response {
  return new Response(body === undefined ? "" : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const list = (items: unknown[]) => reply(200, { items, count: items.length, total: items.length, observedAt: "2026-11-02T10:00:00Z" });

function mockAPI(rotationStatus: () => number = () => 200) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    const detail = url.match(/\/credentials\/([a-z2-7]{16})/);
    if (url.endsWith("/rotation")) return rotationStatus() === 200 ? reply(200, { rotation }) : reply(rotationStatus());
    if (url.endsWith("/plan")) return reply(200, { plan: fixture.details[detail![1]].plan });
    if (detail) return reply(200, { credential: fixture.details[detail[1]] });
    if (url.startsWith("/api/v1/credentials/details")) return list(Object.values(fixture.details));
    if (url.startsWith("/api/v1/credentials")) return list(fixture.credentials);
    if (url.startsWith("/api/v1/sources")) return list(fixture.sources);
    if (url.startsWith("/api/v1/secrets")) return list(fixture.secrets);
    if (url.endsWith("/settings")) return reply(200, fixture.settings);
    return reply(404);
  });
}

describe("live app", () => {
  let container: HTMLDivElement | undefined;
  let root: Root | undefined;
  afterEach(() => {
    if (root) act(() => root!.unmount());
    container?.remove();
    container = root = undefined;
    vi.useRealTimers();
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

  it("treats only a 404 on the rotation route as no rotation", async () => {
    let status = 404;
    mockAPI(() => status);
    expect((await fetchCredential(id)).rotation).toBeNull();
    status = 500;
    await expect(fetchCredential(id)).rejects.toThrow("The API returned 500.");
  });

  it("says the data is old when a reload fails, and clears it once the server answers", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const spy = mockAPI();
    const page = await open("#/");
    expect(page.querySelector(".scope-state")!.textContent).toBe("Connected");
    expect(page.querySelector(".stale-notice")).toBeNull();

    spy.mockImplementation(async () => { throw new TypeError("Failed to fetch"); });
    await act(async () => vi.advanceTimersByTime(30_000));
    await act(async () => {});
    expect(page.querySelector(".stale-notice")!.textContent).toContain("Could not refresh");
    expect(page.querySelector(".stale-notice")!.textContent).toContain("The server could not be reached.");
    expect(page.querySelector(".stale-notice")!.textContent).not.toContain("Failed to fetch");
    expect(page.querySelector(".stale-notice")!.getAttribute("role")).toBe("alert");
    expect(page.querySelector(".scope-state")!.textContent).toBe("Not connected");
    expect(page.querySelector("main")!.textContent).toContain("Needs attention");

    spy.mockRestore();
    mockAPI();
    await act(async () => page.querySelector<HTMLButtonElement>(".stale-notice button")!.click());
    await act(async () => {});
    expect(page.querySelector(".stale-notice")).toBeNull();
    expect(page.querySelector(".scope-state")!.textContent).toBe("Connected");
  });

  it("drops a credential the server no longer has instead of showing it as old", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const spy = mockAPI();
    const page = await open(`#/credentials/${id}`);
    expect(page.querySelector("h1")!.textContent).toContain("orders-db");
    const before = spy.getMockImplementation()!;
    spy.mockImplementation(async (input) => (String(input).includes(`/credentials/${id}`) ? reply(404) : before(input)));
    await act(async () => vi.advanceTimersByTime(30_000));
    await act(async () => {});
    expect(page.textContent).toContain("Back to Credentials");
    expect(page.querySelector(".stale-notice")).toBeNull();
  });

  it("keeps the last rotation when a reload fails", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    let status = 200;
    mockAPI(() => status);
    const page = await open(`#/credentials/${id}`);
    expect(page.querySelector("#receipt")).not.toBeNull();

    status = 500;
    await act(async () => vi.advanceTimersByTime(30_000));
    await act(async () => {});
    expect(page.querySelector("#receipt")).not.toBeNull();
    expect(page.textContent).not.toContain("No rotation seen yet");
  });

  it("opens on the overview and marks the current nav item", async () => {
    mockAPI();
    const page = await open("");
    expect(page.querySelector("h1")!.textContent).toBe("Overview");
    expect(page.querySelector("nav [aria-current=page] .nav-label")!.textContent).toBe("Overview");
    expect([...page.querySelectorAll(".attn-tile")].map((item) => item.getAttribute("data-tile"))).toEqual(["blocked", "inflight", "failing", "oldpods", "retire"]);
    expect([...page.querySelectorAll(".attn-tile .attn-count")].map((item) => item.textContent)).toEqual(["2", "0", "1", "0", "0"]);
    expect([...page.querySelectorAll(".attn-tile a")].map((link) => link.getAttribute("href"))).toEqual(["#/credentials?verdict=BLOCKED", "#/credentials?state=inflight", "#/secrets?ready=failing", "#/credentials?pods=old", "#/credentials?state=retire"]);
    expect(page.querySelector(".attn-tile .attn-detail")!.textContent).toBe("Cannot rotate yet");
    expect(page.querySelector(".story")).toBeNull();
  });

  it("orders the sidebar and navigates with g then a letter, and opens the shortcut sheet with ?", async () => {
    mockAPI();
    const page = await open("");
    expect([...page.querySelectorAll("nav .nav-label")].map((item) => item.textContent)).toEqual(["Overview", "Credentials", "Secrets", "Sources", "Scope", "CLI"]);
    const press = (key: string) => act(() => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); });
    press("g");
    press("s");
    await act(async () => {});
    expect(window.location.hash).toBe("#/secrets");
    press("?");
    expect(document.querySelector("[role=dialog]")).not.toBeNull();
    press("Escape");
    expect(document.querySelector("[role=dialog]")).toBeNull();
  });

  it("shows the Actions off chip with a link to Scope when the server has actions off", async () => {
    mockAPI();
    const page = await open("");
    const chip = page.querySelector<HTMLAnchorElement>(".chip-off");
    expect(chip).not.toBeNull();
    expect(chip!.getAttribute("href")).toBe("#/scope");
  });

  it("collapses the sidebar and remembers it", async () => {
    mockAPI();
    window.localStorage.removeItem("rotaseer.sidebar");
    const page = await open("");
    const toggle = page.querySelector<HTMLButtonElement>(".sidebar-toggle")!;
    expect(page.querySelector(".shell")!.classList.contains("collapsed")).toBe(false);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    await act(async () => toggle.click());
    expect(page.querySelector(".shell")!.classList.contains("collapsed")).toBe(true);
    expect(toggle.getAttribute("aria-label")).toBe("Expand sidebar");
    expect(page.querySelector("nav a")!.getAttribute("title")).toBe("Overview");
    expect(window.localStorage.getItem("rotaseer.sidebar")).toBe("collapsed");
    await act(async () => toggle.click());
    expect(window.localStorage.getItem("rotaseer.sidebar")).toBe("open");
  });

  it("routes to filtered secrets, a source and a SyncedSecret", async () => {
    mockAPI();
    const page = await open("#/secrets?namespace=checkout");
    expect(page.querySelector("nav [aria-current=page] .nav-label")!.textContent).toBe("Secrets");
    // The list is tiles or a table, depending on the secrets page.
    const rows = [...page.querySelectorAll(".obj-tile, .secrets-table tbody tr")];
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain("orders-db");

    await act(async () => { window.location.hash = "#/sources/SecretSource/ledger/ledger-keyvault"; window.dispatchEvent(new HashChangeEvent("hashchange")); });
    await act(async () => {});
    expect(page.querySelector("nav [aria-current=page] .nav-label")!.textContent).toBe("Sources");
    expect(page.querySelector(".callout-failed")!.textContent).toContain("kubectl describe secretsource ledger-keyvault -n ledger");

    await act(async () => { window.location.hash = "#/secrets/checkout/orders-db"; window.dispatchEvent(new HashChangeEvent("hashchange")); });
    await act(async () => {});
    await act(async () => {});
    expect(page.querySelector("h1")!.textContent).toBe("checkout/orders-db");
    await act(async () => (page.querySelector("#tab-button-consumers") as HTMLElement).click());
    expect(page.querySelector("#tab-consumers")!.textContent).toContain("checkout/checkout-api");
    expect(page.querySelector<HTMLAnchorElement>("[aria-labelledby=secret-credentials] a")!.getAttribute("href")).toBe(`#/credentials/${id}`);
  });

  it("shows the CLI page with only the shell calls", async () => {
    const fetch = mockAPI();
    const page = await open("#/cli");
    expect(page.querySelector("h1")!.textContent).toBe("CLI");
    // The page needs nothing; the session, the settings and the inventory for the nav counts are the shell.
    expect(fetch.mock.calls.map(([url]) => String(url).split("?")[0]).sort()).toEqual(["/api/v1/credentials", "/api/v1/me", "/api/v1/secrets", "/api/v1/settings", "/api/v1/sources"]);
  });

  it("never renders a demo value outside the CLI sample", async () => {
    mockAPI();
    for (const hash of ["#/", "#/sources", "#/secrets", "#/credentials", `#/credentials/${id}`, "#/secrets/billing/orders-db", "#/scope"]) {
      const page = await open(hash);
      expect(page.textContent).not.toContain("demo-password-not-real");
      act(() => root!.unmount());
      page.remove();
      root = container = undefined;
    }
  });
});

describe("api", () => {
  it("reads every page of a list", async () => {
    const items = Array.from({ length: 450 }, (_, index) => ({ index }));
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const offset = Number(new URL(String(input), "http://x").searchParams.get("offset"));
      return reply(200, { items: items.slice(offset, offset + 200), total: items.length });
    });
    expect(await fetchAll("/api/v1/secrets")).toHaveLength(450);
    expect(spy).toHaveBeenCalledTimes(3);
    expect(String(spy.mock.calls[1][0])).toBe("/api/v1/secrets?limit=200&offset=200");
  });

  it("joins a SyncedSecret with the credential details it needs", async () => {
    const spy = mockAPI();
    const detail = await fetchSecretDetail("billing", "orders-db");
    expect(detail.found.map(({ binding }) => binding.consumers[0].workload.name)).toEqual(["invoice-worker"]);
    expect(spy.mock.calls.filter(([url]) => String(url).includes("/credentials/"))).toHaveLength(1);
    await expect(fetchSecretDetail("billing", "missing")).rejects.toThrow("not in the current snapshot");
  });
});

it("uses the story credential id", () => {
  expect(credential.displayName).toBe("prod/orders-db");
});
