import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FacetGroup, PodMeter, SelectAll, StarButton, ViewSwitch, usePersistedView } from "./ListKit";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("ListKit", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    window.localStorage.clear();
  });
  function show(node: ReactNode) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(node));
  }

  it("FacetGroup shows counts, toggles one choice and disables empty options", () => {
    const onPick = vi.fn();
    show(<FacetGroup title="Verdict" name="verdict" selected="" onPick={onPick} options={[{ value: "a", label: "Alpha", count: 3 }, { value: "b", label: "Beta", count: 0 }]} />);
    const boxes = container.querySelectorAll<HTMLInputElement>("input");
    expect(container.querySelector("legend")!.textContent).toBe("Verdict");
    expect(container.querySelectorAll(".facet-count")[0].textContent).toBe("3");
    expect(boxes[1].disabled).toBe(true);
    act(() => boxes[0].click());
    expect(onPick).toHaveBeenCalledWith("a");
    act(() => root.render(<FacetGroup title="Verdict" name="verdict" selected="a" onPick={onPick} options={[{ value: "a", label: "Alpha", count: 0 }]} />));
    act(() => container.querySelector<HTMLInputElement>("input")!.click());
    expect(onPick).toHaveBeenLastCalledWith("");
  });

  it("FacetGroup renders nothing without options", () => {
    show(<FacetGroup title="Empty" name="x" selected="" onPick={() => {}} options={[]} />);
    expect(container.querySelector("fieldset")).toBeNull();
  });

  it("ViewSwitch marks the active view", () => {
    const onChange = vi.fn();
    show(<ViewSwitch value="tiles" onChange={onChange} options={[{ id: "tiles", label: "Tiles" }, { id: "list", label: "List" }]} />);
    const buttons = container.querySelectorAll<HTMLButtonElement>("button");
    expect(buttons[0].getAttribute("aria-pressed")).toBe("true");
    act(() => buttons[1].click());
    expect(onChange).toHaveBeenCalledWith("list");
  });

  it("usePersistedView stores the choice and ignores an unknown stored word", () => {
    window.localStorage.setItem("k", "nonsense");
    function Probe() {
      const [view, pick] = usePersistedView("k", ["tiles", "list"] as const, "tiles");
      return <button onClick={() => pick("list")}>{view}</button>;
    }
    show(<Probe />);
    expect(container.textContent).toBe("tiles");
    act(() => container.querySelector("button")!.click());
    expect(container.textContent).toBe("list");
    expect(window.localStorage.getItem("k")).toBe("list");
  });

  it("StarButton names the credential and reports the toggle", () => {
    const onToggle = vi.fn();
    show(<StarButton on={false} name="orders" onToggle={onToggle} />);
    const button = container.querySelector("button")!;
    expect(button.getAttribute("aria-label")).toBe("Star orders");
    act(() => button.click());
    expect(onToggle).toHaveBeenCalled();
    act(() => root.render(<StarButton on name="orders" onToggle={onToggle} />));
    expect(container.querySelector("button")!.getAttribute("aria-label")).toBe("Unstar orders");
    expect(container.querySelector("button")!.getAttribute("aria-pressed")).toBe("true");
  });

  it("PodMeter says how many pods run the new value", () => {
    show(<PodMeter facts={{ tracked: 16, current: 14, old: 2 }} />);
    expect(container.textContent).toBe("14 of 16 pods on the new value");
    expect(container.querySelector(".pod-meter.is-behind")).not.toBeNull();
    act(() => root.render(<PodMeter facts={{ tracked: 0, current: 0, old: 0 }} consumers={0} />));
    expect(container.textContent).toBe("No consumers");
    act(() => root.render(<PodMeter />));
    expect(container.textContent).toBe("Reading pods");
  });

  it("SelectAll shows a dash for a partial pick", () => {
    const onChange = vi.fn();
    show(<SelectAll total={4} picked={2} label="Select all" onChange={onChange} />);
    const box = container.querySelector<HTMLInputElement>("input")!;
    expect(box.indeterminate).toBe(true);
    act(() => box.click());
    expect(onChange).toHaveBeenCalledWith(true);
  });
});
