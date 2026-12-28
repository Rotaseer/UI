import { useState } from "react";
import { Icon, type IconName } from "../icons";
import { THEME_LABEL, applyTheme, nextTheme, readTheme, saveTheme, type ThemeChoice } from "../theme";

const ICON: Record<ThemeChoice, IconName> = { system: "themeSystem", light: "themeLight", dark: "themeDark" };

// One button that steps through System, Light and Dark. The choice is kept in this browser.
export function ThemeButton() {
  const [choice, setChoice] = useState<ThemeChoice>(() => readTheme());
  const next = nextTheme(choice);
  const change = () => {
    setChoice(next);
    saveTheme(next);
    applyTheme(next);
  };
  return (
    <button
      type="button"
      className="appbar-theme"
      aria-label={`Theme: ${THEME_LABEL[choice]}. Switch to ${THEME_LABEL[next]}`}
      title={`Theme: ${THEME_LABEL[choice]}. Switch to ${THEME_LABEL[next]}`}
      onClick={change}
    >
      <Icon name={ICON[choice]} />
      <span className="appbar-theme-label">{THEME_LABEL[choice]}</span>
    </button>
  );
}
