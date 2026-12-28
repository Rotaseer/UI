import { useEffect, useId, useRef, type ReactNode } from "react";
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

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Tab and Shift+Tab wrap inside the panel, so keyboard focus never lands on the page behind it. */
export function trapTab(panel: HTMLElement, event: Pick<KeyboardEvent, "key" | "shiftKey" | "preventDefault">): void {
  if (event.key !== "Tab") return;
  const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((item) => !item.closest("[hidden]"));
  if (items.length === 0) return;
  const active = document.activeElement;
  const inside = panel.contains(active);
  const first = items[0];
  const last = items[items.length - 1];
  if (event.shiftKey && (!inside || active === first || !items.includes(active as HTMLElement))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (!inside || active === last)) {
    event.preventDefault();
    first.focus();
  }
}

// The side panel shell, a modal dialog: focus goes to the heading on open, stays inside, and goes back to the opener on close.
export function SideDrawer({ focusKey, icon, kind, title, tone = "idle", wide = false, footer, onClose, children }: Props) {
  const panel = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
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
    const trap = (event: KeyboardEvent) => {
      const drawers = document.querySelectorAll(".drawer");
      // Only the panel on top keeps focus, when one opens another.
      if (panel.current && drawers[drawers.length - 1] === panel.current) trapTab(panel.current, event);
    };
    document.addEventListener("keydown", listen);
    document.addEventListener("keydown", trap);
    return () => {
      document.removeEventListener("keydown", listen);
      document.removeEventListener("keydown", trap);
    };
  }, []);

  return (
    <aside ref={panel} className={wide ? "drawer drawer-wide" : "drawer"} role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <div className="drawer-scroll">
        <header className="drawer-head">
          {icon && <span className={`drawer-icon node-tone-${tone}`}>{icon}</span>}
          <div className="drawer-title">
            <span className="drawer-kind">{kind}</span>
            <h2 id={titleId} tabIndex={-1} ref={heading}>{title}</h2>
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
