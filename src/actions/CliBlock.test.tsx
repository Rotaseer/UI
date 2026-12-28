import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { CliBlock } from "./CliBlock";

describe("CliBlock", () => {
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

  it("shows the command with a prompt, the example output and a Copy button", () => {
    render(<CliBlock command="kubectl rollout restart deployment/api -n billing" output="deployment.apps/api restarted" label="Restart" why="Pods read the Secret at start." />);
    expect(container.querySelector(".cli-prompt")!.textContent).toBe("$ ");
    expect(container.querySelector(".cli-body")!.textContent).toContain("kubectl rollout restart deployment/api -n billing");
    expect(container.querySelector(".cli-output")!.textContent).toContain("deployment.apps/api restarted");
    expect(container.querySelector(".cli-why")!.textContent).toBe("Pods read the Secret at start.");
    expect(button("Copy")).toBeDefined();
    expect(container.querySelector("figure")!.getAttribute("aria-labelledby")).toBeTruthy();
  });

  it("copies the command", async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(<CliBlock command="rotaseer put --source SecretSource/aws -f new-value.json k" />);
    await act(async () => button("Copy")!.click());
    expect(writeText).toHaveBeenCalledWith("rotaseer put --source SecretSource/aws -f new-value.json k");
  });

  it("prints comment lines without a prompt", () => {
    render(<CliBlock command={"# step one\nkubectl get pods"} />);
    expect(container.querySelectorAll(".cli-prompt")).toHaveLength(1);
    expect(container.querySelector(".cli-comment")!.textContent).toContain("# step one");
  });

  it("shows waiting, done with its age, and failed", () => {
    vi.useFakeTimers();
    render(<CliBlock command="x" watch={{ done: false, waiting: "Waiting for syncedVersion to change", doneText: "Done" }} />);
    expect(container.querySelector("[role=status]")!.textContent).toBe("Waiting for syncedVersion to change");
    act(() => root.render(<CliBlock command="x" watch={{ done: true, waiting: "w", doneText: "Done" }} />));
    expect(container.querySelector("[role=status]")!.textContent).toBe("Done just now");
    act(() => { vi.advanceTimersByTime(4000); });
    expect(container.querySelector("[role=status]")!.textContent).toBe("Done 4s ago");
    act(() => root.render(<CliBlock command="x" watch={{ done: false, waiting: "w", doneText: "Done", failed: "the provider refused" }} />));
    expect(container.querySelector("[role=status]")!.textContent).toBe("Failed: the provider refused");
  });

  it("has no status line without a watcher", () => {
    render(<CliBlock command="x" />);
    expect(container.querySelector("[role=status]")).toBeNull();
  });
});
