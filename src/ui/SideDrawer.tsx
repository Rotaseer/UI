import { useEffect, useRef, type ReactNode } from "react";
import "./primitives.css";

interface Props {
  // Changing this moves focus to the heading again, like opening another node.
  focusKey: string;
  icon?: ReactNode;
  kind: ReactNode;
  title: ReactNode;
  tone?: string;
  // A wider panel for editors and tables.
  wide?: boolean;
  // Buttons that stay at the bottom while the body scrolls above them.
  footer?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}

const TYPING = new Set(["INPUT", "TEXTAREA", "SELECT"]);

// Escape closes the drawer, except while someone types in a field.
export function closesOnEscape(event: Pick<KeyboardEvent, "key" | "target" | "defaultPrevented">): boolean {
  if (event.key !== "Escape" || event.defaultPrevented) return false;
  const target = event.target as HTMLElement | null;
  if (target && (TYPING.has(target.tagName) || target.isContentEditable)) return false;
  return true;
}

// The side panel shell: focus goes to the heading on open and back to the opener on close.
export function SideDrawer({ focusKey, icon, kind, title, tone = "idle", wide = false, footer, onClose, children }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<Element | null>(document.activeElement);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => { heading.current?.focus(); }, [focusKey]);
  useEffect(() => {
    const target = opener.current;
    return () => {
      if (target instanceof HTMLElement && target.isConnected) target.focus();
    };
  }, []);
  useEffect(() => {
    const listen = (event: KeyboardEvent) => { if (closesOnEscape(event)) close.current(); };
    document.addEventListener("keydown", listen);
    return () => document.removeEventListener("keydown", listen);
  }, []);

  return (
    <aside className={wide ? "drawer drawer-wide" : "drawer"} aria-labelledby="drawer-title">
      <div className="drawer-scroll">
        <header className="drawer-head">
          {icon && <span className={`drawer-icon node-tone-${tone}`}>{icon}</span>}
          <div className="drawer-title">
            <span className="drawer-kind">{kind}</span>
            <h2 id="drawer-title" tabIndex={-1} ref={heading}>{title}</h2>
          </div>
          <button type="button" className="drawer-close" onClick={onClose} aria-label="Close details">
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false"><path d="M4.5 4.5l9 9M13.5 4.5l-9 9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
          </button>
        </header>
        {children}
      </div>
      {footer && <footer className="drawer-foot">{footer}</footer>}
    </aside>
  );
}
