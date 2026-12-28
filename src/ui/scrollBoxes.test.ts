import { describe, expect, it } from "vitest";

const node = (globalThis as unknown as { process: { cwd(): string; getBuiltinModule(name: string): { readFileSync(path: string, encoding: string): string } } }).process;
const read = (path: string) => node.getBuiltinModule("node:fs").readFileSync(`${node.cwd()}/src/${path}`, "utf8");

// A table scroll box must be positioned. Otherwise an absolute child, like the
// sr-only label of a menu column, escapes the box and widens the whole page.
describe("table scroll boxes", () => {
  it.each(["table-wrap", "ui-table-wrap", "ops-table-wrap", "ap-scroll"])("%s holds its absolute children", (name) => {
    const style = document.createElement("style");
    style.textContent = read("styles.css") + read("ui/primitives.css") + read("shell/shell.css") + read("actions/actions.css");
    document.head.append(style);
    const box = document.createElement("div");
    box.className = name;
    document.body.append(box);
    const computed = getComputedStyle(box);
    expect(computed.overflowX === "auto" || computed.overflow === "auto").toBe(true);
    expect(computed.position).toBe("relative");
    box.remove();
    style.remove();
  });
});
