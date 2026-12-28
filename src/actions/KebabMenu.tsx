import { useEffect, useState, type KeyboardEvent } from "react";
import { Icon } from "../icons";
import { usePopover } from "./usePopover";
import "./actions.css";

export interface KebabItem {
  label: string;
  onSelect?: () => void;
  href?: string;
  /** The item stays in the list, greyed, with this text under it. */
  disabledReason?: string;
  /** The terminal equivalent. An item with only a command copies it. */
  command?: string;
}

interface Entry {
  key: string;
  label: string;
  item: KebabItem;
  copy?: string;
}

function entriesOf(items: KebabItem[]): Entry[] {
  const entries: Entry[] = [];
  items.forEach((item, index) => {
    if (item.command && !item.onSelect && !item.href) {
      entries.push({ key: `${index}`, label: item.label, item, copy: item.command });
      return;
    }
    entries.push({ key: `${index}`, label: item.label, item });
    if (item.command && !item.disabledReason) entries.push({ key: `${index}-copy`, label: "Copy command", item: { label: "Copy command", command: item.command }, copy: item.command });
  });
  return entries;
}

/** A three dot menu. Arrow keys move, Home and End jump, Escape closes. */
export function KebabMenu({ label, items }: { label: string; items: KebabItem[] }) {
  const { open, setOpen, style, triggerRef, popRef } = usePopover<HTMLButtonElement, HTMLDivElement>({ width: 232, align: "end" });
  const [copied, setCopied] = useState("");
  const entries = entriesOf(items);

  useEffect(() => {
    if (open) popRef.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    else setCopied("");
  }, [open, popRef]);

  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const nodes = [...(popRef.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
    if (!nodes.length) return;
    const at = nodes.indexOf(document.activeElement as HTMLElement);
    let next = -1;
    if (event.key === "ArrowDown") next = (at + 1) % nodes.length;
    else if (event.key === "ArrowUp") next = (at - 1 + nodes.length) % nodes.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = nodes.length - 1;
    else if (event.key === "Tab") setOpen(false);
    if (next >= 0) {
      event.preventDefault();
      nodes[next].focus();
    }
  };

  const choose = async (entry: Entry) => {
    if (entry.item.disabledReason) return;
    if (entry.copy) {
      try {
        await navigator.clipboard.writeText(entry.copy);
        setCopied(entry.key);
      } catch {
        setCopied(`${entry.key}!`);
      }
      window.setTimeout(() => setOpen(false), 700);
      return;
    }
    setOpen(false);
    entry.item.onSelect?.();
  };

  return (
    <span className="kebab-wrap">
      <button
        ref={triggerRef}
        type="button"
        className="kebab"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(event) => { event.stopPropagation(); setOpen(!open); }}
        onKeyDown={(event) => { if (event.key === "ArrowDown" && !open) { event.preventDefault(); setOpen(true); } }}
      >
        <Icon name="kebab" />
      </button>
      {open && (
        <div ref={popRef} className="menu" style={style} role="menu" aria-label={label} onKeyDown={move} onClick={(event) => event.stopPropagation()}>
          {entries.map((entry) => {
            const disabled = !!entry.item.disabledReason;
            const text = copied === entry.key ? "Copied" : copied === `${entry.key}!` ? "Copy failed" : entry.label;
            const body = (
              <>
                <span className="menu-label">{entry.copy && <Icon name="copy" />}{text}</span>
                {disabled && <span className="menu-reason">{entry.item.disabledReason}</span>}
              </>
            );
            if (entry.item.href && !disabled) {
              return <a key={entry.key} role="menuitem" tabIndex={-1} className="menu-item" href={entry.item.href} onClick={() => setOpen(false)}>{body}</a>;
            }
            return (
              <button key={entry.key} type="button" role="menuitem" tabIndex={-1} className="menu-item" aria-disabled={disabled || undefined} title={disabled ? entry.item.disabledReason : entry.copy} onClick={() => choose(entry)}>{body}</button>
            );
          })}
        </div>
      )}
    </span>
  );
}
