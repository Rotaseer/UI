import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { GuidedButton } from "./GuidedButton";
import { putCommand } from "./commands";

describe("GuidedButton", () => {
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
  const button = (text: string) => [...container.querySelectorAll("button")].find((b) => b.textContent === text);

  const click = (el: Element) => act(async () => { (el as HTMLElement).click(); });

  it("opens a popover with the command and the watcher", async () => {
    render(<GuidedButton label="Write new version" command={putCommand({ source: "ClusterSecretSource/aws-prod", key: "prod/orders-db" })} why="Only the CLI writes values." watch={{ done: false, waiting: "Waiting for a new version", doneText: "New version seen" }} />);
    const trigger = button("Write new version")!;
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector("[role=dialog]")).toBeNull();
    await click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector(".cli-body")!.textContent).toContain("rotaseer put --source ClusterSecretSource/aws-prod -f new-value.json prod/orders-db");
    expect(container.querySelector(".cli-why")!.textContent).toBe("Only the CLI writes values.");
    expect(container.querySelector("[role=status]")!.textContent).toBe("Waiting for a new version");
    expect(container.textContent).not.toContain("--value");
  });

  it("closes on Escape and returns focus to the button", async () => {
    render(<GuidedButton label="Get versions" command="rotaseer get-versions k" />);
    await click(button("Get versions")!);
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
    expect(container.querySelector("[role=dialog]")).toBeNull();
    expect(document.activeElement).toBe(button("Get versions"));
  });

  it("lists blockers and hides the command while locked", async () => {
    render(<GuidedButton label="Retire" tone="danger" command="aws secretsmanager update-secret-version-stage" locked={["checkout-api is at grade C", "Soak time is 3h of 24h"]} />);
    expect(button("Retire")!.getAttribute("aria-disabled")).toBe("true");
    await click(button("Retire")!);
    expect(container.textContent).toContain("Locked for now");
    expect([...container.querySelectorAll(".pop-list li")].map((li) => li.textContent)).toEqual(["checkout-api is at grade C", "Soak time is 3h of 24h"]);
    expect(container.querySelector(".cli")).toBeNull();
  });

  it("explains a disabled button instead of showing the command", async () => {
    render(<GuidedButton label="Convert" command="x" disabledReason="This credential is not from ESO." />);
    expect(button("Convert")!.title).toBe("This credential is not from ESO.");
    await click(button("Convert")!);
    expect(container.querySelector(".pop-caption")!.textContent).toBe("This credential is not from ESO.");
    expect(container.querySelector(".cli")).toBeNull();
  });
});
