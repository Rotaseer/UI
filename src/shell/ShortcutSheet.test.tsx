import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ShortcutSheet } from "./ShortcutSheet";
import { SHORTCUTS } from "./shortcuts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("ShortcutSheet", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });
  function show(onClose: () => void) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<ShortcutSheet onClose={onClose} />));
  }

  it("lists every shortcut in a dialog", () => {
    show(() => {});
    expect(container.querySelector("[role=dialog]")!.getAttribute("aria-labelledby")).toBe("shortcut-title");
    for (const item of SHORTCUTS) expect(container.textContent).toContain(item.label);
    expect(container.querySelectorAll("kbd").length).toBe(SHORTCUTS.reduce((sum, item) => sum + item.keys.length, 0));
  });

  it("closes on Escape, the button and the backdrop", () => {
    const onClose = vi.fn();
    show(onClose);
    act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    act(() => { container.querySelector<HTMLButtonElement>("button")!.click(); });
    act(() => { container.querySelector(".shortcut-backdrop")!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); });
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("moves focus to the heading", () => {
    show(() => {});
    expect(document.activeElement?.id).toBe("shortcut-title");
  });
});
