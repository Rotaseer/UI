import { describe, expect, it, vi } from "vitest";
import { CHORD_MS, SHORTCUTS, createShortcutHandler, focusSearch, goTarget, isTyping } from "./shortcuts";

const key = (value: string, extra: Record<string, unknown> = {}) => ({ key: value, target: document.body, ctrlKey: false, metaKey: false, altKey: false, defaultPrevented: false, ...extra }) as never;

function setup() {
  let time = 1000;
  const actions = { go: vi.fn(), help: vi.fn(), search: vi.fn() };
  return { actions, handle: createShortcutHandler(actions, () => time), advance: (ms: number) => { time += ms; } };
}

describe("shortcuts", () => {
  it("goes to a page with g and a letter", () => {
    const { actions, handle } = setup();
    handle(key("g"));
    handle(key("c"));
    expect(actions.go).toHaveBeenCalledWith("#/credentials");
    handle(key("g")); handle(key("o"));
    expect(actions.go).toHaveBeenLastCalledWith("#/");
    handle(key("g")); handle(key("s"));
    expect(actions.go).toHaveBeenLastCalledWith("#/secrets");
    handle(key("g")); handle(key("r"));
    expect(actions.go).toHaveBeenLastCalledWith("#/sources");
  });

  it("forgets the chord after a pause", () => {
    const { actions, handle, advance } = setup();
    handle(key("g"));
    advance(CHORD_MS + 1);
    handle(key("c"));
    expect(actions.go).not.toHaveBeenCalled();
  });

  it("does not go on a letter alone", () => {
    const { actions, handle } = setup();
    handle(key("c"));
    expect(actions.go).not.toHaveBeenCalled();
  });

  it("opens the list on ? and searches on /", () => {
    const { actions, handle } = setup();
    const preventDefault = vi.fn();
    handle(key("?", { preventDefault }));
    handle(key("/", { preventDefault }));
    expect(actions.help).toHaveBeenCalledOnce();
    expect(actions.search).toHaveBeenCalledOnce();
    expect(preventDefault).toHaveBeenCalledTimes(2);
  });

  it("ignores keys while typing or with a modifier", () => {
    const { actions, handle } = setup();
    const input = document.createElement("input");
    handle(key("/", { target: input }));
    handle(key("?", { ctrlKey: true }));
    expect(actions.search).not.toHaveBeenCalled();
    expect(actions.help).not.toHaveBeenCalled();
    expect(isTyping(input)).toBe(true);
    expect(isTyping(document.body)).toBe(false);
  });

  it("lists every key it handles", () => {
    const listed = SHORTCUTS.filter((item) => item.keys[0] === "g").map((item) => item.keys[1]);
    for (const letter of listed) expect(goTarget(letter!)).toBeDefined();
    expect(SHORTCUTS.map((item) => item.keys.join(" "))).toEqual(expect.arrayContaining(["/", "?", "Esc"]));
  });

  it("focuses the search box inside main", () => {
    document.body.innerHTML = "<main><input type='search' /></main>";
    expect(focusSearch()).toBe(true);
    expect(document.activeElement?.getAttribute("type")).toBe("search");
    document.body.innerHTML = "<main></main>";
    expect(focusSearch()).toBe(false);
  });
});
