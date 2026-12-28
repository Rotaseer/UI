import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { THEME_KEY, applyTheme, nextTheme, readTheme, saveTheme } from "../theme";
import { ThemeButton } from "./ThemeButton";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const node = (globalThis as unknown as { process: { cwd(): string; getBuiltinModule(name: string): { readFileSync(path: string, encoding: string): string } } }).process;
const read = (path: string) => node.getBuiltinModule("node:fs").readFileSync(`${node.cwd()}/${path}`, "utf8");
const html = document.documentElement;

beforeEach(() => {
  window.localStorage.clear();
  html.removeAttribute("data-theme");
});

describe("theme choice", () => {
  it("follows the system until something is saved, and ignores unknown values", () => {
    expect(readTheme()).toBe("system");
    window.localStorage.setItem(THEME_KEY, "sepia");
    expect(readTheme()).toBe("system");
    window.localStorage.setItem(THEME_KEY, "dark");
    expect(readTheme()).toBe("dark");
  });

  it("saves light and dark, and forgets the choice for system", () => {
    saveTheme("light");
    expect(window.localStorage.getItem(THEME_KEY)).toBe("light");
    saveTheme("system");
    expect(window.localStorage.getItem(THEME_KEY)).toBeNull();
  });

  it("falls back to system when storage throws", () => {
    const broken = { getItem: () => { throw new Error("blocked"); } };
    expect(readTheme(broken)).toBe("system");
  });

  it("sets data-theme on html for a choice and removes it for system", () => {
    applyTheme("dark");
    expect(html.getAttribute("data-theme")).toBe("dark");
    applyTheme("system");
    expect(html.hasAttribute("data-theme")).toBe(false);
  });

  it("steps System, Light, Dark and back", () => {
    expect([nextTheme("system"), nextTheme("light"), nextTheme("dark")]).toEqual(["light", "dark", "system"]);
  });
});

describe("ThemeButton", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });
  function show() {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<ThemeButton />));
    return container.querySelector("button")!;
  }

  it("says the current theme and the next one", () => {
    const button = show();
    expect(button.textContent).toBe("System");
    expect(button.getAttribute("aria-label")).toBe("Theme: System. Switch to Light");
  });

  it("changes the html attribute and keeps the choice on each click", () => {
    const button = show();
    act(() => button.click());
    expect(html.getAttribute("data-theme")).toBe("light");
    expect(window.localStorage.getItem(THEME_KEY)).toBe("light");
    act(() => button.click());
    expect(html.getAttribute("data-theme")).toBe("dark");
    expect(window.localStorage.getItem(THEME_KEY)).toBe("dark");
    expect(button.textContent).toBe("Dark");
    act(() => button.click());
    expect(html.hasAttribute("data-theme")).toBe(false);
    expect(window.localStorage.getItem(THEME_KEY)).toBeNull();
  });

  it("starts from the saved choice after a reload", () => {
    window.localStorage.setItem(THEME_KEY, "dark");
    expect(show().textContent).toBe("Dark");
  });
});

describe("theme before the first render", () => {
  const script = read("public/theme-init.js");
  const run = () => new Function(script)();

  it("applies a saved dark or light choice to html", () => {
    window.localStorage.setItem(THEME_KEY, "dark");
    run();
    expect(html.getAttribute("data-theme")).toBe("dark");
  });

  it("leaves html alone for system or an unknown value", () => {
    window.localStorage.setItem(THEME_KEY, "sepia");
    run();
    expect(html.hasAttribute("data-theme")).toBe(false);
  });

  it("uses the same storage key as the app", () => {
    expect(script).toContain(`"${THEME_KEY}"`);
  });

  it("loads as a file in the head, before the app, because the CSP blocks inline scripts", () => {
    const page = read("index.html");
    const head = page.slice(0, page.indexOf("</head>"));
    expect(head).toMatch(/<script vite-ignore src="%BASE_URL%theme-init\.js"><\/script>/);
    expect(page.indexOf("theme-init.js")).toBeLessThan(page.indexOf("/src/main.tsx"));
    expect(page).not.toMatch(/<script>(?!<\/script>)/);
  });
});
