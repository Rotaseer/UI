// One clock for the whole app. The live app reads the wall clock. The demo moves
// it to the story step it shows, and it runs on from there, so the pages, the
// simulated operations and their cards all agree on what time it is.
let offset = 0;

export function nowMs(): number {
  return Date.now() + offset;
}

export function nowDate(): Date {
  return new Date(nowMs());
}

/** Moves the clock so it reads `ms` now. */
export function setClock(ms: number): void {
  offset = ms - Date.now();
}

/** Back to the wall clock. */
export function resetClock(): void {
  offset = 0;
}
