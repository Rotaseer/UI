// The color theme: follow the system, or a light or dark choice kept in this browser.
// public/theme-init.js applies the same choice before the first render; keep the two in step.
export type ThemeChoice = "system" | "light" | "dark";

export const THEME_KEY = "rotaseer.theme";
export const THEME_CHOICES: ThemeChoice[] = ["system", "light", "dark"];
export const THEME_LABEL: Record<ThemeChoice, string> = { system: "System", light: "Light", dark: "Dark" };

export function readTheme(storage: Pick<Storage, "getItem"> | undefined = safeStorage()): ThemeChoice {
  try {
    const value = storage?.getItem(THEME_KEY);
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
  }
}

export function saveTheme(choice: ThemeChoice, storage: Pick<Storage, "setItem" | "removeItem"> | undefined = safeStorage()): void {
  try {
    if (choice === "system") storage?.removeItem(THEME_KEY);
    else storage?.setItem(THEME_KEY, choice);
  } catch { /* storage off */ }
}

// System leaves the attribute off, so the prefers-color-scheme block in styles.css decides.
export function applyTheme(choice: ThemeChoice, root: HTMLElement = document.documentElement): void {
  if (choice === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", choice);
}

export function nextTheme(choice: ThemeChoice): ThemeChoice {
  return THEME_CHOICES[(THEME_CHOICES.indexOf(choice) + 1) % THEME_CHOICES.length];
}

function safeStorage(): Storage | undefined {
  try { return window.localStorage; } catch { return undefined; }
}
