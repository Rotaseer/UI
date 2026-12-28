import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

vi.mock("./api", async (importOriginal) => ({ ...(await importOriginal<typeof import("./api")>()), DEMO_MODE: true }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("shows the step bar in the demo and calls no API", async () => {
  const fetch = vi.spyOn(globalThis, "fetch");
  window.scrollTo = () => {};
  const { default: App } = await import("./App");
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<App />));
  expect(container.querySelector(".story")).not.toBeNull();
  expect(container.textContent).toContain("Step 1 of 5");
  expect(container.textContent).toContain("Demo data");
  expect(fetch).not.toHaveBeenCalled();
  act(() => root.unmount());
  container.remove();
});
