import { describe, expect, it } from "vitest";

// Vitest does not load CSS files as text, so the file is read with Node. Vitest runs from the UI folder.
const node = (globalThis as unknown as { process: { cwd(): string; getBuiltinModule(name: string): { readFileSync(path: string, encoding: string): string; readdirSync(path: string, options: { recursive: boolean }): string[] } } }).process;
const fs = node.getBuiltinModule("node:fs");
const css = fs.readFileSync(`${node.cwd()}/src/styles.css`, "utf8");

const COLOR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/g;

// The three theme blocks in styles.css: light on :root, and dark twice, once for the top bar
// choice and once for the system setting when nothing is chosen.
const OPEN = {
  light: ":root {",
  dark: ':root[data-theme="dark"] {',
  system: '@media (prefers-color-scheme: dark) {\n  :root:not([data-theme="light"]) {',
};
const CLOSE = { light: "\n}\n", dark: "\n}\n", system: "\n  }\n}\n" };
type Theme = keyof typeof OPEN;

function block(source: string, theme: Theme): string {
  const start = source.indexOf(OPEN[theme]);
  if (start < 0) return "";
  return source.slice(start, source.indexOf(CLOSE[theme], start) + CLOSE[theme].length);
}

// Color tokens only: hex, rgb() or hsl() values. Spacing, type and fonts live on :root alone.
function colorTokens(text: string): Map<string, string> {
  return new Map([...text.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)]
    .filter((match) => new RegExp(COLOR.source).test(match[2]))
    .map((match) => [match[1], match[2].replace(/\s*\/\*.*$/, "").trim()]));
}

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

// The pairs below that fall under the minimum, as "fg on bg 3.1:1" lines.
function weakPairs(tokens: Map<string, string>, pairs: Array<[string, string]>, minimum: number): string[] {
  return pairs.flatMap(([fg, bg]) => {
    const a = tokens.get(fg), b = tokens.get(bg);
    if (!a?.startsWith("#") || !b?.startsWith("#")) return [`${fg} on ${bg}: missing`];
    const ratio = contrast(a, b);
    return ratio >= minimum ? [] : [`${fg} on ${bg} ${ratio.toFixed(2)}:1`];
  });
}

// Token names one side defines and the other does not.
function tokenDrift(light: Map<string, string>, dark: Map<string, string>): { missing: string[]; extra: string[] } {
  return {
    missing: [...light.keys()].filter((name) => !dark.has(name)),
    extra: [...dark.keys()].filter((name) => !light.has(name)),
  };
}

const TEXT: Array<[string, string]> = [
  ["--ink", "--paper"], ["--ink", "--mineral"], ["--graphite", "--paper"], ["--graphite", "--mineral"],
  ["--quiet", "--paper"], ["--quiet", "--mineral"], ["--quiet", "--rule-soft"],
  ["--verdigris", "--paper"], ["--verdigris", "--mineral"], ["--verdigris", "--verdigris-wash"],
  ["--carmine", "--paper"], ["--carmine", "--carmine-wash"], ["--ochre", "--paper"], ["--ochre", "--ochre-wash"],
  ["--paper", "--verdigris"], ["--paper", "--verdigris-strong"], ["--paper", "--carmine"],
  ["--console-text", "--console"], ["--console-muted", "--console"], ["--console-strong", "--console"], ["--accent-on-dark", "--console"],
  ["--warn-on-dark", "--console"], ["--danger-on-dark", "--console"], ["--console", "--accent-on-dark"],
];
// Lines, edges and small marks that are not text: 3:1 is enough.
const MARKS: Array<[string, string]> = [
  ["--line-idle", "--paper"], ["--line-idle", "--mineral"], ["--line-pending", "--paper"], ["--verdigris", "--paper"], ["--carmine", "--paper"],
  ["--provider-aws", "--paper"], ["--provider-azure", "--paper"], ["--provider-gcp", "--paper"], ["--provider-fake", "--paper"],
];

const themes = { light: colorTokens(block(css, "light")), dark: colorTokens(block(css, "dark")) };

