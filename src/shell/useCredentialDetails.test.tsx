import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import rawFixture from "../demo/fixture.json";
import type { Fixture } from "../types";
import { DETAIL_LIMIT, idsToLoad, useCredentialDetails } from "./useCredentialDetails";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const fixture = rawFixture as unknown as Fixture;

function Probe({ enabled }: { enabled: boolean }) {
  const { details, complete } = useCredentialDetails(fixture.credentials, enabled);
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
  function show(enabled: boolean) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    return act(async () => root.render(<Probe enabled={enabled} />));
  }

  it("loads one detail per credential and reports when it is complete", async () => {
    const fetchMock = vi.fn(async (input: unknown) => {
      const id = String(input).split("/").pop()!;
      return new Response(JSON.stringify({ credential: fixture.details[id] }), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    vi.stubGlobal("fetch", fetchMock);
    await show(true);
    await act(async () => {});
    const withBindings = fixture.credentials.filter((item) => item.bindingCount > 0).length;
    expect(container.querySelector("p")!.textContent).toBe(String(withBindings));
    expect(container.querySelector("p")!.getAttribute("data-complete")).toBe("true");
    expect(fetchMock).toHaveBeenCalledTimes(withBindings);
  });

  it("does nothing when it is off", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await show(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(container.querySelector("p")!.getAttribute("data-complete")).toBe("false");
  });

  it("keeps going when one detail fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })));
    await show(true);
    await act(async () => {});
    expect(container.querySelector("p")!.getAttribute("data-complete")).toBe("true");
    expect(container.querySelector("p")!.textContent).toBe("0");
  });

  it("caps how many it asks for", () => {
    const many = Array.from({ length: DETAIL_LIMIT + 10 }, (_, index) => ({ ...fixture.credentials[0], id: `id${index}` }));
    expect(idsToLoad(many)).toHaveLength(DETAIL_LIMIT);
    expect(idsToLoad(undefined)).toEqual([]);
    expect(idsToLoad([{ ...fixture.credentials[0], bindingCount: 0 }])).toEqual([]);
  });
});
