import { useEffect, useRef } from "react";
import { SHORTCUTS } from "./shortcuts";

// A small dialog that lists every keyboard shortcut. Esc, the Close button and a click outside close it.
export function ShortcutSheet({ onClose }: { onClose: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<Element | null>(document.activeElement);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    heading.current?.focus();
    const target = opener.current;
    const listen = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); close.current(); }
    };
    window.addEventListener("keydown", listen);
    return () => {
      window.removeEventListener("keydown", listen);
      if (target instanceof HTMLElement && target.isConnected) target.focus();
    };
  }, []);

  return (
    <div className="shortcut-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="shortcut-sheet" role="dialog" aria-modal="true" aria-labelledby="shortcut-title">
        <header>
          <h2 id="shortcut-title" ref={heading} tabIndex={-1}>Keyboard shortcuts</h2>
          <button type="button" className="button small" onClick={onClose}>Close</button>
        </header>
        <table>
          <caption className="sr-only">Keyboard shortcuts</caption>
          <tbody>
            {SHORTCUTS.map((item) => (
              <tr key={item.keys.join(" ")}>
                <th scope="row">
                  {item.keys.map((key, index) => <span key={key}>{index > 0 && <span className="then"> then </span>}<kbd>{key}</kbd></span>)}
                </th>
                <td>{item.label}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="shortcut-note">Shortcuts do nothing while you type in a field.</p>
      </div>
    </div>
  );
}
