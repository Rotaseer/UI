import { useCallback, useState } from "react";

export const FAVORITES_KEY = "rotaseer.credentials.favorites";

export function readFavorites(storage: Pick<Storage, "getItem"> = window.localStorage): string[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(FAVORITES_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export function writeFavorites(ids: string[], storage: Pick<Storage, "setItem"> = window.localStorage): void {
  try { storage.setItem(FAVORITES_KEY, JSON.stringify(ids)); } catch { /* storage off */ }
}

export function toggleFavorite(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id];
}

// Starred credential ids, kept in local storage. Nothing leaves the browser.
export function useFavorites(): { ids: Set<string>; toggle: (id: string) => void } {
  const [list, setList] = useState<string[]>(() => readFavorites());
  const toggle = useCallback((id: string) => {
    setList((current) => {
      const next = toggleFavorite(current, id);
      writeFavorites(next);
      return next;
    });
  }, []);
  return { ids: new Set(list), toggle };
}
