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
  refresh: "M16 10a6 6 0 1 1-1.8-4.3M16 3.5v3h-3",
  kebab: "M10 4.5h.01M10 10h.01M10 15.5h.01",
  sync: "M4 9a6 6 0 0 1 10.3-3.8L16 7M16 3.5V7h-3.5M16 11a6 6 0 0 1-10.3 3.8L4 13M4 16.5V13h3.5",
  restart: "M10 3v6.5M5.5 5.8a6 6 0 1 0 9 0",
  terminal: "M3 4h14v12H3zM6 8l2.5 2L6 12M10 12h4",
  lock: "M5 9h10v8H5zM7 9V6.5a3 3 0 0 1 6 0V9M10 12v2",
  pod: "M10 3l6 3.5v7L10 17l-6-3.5v-7zM10 8.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3",
  secret: "M12.5 3.5a4 4 0 1 1-3.2 6.4L4 15.2V17h2.5v-1.5H8V14l1.6-1.6M13.5 6.5h.01",
  copy: "M7 7h9v9H7zM4 13V4h9",
  edit: "M4 16l.8-3.6L13.5 3.7a1.5 1.5 0 0 1 2.1 0l.7.7a1.5 1.5 0 0 1 0 2.1L7.6 15.2zM12 5.2l2.8 2.8",
  external: "M8 4H4v12h12v-4M11 4h5v5M16 4l-7 7",
  warn: "M10 3.5l7 12.5H3zM10 8.5v3.5M10 14.2h.01",
  themeSystem: "M3 4h14v9H3zM7.5 16.5h5M10 13v3.5",
  themeLight: "M10 6.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M10 2.5v1.5M10 16v1.5M2.5 10H4M16 10h1.5M4.7 4.7l1.1 1.1M14.2 14.2l1.1 1.1M4.7 15.3l1.1-1.1M14.2 5.8l1.1-1.1",
  themeDark: "M16 12.2A6.5 6.5 0 0 1 7.8 4a6.5 6.5 0 1 0 8.2 8.2z",
};

export type IconName = Exclude<Page, "notfound"> | "collapse" | "expand" | "signIn" | "refresh" | "kebab" | "sync" | "restart" | "terminal" | "lock" | "pod" | "secret" | "copy" | "edit" | "external" | "warn" | "themeSystem" | "themeLight" | "themeDark";

export function Icon({ name }: { name: IconName }) {
  const d = PATHS[name];
  if (!d) return null;
  return (
    <svg className="icon" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={name === "kebab" ? 2.8 : 1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={d} />
    </svg>
  );
}

// Resource kinds in the tree, drawn as plain shapes.
const KIND_PATHS: Record<string, string> = {
  store: "M12.5 3.5a4 4 0 1 1-3.2 6.4L4 15.2V17h2.5v-1.5H8V14l1.6-1.6M13.5 6.5h.01",
  cluster: "M10 3l7 3.5-7 3.5-7-3.5zM3 10l7 3.5 7-3.5M3 13.5l7 3.5 7-3.5",
  external: "M4.5 9a5.5 5.5 0 0 1 9.8-3.2M15.5 11a5.5 5.5 0 0 1-9.8 3.2M14.8 3v3h-3M5.2 17v-3h3",
  secret: "M5 9h10v8H5zM7 9V6.5a3 3 0 0 1 6 0V9M10 12.5v2",
  workload: "M10 2.5l6.5 3.5v8L10 17.5 3.5 14V6zM3.5 6L10 9.5 16.5 6M10 9.5v8",
  pod: "M10 3l6 3.5v7L10 17l-6-3.5v-7zM10 8.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3",
  more: "M5 10h.01M10 10h.01M15 10h.01",
};

export function KindIcon({ kind }: { kind: string }) {
  const d = KIND_PATHS[kind] ?? KIND_PATHS.workload;
  return (
    <svg className="kind-icon" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={kind === "more" ? 3 : 1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={d} />
    </svg>
  );
}

// A health mark: a check, a clock, a cross or a dash in a circle.
const STATUS_PATHS: Record<string, string> = {
  ok: "M5.5 8.2l1.8 1.8 3.4-3.8",
  pending: "M8 4.8V8l2 1.4",
  failed: "M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4",
  idle: "M5.5 8h5",
};

export function StatusIcon({ tone }: { tone: string }) {
  const d = STATUS_PATHS[tone] ?? STATUS_PATHS.idle;
  return (
    <svg className={`status-icon status-${tone}`} width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <circle cx="8" cy="8" r="6.4" />
      <path d={d} />
    </svg>
  );
}
