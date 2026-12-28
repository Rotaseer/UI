import { beforeEach, describe, expect, it } from "vitest";
import { FAVORITES_KEY, readFavorites, toggleFavorite, writeFavorites } from "./favorites";

describe("favorites", () => {
  beforeEach(() => window.localStorage.clear());

  it("adds and removes an id", () => {
    expect(toggleFavorite([], "a")).toEqual(["a"]);
    expect(toggleFavorite(["a", "b"], "a")).toEqual(["b"]);
  });

  it("round trips through local storage", () => {
    writeFavorites(["a", "b"]);
    expect(window.localStorage.getItem(FAVORITES_KEY)).toBe('["a","b"]');
    expect(readFavorites()).toEqual(["a", "b"]);
  });

  it("reads nothing from bad data", () => {
    window.localStorage.setItem(FAVORITES_KEY, "{not json");
    expect(readFavorites()).toEqual([]);
    window.localStorage.setItem(FAVORITES_KEY, '{"a":1}');
    expect(readFavorites()).toEqual([]);
    window.localStorage.setItem(FAVORITES_KEY, '["a",3,"b"]');
    expect(readFavorites()).toEqual(["a", "b"]);
  });
});
