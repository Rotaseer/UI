import { describe, expect, it } from "vitest";

// Vitest does not load CSS files as text, so the file is read with Node. Vitest runs from the UI folder.
const node = (globalThis as unknown as { process: { cwd(): string; getBuiltinModule(name: string): { readFileSync(path: string, encoding: string): string; readdirSync(path: string, options: { recursive: boolean }): string[] } } }).process;
const css = node.getBuiltinModule("node:fs").readFileSync(`${node.cwd()}/src/styles.css`, "utf8");

const rootBlock = css.slice(css.indexOf(":root {"), css.indexOf("\n}\n", css.indexOf(":root {")));
const tokens = new Map([...rootBlock.matchAll(/(--[a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\b/g)].map((match) => [match[1], match[2]]));

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const color = (name: string) => {
  const value = tokens.get(name);
  if (!value) throw new Error(`Missing token ${name}`);
  return value;
};

describe("theme tokens", () => {
  const text: Array<[string, string]> = [
    ["--ink", "--paper"], ["--ink", "--mineral"], ["--graphite", "--paper"], ["--graphite", "--mineral"],
    ["--quiet", "--paper"], ["--quiet", "--mineral"], ["--quiet", "--rule-soft"],
    ["--verdigris", "--paper"], ["--verdigris", "--mineral"], ["--verdigris", "--verdigris-wash"],
    ["--carmine", "--paper"], ["--carmine", "--carmine-wash"], ["--ochre", "--paper"], ["--ochre", "--ochre-wash"],
    ["--paper", "--verdigris"], ["--paper", "--verdigris-strong"], ["--paper", "--carmine"],
    ["--console-text", "--console"], ["--console-muted", "--console"], ["--accent-on-dark", "--console"],
    ["--warn-on-dark", "--console"], ["--danger-on-dark", "--console"],
  ];
  it.each(text)("%s on %s reads at 4.5:1 or more", (fg, bg) => {
    expect(contrast(color(fg), color(bg))).toBeGreaterThanOrEqual(4.5);
  });

  const lines: Array<[string, string]> = [["--line-idle", "--paper"], ["--line-idle", "--mineral"], ["--line-pending", "--paper"], ["--verdigris", "--paper"], ["--carmine", "--paper"]];
  it.each(lines)("%s on %s reads at 3:1 or more", (fg, bg) => {
    expect(contrast(color(fg), color(bg))).toBeGreaterThanOrEqual(3);
  });

  it("defines the spacing scale and no hex literal sits outside :root", () => {
    for (const name of ["--s-1", "--s-2", "--s-3", "--s-4", "--s-5", "--s-6"]) expect(rootBlock).toContain(`${name}:`);
    const outside = css.slice(css.indexOf("\n}\n", css.indexOf(":root {")));
    expect(outside.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).toEqual([]);
  });

  it("keeps every other stylesheet free of hex colors", () => {
    const fs = node.getBuiltinModule("node:fs");
    const files = fs.readdirSync(`${node.cwd()}/src`, { recursive: true }).filter((file) => file.endsWith(".css") && file !== "styles.css");
    expect(files).toContain("actions/actions.css");
    for (const file of files) {
      const text = fs.readFileSync(`${node.cwd()}/src/${file}`, "utf8");
      expect({ file, hex: text.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [] }).toEqual({ file, hex: [] });
    }
  });

  it("keeps the small code sizes on the type scale", () => {
    expect(css).toMatch(/\.diff \{[^}]*font-size: var\(--t-xs\)/);
    expect(css).toMatch(/\.editor-text \{[^}]*font-size: var\(--t-xs\)/);
  });
});

// jsdom has no layout, so the drawer scroll rules are checked in the CSS. The footer
// must not depend on sticky offsets that match the drawer padding.
describe("side drawer layout", () => {
  const rule = (selector: string) => {
    const match = css.match(new RegExp(`^${selector.replace(".", "\\.")} \\{([^}]*)\\}`, "m"));
    return match ? match[1] : "";
  };

  it("scrolls the body and not the whole drawer", () => {
    expect(rule(".drawer")).toMatch(/overflow: hidden/);
    expect(rule(".drawer-scroll")).toMatch(/overflow-y: auto/);
    expect(rule(".drawer-scroll")).toMatch(/min-height: 0/);
  });

  it("keeps the footer in the flow at the bottom, without sticky offsets", () => {
    const foot = rule(".drawer-foot");
    expect(foot).toMatch(/flex: none/);
    expect(foot).not.toMatch(/sticky|margin|bottom:/);
  });
});
