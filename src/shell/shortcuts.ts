import { useEffect, useRef } from "react";

export interface Shortcut {
  keys: string[];
  label: string;
}

export const SHORTCUTS: Shortcut[] = [
  { keys: ["/"], label: "Search this page" },
  { keys: ["?"], label: "Show this list" },
  { keys: ["Esc"], label: "Close a panel or this list" },
  { keys: ["g", "o"], label: "Go to Overview" },
  { keys: ["g", "c"], label: "Go to Credentials" },
  { keys: ["g", "s"], label: "Go to Secrets" },
  { keys: ["g", "r"], label: "Go to Sources" },
  { keys: ["g", "a"], label: "Go to Scope and access" },
  { keys: ["g", "i"], label: "Go to the CLI page" },
];

const GO: Record<string, string> = { o: "#/", c: "#/credentials", s: "#/secrets", r: "#/sources", a: "#/scope", i: "#/cli" };

export const CHORD_MS = 1200;

export function goTarget(key: string): string | undefined {
  return GO[key.toLowerCase()];
}

const TYPING = new Set(["INPUT", "TEXTAREA", "SELECT"]);

export function isTyping(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  return Boolean(element && (TYPING.has(element.tagName) || element.isContentEditable));
}

export interface ShortcutActions {
  go: (hash: string) => void;
  help: () => void;
  search: () => void;
}

type KeyLike = Pick<KeyboardEvent, "key" | "target" | "ctrlKey" | "metaKey" | "altKey" | "defaultPrevented"> & { preventDefault?: () => void };

// Returns a key handler. "g" arms a chord for a short time, and the next key picks the page.
export function createShortcutHandler(actions: ShortcutActions, now: () => number = Date.now) {
  let armedAt = 0;
  return (event: KeyLike): boolean => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return false;
    const armed = armedAt > 0 && now() - armedAt < CHORD_MS;
    armedAt = 0;
    if (armed) {
      const hash = goTarget(event.key);
      if (hash) {
        event.preventDefault?.();
        actions.go(hash);
        return true;
      }
    }
    if (event.key === "g") { armedAt = now(); return true; }
    if (event.key === "/") { event.preventDefault?.(); actions.search(); return true; }
    if (event.key === "?") { event.preventDefault?.(); actions.help(); return true; }
    return false;
  };
}

// The first search box on the page, or nothing when the page has none.
export function focusSearch(root: ParentNode = document): boolean {
  const field = root.querySelector<HTMLInputElement>("main input[type='search']");
  if (!field) return false;
  field.focus();
  field.select();
  return true;
}

export function useShortcuts(actions: ShortcutActions) {
  const latest = useRef(actions);
  latest.current = actions;
  useEffect(() => {
    const handle = createShortcutHandler({ go: (hash) => latest.current.go(hash), help: () => latest.current.help(), search: () => latest.current.search() });
    const listen = (event: KeyboardEvent) => { handle(event); };
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);
}