// A class styled for the dark console in one stylesheet and for a light surface in another
// keeps the console text color on the light surface.
function consoleClashes(sheets: Record<string, string>): string[] {
  const uses = new Map<string, { console: string[]; light: string[] }>();
  for (const [file, text] of Object.entries(sheets)) {
    for (const [, selectors, body] of text.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
      for (const selector of selectors.split(",")) {
        const name = selector.trim().match(/^\.([\w-]+)$/)?.[1];
        if (!name) continue;
        const entry = uses.get(name) ?? { console: [], light: [] };
        if (/var\(--console/.test(body)) entry.console.push(file);
        if (/background: var\(--(paper|mineral)\)/.test(body)) entry.light.push(file);
        uses.set(name, entry);
      }
    }
  }
  return [...uses].filter(([, e]) => e.console.some((f) => e.light.some((g) => g !== f))).map(([name]) => name);
}

describe.each(["light", "dark"] as const)("the %s theme", (theme) => {
  const tokens = themes[theme];
  it.each(TEXT)("%s on %s reads at 4.5:1 or more", (fg, bg) => {
    expect(weakPairs(tokens, [[fg, bg]], 4.5)).toEqual([]);
  });
  it.each(MARKS)("%s on %s shows at 3:1 or more", (fg, bg) => {
    expect(weakPairs(tokens, [[fg, bg]], 3)).toEqual([]);
  });
  it("tells native controls and scrollbars which scheme it is", () => {
    expect(block(css, theme)).toContain(`color-scheme: ${theme};`);
  });
});

describe("theme tokens", () => {
  it("has a dark theme with exactly the color tokens of the light one", () => {
    expect(themes.light.size).toBeGreaterThan(20);
    expect(tokenDrift(themes.light, themes.dark)).toEqual({ missing: [], extra: [] });
  });

  it("uses the same dark values for the top bar choice and the system setting", () => {
    const system = colorTokens(block(css, "system"));
    expect(system.size).toBe(themes.dark.size);
    expect(Object.fromEntries(system)).toEqual(Object.fromEntries(themes.dark));
  });

  it("defines the spacing scale on :root", () => {
    for (const name of ["--s-1", "--s-2", "--s-3", "--s-4", "--s-5", "--s-6"]) expect(block(css, "light")).toContain(`${name}:`);
  });

  it("has no color literal outside the theme blocks", () => {
    let rest = css;
    for (const theme of ["system", "dark", "light"] as const) rest = rest.replace(block(css, theme), "");
    expect(rest.match(COLOR) ?? []).toEqual([]);
  });

  it("keeps every other stylesheet free of color literals", () => {
    const files = fs.readdirSync(`${node.cwd()}/src`, { recursive: true }).filter((file) => file.endsWith(".css") && file !== "styles.css");
    expect(files).toContain("actions/actions.css");
    for (const file of files) {
      const text = fs.readFileSync(`${node.cwd()}/src/${file}`, "utf8");
      expect({ file, colors: text.match(COLOR) ?? [] }).toEqual({ file, colors: [] });
    }
  });

  it("never reuses a console class on a light surface", () => {
    const files = fs.readdirSync(`${node.cwd()}/src`, { recursive: true }).filter((file) => file.endsWith(".css"));
    const sheets = Object.fromEntries(files.map((file) => [file, fs.readFileSync(`${node.cwd()}/src/${file}`, "utf8")]));
    expect(consoleClashes(sheets)).toEqual([]);
  });

  it("keeps the small code sizes on the type scale", () => {
    expect(css).toMatch(/\.diff \{[^}]*font-size: var\(--t-xs\)/);
    expect(css).toMatch(/\.editor-text \{[^}]*font-size: var\(--t-xs\)/);
  });
});

// The checks above must fail on bad input, not only pass on good input.
describe("the token checks", () => {
  const light = colorTokens(":root {\n  --ink: #17211f;\n  --paper: #ffffff;\n  --rule: rgb(0 0 0 / 0.1);\n  --s-1: 4px;\n}\n");

  it("reads color tokens and skips the others", () => {
    expect([...light.keys()]).toEqual(["--ink", "--paper", "--rule"]);
  });

  it("finds a console class restyled on a light surface", () => {
    const sheets = {
      "styles.css": ".chip { color: var(--console-muted); }\n.ok { color: var(--console-text); }",
      "page.css": ".chip { background: var(--paper); }\n.ok-row { background: var(--paper); }",
    };
    expect(consoleClashes(sheets)).toEqual(["chip"]);
  });

  it("finds a token the dark theme forgot", () => {
    const dark = colorTokens(':root[data-theme="dark"] {\n  --ink: #e4ebe8;\n  --paper: #18211f;\n}\n');
    expect(tokenDrift(light, dark)).toEqual({ missing: ["--rule"], extra: [] });
  });

  it("finds a pair under the minimum", () => {
    const dim = new Map([["--quiet", "#5b6764"], ["--paper", "#18211f"]]);
    expect(weakPairs(dim, [["--quiet", "--paper"]], 4.5)).toEqual(["--quiet on --paper 2.80:1"]);
  });

  it("reports a missing token in a pair instead of passing", () => {
    expect(weakPairs(new Map(), [["--ink", "--paper"]], 4.5)).toEqual(["--ink on --paper: missing"]);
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
