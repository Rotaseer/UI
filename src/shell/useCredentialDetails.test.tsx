import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import rawFixture from "../demo/fixture.json";
import type { Credential, CredentialSummary, Fixture } from "../types";
import { idsToLoad, useCredentialDetails } from "./useCredentialDetails";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const fixture = rawFixture as unknown as Fixture;
const withBindings = fixture.credentials.filter((item) => item.bindingCount > 0);

// 60 credentials, more than the 40 the hook used to stop at.
const many: CredentialSummary[] = Array.from({ length: 60 }, (_, index) => ({ ...withBindings[0], id: `id${String(index).padStart(2, "0")}` }));
const detailOf = (id: string): Credential => ({ ...fixture.details[withBindings[0].id], id });

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function Probe({ enabled, credentials }: { enabled: boolean; credentials: CredentialSummary[] }) {
  const { details, complete } = useCredentialDetails(credentials, enabled);
  return <p data-complete={String(complete)}>{Object.keys(details).length}</p>;
}

describe("useCredentialDetails", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });
  async function show(enabled: boolean, credentials: CredentialSummary[] = fixture.credentials) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root.render(<Probe enabled={enabled} credentials={credentials} />));
    await act(async () => {});
    return container.querySelector("p")!;
  }

  it("loads every credential in one request, past the old cap of 40", async () => {
    const fetchMock = vi.fn(async (_input: unknown) => json({ items: many.map((item) => detailOf(item.id)), total: many.length }));
    vi.stubGlobal("fetch", fetchMock);
    const probe = await show(true, many);
    expect(probe.textContent).toBe("60");
    expect(probe.getAttribute("data-complete")).toBe("true");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/^\/api\/v1\/credentials\/details\?limit=200&offset=0$/);
  });

  it("falls back to one request per credential on a server without the route", async () => {
    const fetchMock = vi.fn(async (input: unknown) => {
      const id = String(input).split("?")[0].split("/").pop()!;
      if (id === "details") return json({ error: { code: "invalid_credential_id" } }, 400);
      return json({ credential: detailOf(id) });
    });
    vi.stubGlobal("fetch", fetchMock);
    const probe = await show(true, many);
    expect(probe.textContent).toBe("60");
    expect(probe.getAttribute("data-complete")).toBe("true");
    expect(fetchMock).toHaveBeenCalledTimes(61);
  });

  it("is not complete when one detail fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: unknown) => {
      const id = String(input).split("?")[0].split("/").pop()!;
      if (id === "details") return json({}, 404);
      return id === "id07" ? json({}, 500) : json({ credential: detailOf(id) });
    }));
    const probe = await show(true, many);
    expect(probe.textContent).toBe("59");
    expect(probe.getAttribute("data-complete")).toBe("false");
  });

  it("is not complete when the server fails", async () => {
    const fetchMock = vi.fn(async (_input: unknown) => json({}, 500));
    vi.stubGlobal("fetch", fetchMock);
    const probe = await show(true);
    expect(probe.getAttribute("data-complete")).toBe("false");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does nothing when it is off", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const probe = await show(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(probe.getAttribute("data-complete")).toBe("false");
  });

  it("asks only for credentials with a binding", () => {
    expect(idsToLoad(many)).toHaveLength(60);
    expect(idsToLoad(undefined)).toEqual([]);
    expect(idsToLoad([{ ...fixture.credentials[0], bindingCount: 0 }])).toEqual([]);
  });
});
