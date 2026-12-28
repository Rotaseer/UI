import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { Id } from "./Id";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const node = (globalThis as unknown as { process: { cwd(): string; getBuiltinModule(name: string): { readFileSync(path: string, encoding: string): string } } }).process;
const css = node.getBuiltinModule("node:fs").readFileSync(`${node.cwd()}/src/styles.css`, "utf8");

describe("Id", () => {
  it("offers a break after each slash", () => {
    const container = document.createElement("div");
    document.body.append(container);
    act(() => createRoot(container).render(<Id text="checkout/orders-db" strong />));
    const code = container.querySelector("code")!;
    expect(code.className).toBe("id strong");
    expect(code.textContent).toBe("checkout/orders-db");
    expect(code.querySelectorAll("wbr")).toHaveLength(1);
    container.remove();
  });

  it("lets a segment longer than the line wrap instead of widening the page", () => {
    const style = document.createElement("style");
    style.textContent = css;
    document.head.append(style);
    const container = document.createElement("div");
    document.body.append(container);
    act(() => createRoot(container).render(<Id text="checkout/orders-db-primary-connection-string-for-the-reporting-replica" />));
    const span = container.querySelectorAll("code > span")[1] as HTMLElement;
    // jsdom does no layout, so read what the matching rules declare.
    const declared = (property: string) => {
      let value = "";
      for (const rule of Array.from(style.sheet!.cssRules)) {
        if (rule instanceof CSSStyleRule && span.matches(rule.selectorText) && rule.style.getPropertyValue(property)) value = rule.style.getPropertyValue(property);
      }
      return value;
    };
    expect(declared("white-space")).not.toBe("nowrap");
    expect(declared("max-width")).toBe("100%");
    expect(declared("display")).toBe("inline-block");
    container.remove();
    style.remove();
  });
});
