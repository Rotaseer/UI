import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";

interface Options {
  /** Popover width in px. Used to keep it inside the window. */
  width?: number;
  align?: "start" | "end";
}

const EDGE = 8;

/**
 * Anchors a floating panel to its trigger with fixed positioning, so a table or
 * drawer with overflow never clips it. Escape and a click outside close it.
 */
export function usePopover<T extends HTMLElement = HTMLButtonElement, P extends HTMLElement = HTMLDivElement>({ width = 448, align = "start" }: Options = {}) {
  const [open, setOpen] = useState(false);
  const [style, setStyle] = useState<CSSProperties>({});
  const triggerRef = useRef<T | null>(null);
  const popRef = useRef<P | null>(null);

  const place = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const box = trigger.getBoundingClientRect();
    const room = window.innerWidth - EDGE * 2;
    const wide = Math.min(width, room);
    const wanted = align === "end" ? box.right - wide : box.left;
    const left = Math.max(EDGE, Math.min(wanted, window.innerWidth - wide - EDGE));
    const below = box.bottom + 4;
    const flip = below + 240 > window.innerHeight && box.top > window.innerHeight - below;
    setStyle(flip
      ? { position: "fixed", left, bottom: window.innerHeight - box.top + 4, width: wide, maxHeight: Math.max(160, box.top - EDGE * 2) }
      : { position: "fixed", left, top: below, width: wide, maxHeight: Math.max(160, window.innerHeight - below - EDGE) });
  }, [width, align]);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const keys = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    };
    const outside = (event: Event) => {
      const target = event.target as Node | null;
      if (target && (popRef.current?.contains(target) || triggerRef.current?.contains(target))) return;
      setOpen(false);
    };
    const move = (event: Event) => {
      if (event.target instanceof Node && popRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    document.addEventListener("keydown", keys, true);
    document.addEventListener("mousedown", outside);
    window.addEventListener("scroll", move, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("keydown", keys, true);
      document.removeEventListener("mousedown", outside);
      window.removeEventListener("scroll", move, true);
      window.removeEventListener("resize", place);
    };
  }, [open, place]);

  return { open, setOpen, style, triggerRef, popRef };
}
