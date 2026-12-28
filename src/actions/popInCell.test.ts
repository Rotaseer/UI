import { describe, expect, it } from "vitest";

const node = (globalThis as unknown as { process: { cwd(): string; getBuiltinModule(name: string): { readFileSync(path: string, encoding: string): string } } }).process;
const read = (path: string) => node.getBuiltinModule("node:fs").readFileSync(`${node.cwd()}/src/${path}`, "utf8");

describe("popover in a table cell", () => {
  it("does not inherit the cell alignment or nowrap and is not trapped under sticky headers", () => {
    const style = document.createElement("style");
    style.textContent = read("shell/shell.css") + read("actions/actions.css");
    document.head.append(style);
    const wrap = document.createElement("div");
    wrap.innerHTML = '<table class="ops-table"><tbody><tr><td class="col-actions"><span class="obj-actions"><span class="action"><div class="pop action-confirm"><p class="pop-title">Restart Deployment checkout/orders-api</p></div></span></span></td></tr></tbody></table>';
    document.body.append(wrap);
    const pop = wrap.querySelector<HTMLElement>(".pop")!;
    // jsdom does not cascade these, so read what the rules matching the popover declare.
    const declared = (property: string) => {
      let value = "";
      for (const rule of Array.from(style.sheet!.cssRules)) {
        if (rule instanceof CSSStyleRule && pop.matches(rule.selectorText) && rule.style.getPropertyValue(property)) value = rule.style.getPropertyValue(property);
      }
      return value;
    };
    expect(getComputedStyle(wrap.querySelector("td")!).textAlign).toBe("right");
    expect(declared("white-space")).toBe("normal");
    expect(declared("text-align")).toBe("start");
    const holder = wrap.querySelector<HTMLElement>(".obj-actions")!;
    const z = Array.from(style.sheet!.cssRules).filter((rule): rule is CSSStyleRule => rule instanceof CSSStyleRule && holder.matches(rule.selectorText) && !!rule.style.zIndex).map((rule) => rule.style.zIndex);
    // The popover is z 60; a lower stacking context around it puts it under the sticky tabs (z 4).
    expect(z.at(-1)).toBe("60");
    wrap.remove();
    style.remove();
  });
});
