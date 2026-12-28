import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

vi.mock("../api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../api")>()), DEMO_MODE: true }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const go = (hash: string) => act(async () => { window.location.hash = hash; window.dispatchEvent(new HashChangeEvent("hashchange")); });
const button = (root: HTMLElement, text: string) => [...root.querySelectorAll("button")].find((item) => item.textContent === text)!;
const oldPodsTile = (root: HTMLElement) => [...root.querySelectorAll("main a, main article, main div")].find((item) => /^Pods on an old value/.test(item.textContent!.trim()) && item.textContent!.length < 120)!.textContent!;

it("shows the same story step on the overview and in the tree as on the credential page", async () => {
  window.scrollTo = () => {};
  window.location.hash = "#/";
  const { default: App } = await import("../App");
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<App />));
  expect(oldPodsTile(container)).toContain("Pods on an old value0");

  // Step 3: the new value is synced and two consumers still run the old one.
  await act(async () => button(container, "Next").click());
  await act(async () => button(container, "Next").click());
  await go("#/");
  expect(oldPodsTile(container)).toContain("Pods on an old value2");

  // Step 5: the SyncedSecret nodes hold the new version, like their Secrets.
  await act(async () => button(container, "Next").click());
  await act(async () => button(container, "Next").click());
  const tree = container.querySelector(".map")!;
  const synced = [...tree.querySelectorAll(".node-body")].filter((node) => node.querySelector(".node-kind")?.textContent?.startsWith("SyncedSecret"));
  expect(synced.length).toBeGreaterThan(0);
  for (const node of synced) expect(node.textContent).toContain("7f3c9a2e");

  act(() => root.unmount());
  container.remove();
});
