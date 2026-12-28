import type { Page } from "./route";

// Simple 20px line icons for the sidebar. They inherit the text color.
const PATHS: Record<string, string> = {
  overview: "M3 3h6v8H3zM11 3h6v5h-6zM11 10h6v7h-6zM3 13h6v4H3z",
  sources: "M10 3c3.9 0 7 1.1 7 2.5S13.9 8 10 8 3 6.9 3 5.5 6.1 3 10 3zM3 5.5v9C3 15.9 6.1 17 10 17s7-1.1 7-2.5v-9M3 10c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5",
  secrets: "M5 9h10v8H5zM7 9V6.5a3 3 0 0 1 6 0V9M10 12.5v2",
  credentials: "M12.5 3.5a4 4 0 1 1-3.2 6.4L4 15.2V17h2.5v-1.5H8V14l1.6-1.6M13.5 6.5h.01",
  cli: "M3 4h14v12H3zM6 8l2.5 2L6 12M10 12h4",
  scope: "M10 2.5l6.5 2.5v4.5c0 4-2.8 6.9-6.5 8-3.7-1.1-6.5-4-6.5-8V5zM7.2 10l2 2 3.6-3.8",
  collapse: "M12.5 5l-5 5 5 5",
  expand: "M7.5 5l5 5-5 5",
  signIn: "M8 4H4v12h4M11 6.5L14.5 10 11 13.5M14.5 10H7",
};

export type IconName = Page | "collapse" | "expand" | "signIn";

export function Icon({ name }: { name: IconName }) {
  const d = PATHS[name];
  if (!d) return null;
  return (
    <svg className="icon" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={d} />
    </svg>
  );
}
