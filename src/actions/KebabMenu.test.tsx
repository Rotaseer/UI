import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { KebabMenu } from "./KebabMenu";

describe("KebabMenu", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  function render(node: ReactNode) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(node));
  }

  const key = (name: string) => act(async () => { (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true })); });
  const items = (el: Element) => [...el.querySelectorAll("[role=menuitem]")].map((item) => item.textContent);
  const trigger = () => container.querySelector("button[aria-haspopup=menu]") as HTMLButtonElement;
  const open = () => act(async () => trigger().click());

  it("opens a menu, focuses the first item and selects with a click", async () => {
    const onSelect = vi.fn();
    render(<KebabMenu label="Actions for orders-db" items={[{ label: "Sync now", onSelect }, { label: "Edit", onSelect: () => undefined }]} />);
    expect(trigger().getAttribute("aria-label")).toBe("Actions for orders-db");
    expect(container.querySelector("[role=menu]")).toBeNull();
    await open();
    expect(items(container)).toEqual(["Sync now", "Edit"]);
    expect(document.activeElement!.textContent).toBe("Sync now");
    await act(async () => (document.activeElement as HTMLElement).click());
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(container.querySelector("[role=menu]")).toBeNull();
  });

  it("moves with the arrow keys, wraps, and jumps with Home and End", async () => {
    render(<KebabMenu label="m" items={[{ label: "One", onSelect: () => undefined }, { label: "Two", onSelect: () => undefined }, { label: "Three", onSelect: () => undefined }]} />);
    await open();
    await key("ArrowDown");
    expect(document.activeElement!.textContent).toBe("Two");
    await key("End");
    expect(document.activeElement!.textContent).toBe("Three");
    await key("ArrowDown");
    expect(document.activeElement!.textContent).toBe("One");
    await key("ArrowUp");
    expect(document.activeElement!.textContent).toBe("Three");
    await key("Home");
    expect(document.activeElement!.textContent).toBe("One");
  });

  it("closes on Escape and gives focus back", async () => {
    render(<KebabMenu label="m" items={[{ label: "One", onSelect: () => undefined }]} />);
    await open();
    await key("Escape");
    expect(container.querySelector("[role=menu]")).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it("keeps a disabled item in the list with its reason and does not run it", async () => {
    const onSelect = vi.fn();
    render(<KebabMenu label="m" items={[{ label: "Restart", onSelect, disabledReason: "A CronJob picks up the value at its next start." }]} />);
    await open();
    const item = container.querySelector("[role=menuitem]") as HTMLElement;
    expect(item.getAttribute("aria-disabled")).toBe("true");
    expect(item.textContent).toContain("A CronJob picks up the value at its next start.");
    await act(async () => item.click());
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("copies the command of a command only item", async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(<KebabMenu label="m" items={[{ label: "Copy kubectl command", command: "kubectl describe pod p -n ns" }]} />);
    await open();
    await act(async () => (container.querySelector("[role=menuitem]") as HTMLElement).click());
    expect(writeText).toHaveBeenCalledWith("kubectl describe pod p -n ns");
    expect(container.querySelector("[role=menuitem]")!.textContent).toBe("Copied");
  });

  it("adds Copy command after an item that has both an action and a command", async () => {
    render(<KebabMenu label="m" items={[{ label: "Sync now", onSelect: () => undefined, command: "kubectl annotate x" }]} />);
    await open();
    expect(items(container)).toEqual(["Sync now", "Copy command"]);
  });

  it("renders a link item", async () => {
    render(<KebabMenu label="m" items={[{ label: "Open details", href: "#/secrets/billing/orders-db" }]} />);
    await open();
    expect(container.querySelector("a[role=menuitem]")!.getAttribute("href")).toBe("#/secrets/billing/orders-db");
  });
});
