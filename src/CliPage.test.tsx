import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { CliPage, outputLines, wrapCommand } from "./CliPage";
import rawFixture from "./demo/fixture.json";
import type { Fixture } from "./types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { cli } = rawFixture as unknown as Fixture;

let container: HTMLDivElement;
let root: Root;

function mount(example?: boolean): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<CliPage sample={cli} example={example} />));
  return container;
}

describe("cli helpers", () => {
  it("splits output and marks comments", () => {
    expect(outputLines("# note\nkey: 1\n")).toEqual([{ kind: "comment", text: "# note" }, { kind: "output", text: "key: 1" }]);
  });

  it("wraps long commands at flags only", () => {
    expect(wrapCommand("rotaseer decrypt -i k f")).toBe("rotaseer decrypt -i k f");
    const wrapped = wrapCommand(cli.encryptCommand);
    expect(wrapped.split("\n").length).toBeGreaterThan(1);
    expect(wrapped.replace(/ \\\n {2}/g, " ")).toBe(cli.encryptCommand);
  });
});

describe("cli page", () => {
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("shows the real sample, the commands and the docs link", () => {
    const view = mount();
    const text = view.textContent!;
    expect(view.querySelector("h1")!.textContent).toBe("CLI");
    expect(view.querySelectorAll("h2")).toHaveLength(0);
    expect(text).toContain("ENC[AES256_GCM");
    expect(text).toContain(cli.recipient);
    expect(text).toContain(cli.decryptCommand);
    expect(text).toContain("kind: SyncedSecret");
    expect(view.querySelector<HTMLAnchorElement>(".doc-link a")!.href).toBe("https://github.com/Rotaseer/CLI/blob/main/docs/cli.md");
    expect(cli.decrypted).toBe(cli.plain);
  });

  it("starts with the summary table and the install card", () => {
    const view = mount();
    const rows = view.querySelectorAll(".cli-summary tbody tr");
    expect(rows.length).toBe(7);
    expect([...rows].every((row) => row.lastElementChild!.textContent === "No")).toBe(true);
    expect(view.querySelector(".cli-install")!.textContent).toContain("go install github.com/Rotaseer/CLI/cmd/rotaseer@latest");
    expect(view.querySelector(".cli-summary")!.compareDocumentPosition(view.querySelector(".cli-install")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("switches tasks with the keyboard", () => {
    const view = mount();
    const tabs = [...view.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    expect(tabs.map((t) => t.textContent)).toEqual(["Encrypt", "Decrypt and edit", "Convert ESO", "Remote keys"]);
    expect(view.querySelector<HTMLElement>("#cli-panel-remote")!.hidden).toBe(true);
    act(() => { tabs[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })); });
    expect(tabs[3].getAttribute("aria-selected")).toBe("true");
    const remote = view.querySelector<HTMLElement>("#cli-panel-remote")!;
    expect(remote.hidden).toBe(false);
    expect(remote.textContent).toContain("rotaseer get-versions");
    expect(remote.textContent).toContain("put sends a value to the provider, so only the CLI does it");
    expect(view.querySelector<HTMLElement>("#cli-panel-encrypt")!.hidden).toBe(true);
  });

  it("puts a copy button on every command card", () => {
    const view = mount();
    expect(view.querySelectorAll(".term button, .cli button").length).toBeGreaterThan(5);
  });

  it("renders commands as CLI blocks and says decrypt and edit never run in a browser", () => {
    const view = mount();
    expect(view.querySelectorAll("figure.cli").length).toBeGreaterThanOrEqual(8);
    const decrypt = view.querySelector<HTMLElement>("#cli-panel-decrypt")!;
    expect(decrypt.querySelectorAll(".cli-warn")).toHaveLength(2);
    expect(decrypt.textContent).toContain("Never in a browser");
    expect([...view.querySelectorAll("button")].map((b) => b.textContent)).not.toContain("Decrypt");
  });

  it("shows the example note only when asked", () => {
    expect(mount().querySelector(".cli-example")).toBeNull();
    act(() => root.unmount());
    container.remove();
    const view = mount(true);
    expect(view.querySelector(".cli-example")!.textContent).toContain("example names");
  });
});
