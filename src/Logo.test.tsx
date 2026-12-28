import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { LogoMark } from "./Logo";

const node = (globalThis as unknown as { process: { cwd(): string; getBuiltinModule(name: string): { readFileSync(path: string, encoding: string): string } } }).process;
const css = node.getBuiltinModule("node:fs").readFileSync(`${node.cwd()}/src/styles.css`, "utf8");
const lightToken = (name: string) => css.slice(css.indexOf(":root {")).match(new RegExp(`--${name}:\\s*([^;]+);`))![1].trim();

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("logo mark", () => {
  let container: HTMLDivElement;
  afterEach(() => container.remove());

  function render(node: ReactNode) {
    container = document.createElement("div");
    document.body.append(container);
    act(() => createRoot(container).render(node));
    return container.querySelector("svg")!;
  }

  it("is hidden from screen readers by default", () => {
    const svg = render(<LogoMark size={20} />);
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.getAttribute("width")).toBe("20");
    expect(svg.querySelector("title")).toBeNull();
  });

  it("becomes an image with a name when given a title", () => {
    const svg = render(<LogoMark title="Rotaseer" />);
    expect(svg.getAttribute("aria-hidden")).toBeNull();
    expect(svg.getAttribute("role")).toBe("img");
    expect(svg.querySelector("title")!.textContent).toBe("Rotaseer");
  });

  it("keeps the core visible on the dark sidebar in the light theme", () => {
    const style = document.createElement("style");
    style.textContent = css;
    document.head.append(style);
    container = document.createElement("div");
    document.body.append(container);
    act(() => createRoot(container).render(<a className="brand" href="#/"><LogoMark /></a>));
    const fill = getComputedStyle(container.querySelector(".logo-core")!).fill;
    style.remove();
    const token = fill.match(/^var\(--([\w-]+)\)$/)![1];
    expect(lightToken(token)).not.toBe(lightToken("console"));
  });
});
