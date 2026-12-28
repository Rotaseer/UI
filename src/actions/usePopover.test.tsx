import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { usePopover } from "./usePopover";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Probe() {
  const { open, setOpen, style, triggerRef, popRef } = usePopover({ width: 300 });
  return (
    <div>
      <button ref={triggerRef} onClick={() => setOpen(!open)}>Trigger</button>
      {open && <div ref={popRef} data-left={String(style.left)} data-width={String(style.width)}><input aria-label="inside" /></div>}
    </div>
  );
}

describe("usePopover", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });
  function render() {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<Probe />));
  }
  const trigger = () => container.querySelector("button")!;

  it("opens, keeps the width and stays inside the window", () => {
    render();
    act(() => trigger().click());
    const pop = container.querySelector<HTMLElement>("[data-left]")!;
    expect(pop.dataset.width).toBe("300");
    expect(Number(pop.dataset.left)).toBeGreaterThanOrEqual(8);
  });

  it("closes on a click outside but not inside", () => {
    render();
    act(() => trigger().click());
    act(() => { container.querySelector("input")!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); });
    expect(container.querySelector("[data-left]")).not.toBeNull();
    act(() => { document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); });
    expect(container.querySelector("[data-left]")).toBeNull();
  });

  it("closes on Escape, marks it handled and returns focus", () => {
    render();
    act(() => trigger().click());
    const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    act(() => { document.dispatchEvent(event); });
    expect(event.defaultPrevented).toBe(true);
    expect(container.querySelector("[data-left]")).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it("closes when the page scrolls outside it", () => {
    render();
    act(() => trigger().click());
    act(() => { window.dispatchEvent(new Event("scroll")); });
    expect(container.querySelector("[data-left]")).toBeNull();
  });
});
