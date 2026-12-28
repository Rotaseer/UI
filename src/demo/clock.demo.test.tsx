import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { nowMs, resetClock } from "../clock";
import { formatTime } from "../format";

vi.mock("../api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../api")>()), DEMO_MODE: true }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => resetClock());

const wait = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

async function until(check: () => boolean, ms = 4000) {
  for (let waited = 0; !check(); waited += 100) {
    if (waited > ms) throw new Error("timed out");
    await wait(100);
  }
}

const button = (root: HTMLElement, text: string) => [...root.querySelectorAll("button")].find((item) => item.textContent === text);
const lastSync = (root: HTMLElement) => root.querySelector("main")!.textContent!.match(/Last sync ?([^L]*?)(?=Last change|$)/)?.[1]?.trim();

it("runs the pages, the story and a simulated sync on one clock", async () => {
  window.scrollTo = () => {};
  window.location.hash = "#/";
  const { default: App } = await import("../App");
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<App />));

  // The overview observed the cluster at the time the demo clock shows.
  expect(container.textContent).toContain(`Observed at ${formatTime(new Date(nowMs()).toISOString())}.`);

  await act(async () => { window.location.hash = "#/secrets/fraud/fraud-model-keys"; window.dispatchEvent(new HashChangeEvent("hashchange")); });
  await until(() => !!button(container, "Sync now"));
  act(() => button(container, "Sync now")!.click());
  await until(() => !!button(container, "Confirm"));
  const initial = lastSync(container);
  const before = nowMs();
  act(() => button(container, "Confirm")!.click());
  await until(() => lastSync(container) !== initial, 5000);

  // The sync landed today on the demo clock, not a day away from the page.
  const shown = lastSync(container)!;
  expect(shown).toMatch(/^\d{2}:\d{2}/);
  const synced = new Date(before + 1500);
  expect([formatTime(synced.toISOString()), formatTime(new Date(synced.getTime() + 60_000).toISOString())]).toContain(shown.slice(0, 5));

  act(() => root.unmount());
  container.remove();
});
