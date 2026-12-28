import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { SessionContext, useMe } from "./actions";
import {
  ApiError, DEMO_MODE, fetchCredential, fetchInventory, fetchSecretDetail, fetchSettings,
  type CredentialDetail, type Inventory, type SecretDetail as SecretDetailData,
} from "./api";
import { CliPage } from "./CliPage";
import { CredentialList } from "./CredentialList";
import { CredentialPage } from "./CredentialPage";
import { nowMs, setClock } from "./clock";
import { clampStep, loadFixture, storyCredential, withStorySecrets, withStoryState } from "./demo";
import { DemoActionProvider } from "./demo/DemoActions";
import rawFixture from "./demo/fixture.json";
import { bindingsOfSecret, findSource, readyBucket } from "./inventory";
import { Icon } from "./icons";
import { applyOperations, applySecretOperations, settled } from "./demo/overlay";
import { OperationNotices, OperationsContext, useOperationsState } from "./operation";
import { LogoMark } from "./Logo";
import { NotFound } from "./ui/NotFound";
import { OverviewPage } from "./OverviewPage";
import { credentialHref, parseRoute, routeKey, section, type Page, type Route } from "./route";
import { ScopePage } from "./ScopePage";
import { SecretDetail, SecretsPage } from "./SecretsPage";
import { SourceDetail, SourcesPage } from "./SourcesPage";
import { StoryBar } from "./StoryBar";
import { podFactsById } from "./pages/overview/attention";
import { AppBar, type Density } from "./shell/AppBar";
import { ShortcutSheet } from "./shell/ShortcutSheet";
import { focusSearch, useShortcuts } from "./shell/shortcuts";
import { useCredentialDetails } from "./shell/useCredentialDetails";
import "./shell/shell.css";
import type { CliSample, Credential, Fixture, Settings } from "./types";

function useRoute(): Route {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const update = () => setHash(window.location.hash);
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return parseRoute(hash);
}

const NO_HISTORY: never[] = [];

// The demo replays confirmed operations on its data against the shared clock in clock.ts.
// This re-renders while they run, and stops once they settle.
function useDemoClock(active: boolean, history: Array<{ startedAt: string }>, step: number): number {
  const [now, setNow] = useState(() => nowMs());
  const running = active && history.length > 0 && !settled(history as Parameters<typeof settled>[0], now);
  useEffect(() => {
    setNow(nowMs());
    if (!running) return;
    const timer = window.setInterval(() => setNow(nowMs()), 500);
    return () => window.clearInterval(timer);
  }, [running, history.length, step]);
  return now;
}

const INVENTORY_PAGES: Page[] = ["overview", "sources", "source", "secrets", "credentials"];

const REFRESH_MS = 30_000;

// The text of an API 404.
const NOT_IN_SNAPSHOT = /not in the current snapshot/i;

// Loads data for a key and reloads it on an interval. When a reload fails it keeps the last
// good data and the error together, so the shell can say the data is old. A 404 drops the data.
function useLive<T>(load: ((signal: AbortSignal) => Promise<T>) | null, key: string) {
  const [state, setState] = useState<{ key: string; data?: T; error?: string; at?: number }>({ key });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!load) return;
    const bump = () => setTick((value) => value + 1);
    const timer = window.setInterval(bump, REFRESH_MS);
    window.addEventListener("rotaseer:refresh", bump);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("rotaseer:refresh", bump);
    };
  }, [load === null]);
  useEffect(() => {
    if (!load) return;
    const controller = new AbortController();
    load(controller.signal)
      .then((data) => setState({ key, data, at: Date.now() }))
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === "AbortError") return;
        // fetch throws a TypeError with browser wording when the server cannot be reached.
        const error = reason instanceof Error && !(reason instanceof TypeError) ? reason.message : "The server could not be reached.";
        const gone = reason instanceof ApiError && reason.status === 404;
        setState((previous) => (previous.key === key && previous.data !== undefined && !gone ? { ...previous, error } : { key, error }));
      });
    return () => controller.abort();
  }, [key, tick, load === null]);
  return state.key === key ? state : { key };
}

export const NAV: Array<{ page: Exclude<Page, "notfound">; href: string; label: string }> = [
  { page: "overview", href: "#/", label: "Overview" },
  { page: "credentials", href: "#/credentials", label: "Credentials" },
  { page: "secrets", href: "#/secrets", label: "Secrets" },
  { page: "sources", href: "#/sources", label: "Sources" },
  { page: "scope", href: "#/scope", label: "Scope" },
  { page: "cli", href: "#/cli", label: "CLI" },
];

// The CLI sample is static example text, so the live dashboard shows it too and says so.
const CLI_SAMPLE = (rawFixture as unknown as Fixture).cli as CliSample;
const ExampleCliPage: ComponentType<{ sample: CliSample; example?: boolean }> = CliPage;

interface NavBadge { count: number; failing: boolean }

// What each nav item shows next to its label, taken from the inventory that is already loaded.
export function navBadges(data: Inventory | undefined): Partial<Record<Page, NavBadge>> {
  if (!data) return {};
  return {
    sources: { count: data.sources.length, failing: data.sources.some((item) => item.ready === "False") },
    secrets: { count: data.secrets.length, failing: data.secrets.some((item) => readyBucket(item.ready) === "failing") },
    credentials: { count: data.credentials.length, failing: data.credentials.some((item) => item.verdict === "BLOCKED") },
  };
}

interface Crumb { label: string; href?: string }

export function crumbsFor(route: Route, credentialName?: string): Crumb[] {
  const nav = (page: Page) => NAV.find((item) => item.page === page)!;
  switch (route.page) {
    case "source": return [{ label: "Sources", href: nav("sources").href }, { label: route.namespace ? `${route.namespace}/${route.name}` : route.name }];
    case "secret": return [{ label: "Secrets", href: nav("secrets").href }, { label: `${route.namespace}/${route.name}` }];
    case "credential": return [{ label: "Credentials", href: nav("credentials").href }, { label: credentialName ?? route.id }];
    case "notfound": return [{ label: "Not found" }];
    default: return [{ label: nav(route.page).label }];
  }
}

const SIDEBAR_KEY = "rotaseer.sidebar";

function useCollapsed(): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(() => {
    try { return window.localStorage.getItem(SIDEBAR_KEY) === "collapsed"; } catch { return false; }
  });
  const toggle = () => setCollapsed((value) => {
    try { window.localStorage.setItem(SIDEBAR_KEY, value ? "open" : "collapsed"); } catch { /* storage off */ }
    return !value;
  });
  return [collapsed, toggle];
}

const DENSITY_KEY = "rotaseer.density";

function useDensity(): [Density, (value: Density) => void] {
  const [density, setDensity] = useState<Density>(() => {
    try { return window.localStorage.getItem(DENSITY_KEY) === "compact" ? "compact" : "comfortable"; } catch { return "comfortable"; }
  });
  const change = (value: Density) => {
    setDensity(value);
    try { window.localStorage.setItem(DENSITY_KEY, value); } catch { /* storage off */ }
  };
  return [density, change];
}

function LiveSession({ children }: { children: ReactNode }) {
  const me = useMe(true);
  return <SessionContext.Provider value={me}>{children}</SessionContext.Provider>;
}

// The demo build runs every button on the demo data. The live build asks the server who you are.
export default function App() {
  const operations = useOperationsState();
  const session = (children: ReactNode) => (DEMO_MODE ? <DemoActionProvider>{children}</DemoActionProvider> : <LiveSession>{children}</LiveSession>);
  return <OperationsContext.Provider value={operations}>{session(<Shell />)}</OperationsContext.Provider>;
}

function Shell() {
  const [collapsed, toggleSidebar] = useCollapsed();
  const [density, setDensity] = useDensity();
  const [sheet, setSheet] = useState(false);
  const route = useRoute();
  const fixture = useMemo<Fixture | null>(() => {
    if (!DEMO_MODE) return null;
    const loaded = loadFixture();
    setClock(Date.parse(loaded.story[0].at));
    return loaded;
  }, []);
  const [step, setStep] = useState(0);
  const fromStory = useRef(false);

  const goTo = useCallback((hash: string) => { window.location.hash = hash; }, []);
  useShortcuts({ go: goTo, help: () => setSheet(true), search: () => { focusSearch(); } });

  const key = routeKey(route);
  useEffect(() => {
    if (fromStory.current) {
      fromStory.current = false;
      return;
    }
    window.scrollTo(0, 0);
    document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true });
  }, [key]);

  const changeStep = (index: number) => {
    if (!fixture) return;
    const next = clampStep(index, fixture.story.length);
    // Each story step is a moment in the rotation, so the demo clock moves to it.
    setClock(Date.parse(fixture.story[next].at));
    setStep(next);
    const target = credentialHref(fixture.story[next].credentialId);
    if (window.location.hash !== target) {
      fromStory.current = true;
      window.location.hash = target;
    }
  };

  const needsInventory = !fixture && INVENTORY_PAGES.includes(route.page);
  const inventory = useLive<Inventory>(needsInventory ? fetchInventory : null, "inventory");
  const settings = useLive<Settings>(fixture ? null : fetchSettings, "settings");
  const detail = useLive<CredentialDetail>(fixture || route.page !== "credential" ? null : (signal) => fetchCredential(route.id, signal), key);
  const secretDetail = useLive<SecretDetailData>(fixture || route.page !== "secret" ? null : (signal) => fetchSecretDetail(route.namespace, route.name, signal), key);

  const operations = useContext(OperationsContext);
  const allHistory = operations?.history ?? NO_HISTORY;
  const clock = useDemoClock(!!fixture, allHistory, step);
  // Back in the story, an operation confirmed at a later step has not happened yet.
  const history = useMemo(() => (fixture ? allHistory.filter((operation) => Date.parse(operation.startedAt) <= clock) : allHistory), [fixture, allHistory, clock]);
  const wantsDetails = !fixture && (route.page === "overview" || route.page === "credentials");
  const liveDetails = useCredentialDetails(inventory.data?.credentials, wantsDetails, inventory.at);
  const story = fixture?.story[step];
  // Every demo page reads a credential as it is at the current step, with the simulated actions on top.
  const demoDetails = useMemo(
    () => (fixture ? Object.fromEntries(Object.entries(fixture.details).map(([id, credential]) => {
      const rotation = story?.credentialId === id ? story.rotation : null;
      return [id, applyOperations(storyCredential(credential, story), history, clock, rotation)];
    })) : undefined),
    [fixture, story, history, clock],
  );
  const details: Record<string, Credential> | undefined = fixture ? demoDetails : liveDetails.details;
  // Pod counts are only shown once every detail is in, so a tile never counts half the pods.
  const facts = useMemo(() => (fixture || liveDetails.complete ? podFactsById(details ?? {}) : undefined), [fixture, liveDetails.complete, details]);

  const now = fixture ? new Date(clock) : new Date();
  // The demo looks at its cluster all the time, so it observed it now.
  const currentSettings = fixture ? { ...fixture.settings, observedAt: new Date(clock).toISOString() } : settings.data;

  const data: Inventory | undefined = fixture
    ? {
      sources: fixture.sources,
      secrets: applySecretOperations(withStorySecrets(fixture.secrets, story?.secrets), history, clock, story?.rotation ?? null),
      credentials: withStoryState(fixture.credentials, story?.credentialId, story?.rotation?.state),
    }
    : inventory.data;
  const waiting = <Status error={inventory.error} />;

  let content: ReactNode;
  switch (route.page) {
    case "overview":
      content = data ? <OverviewPage {...data} settings={currentSettings} now={now} details={details} facts={facts} /> : waiting;
      break;
    case "sources":
      content = data ? <SourcesPage sources={data.sources} namespaces={currentSettings?.namespaces} /> : waiting;
      break;
    case "source": {
      const source = data && findSource(data.sources, route);
      content = !data ? waiting : source
        ? <SourceDetail source={source} secrets={data.secrets} credentials={data.credentials} now={now} />
        : <NotFound what="source" detail={route.namespace ? `${route.kind}/${route.namespace}/${route.name}` : `${route.kind}/${route.name}`} to={{ href: "#/sources", label: "Back to Sources" }} />;
      break;
    }
    case "secrets":
      content = data ? <SecretsPage secrets={data.secrets} filters={route.filters} now={now} namespaces={currentSettings?.namespaces} /> : waiting;
      break;
    case "secret": {
      let shown: SecretDetailData | undefined;
      if (fixture && data) {
        const secret = data.secrets.find((item) => item.namespace === route.namespace && item.name === route.name);
        if (secret) shown = { secret, sources: data.sources, credentials: data.credentials, found: bindingsOfSecret(Object.values(demoDetails!), secret) };
      } else shown = secretDetail.data;
      content = shown
        ? <SecretDetail {...shown} now={now} />
        : fixture || (secretDetail.error && NOT_IN_SNAPSHOT.test(secretDetail.error))
          ? <NotFound what="SyncedSecret" detail={`${route.namespace}/${route.name}`} to={{ href: "#/secrets", label: "Back to Secrets" }} />
          : <Status error={secretDetail.error} />;
      break;
    }
    case "credentials":
      content = data ? <CredentialList key={key} items={data.credentials} details={details} facts={facts} initialFilters={{ verdict: route.verdict ?? "", state: route.state ?? "", pods: route.pods ?? "" }} /> : waiting;
      break;
    case "credential": {
      const rotation = fixture ? (story && story.credentialId === route.id ? story.rotation : null) : detail.data?.rotation ?? null;
      const credential = fixture ? demoDetails![route.id] : detail.data?.credential;
      content = credential
        ? <CredentialPage credential={credential} rotation={rotation} settings={currentSettings} demo={DEMO_MODE} now={now} />
        : fixture || (detail.error && NOT_IN_SNAPSHOT.test(detail.error))
          ? <NotFound what="credential" detail={route.id} to={{ href: "#/credentials", label: "Back to Credentials" }} />
          : <Status error={detail.error} />;
      break;
    }
    case "notfound":
      content = <NotFound what="page" detail={route.hash} />;
      break;
    case "cli":
      content = <ExampleCliPage sample={CLI_SAMPLE} example />;
      break;
    case "scope":
      content = currentSettings ? <ScopePage settings={currentSettings} /> : <Status error={settings.error} />;
      break;
  }

  const current = section(route.page);
  const badges = navBadges(data);
  const credentialName = route.page === "credential" ? (fixture ? fixture.details[route.id]?.displayName : detail.data?.credential.displayName) : undefined;
  const crumbs = crumbsFor(route, credentialName);
  const refreshedAt = Math.max(0, ...[inventory.at, settings.at, detail.at, secretDetail.at].map((value) => value ?? 0));
  const away = !(route.page === "credential" && story && route.id === story.credentialId);
  const staleError = [inventory, settings, detail, secretDetail].find((item) => item.data !== undefined && item.error)?.error;
  const refresh = () => window.dispatchEvent(new Event("rotaseer:refresh"));
  return (
    <div className={collapsed ? "shell collapsed" : "shell"} data-density={density}>
      <a className="skip-link" href="#content" onClick={(event) => { event.preventDefault(); document.getElementById("content")?.focus(); }}>Skip to content</a>
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="#/" aria-label="Rotaseer overview"><LogoMark size={26} /><span className="nav-label">Rotaseer</span></a>
          <nav aria-label="Main">
            {NAV.map((item) => {
              const badge = badges[item.page];
              return (
                <a key={item.page} href={item.href} title={collapsed ? item.label : undefined} aria-current={current === item.page ? "page" : undefined}>
                  <Icon name={item.page} /><span className="nav-label">{item.label}</span>
                  {badge && (
                    <span className="nav-count" title={badge.failing ? `${badge.count}, some failing` : `${badge.count}`}>
                      {badge.failing && <span className="nav-fail" aria-hidden="true" />}
                      <span aria-hidden="true">{badge.count}</span>
                      <span className="sr-only">, {badge.count} in total{badge.failing ? ", some failing" : ""}</span>
                    </span>
                  )}
                </a>
              );
            })}
          </nav>
          <ScopeChip settings={currentSettings} demo={DEMO_MODE} error={settings.error ?? staleError} />
          <button type="button" className="sidebar-toggle" onClick={toggleSidebar} aria-expanded={!collapsed} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
            <Icon name={collapsed ? "expand" : "collapse"} /><span className="nav-label">Collapse</span>
          </button>
        </div>
      </header>
      <div className="workspace">
        <AppBar crumbs={crumbs} refreshedAt={refreshedAt} demo={DEMO_MODE} density={density} onDensity={setDensity} onRefresh={refresh} onHelp={() => setSheet(true)} />
        {fixture && <StoryBar steps={fixture.story} index={step} onChange={changeStep} away={away} />}
        {staleError && <StaleNotice error={staleError} onRetry={refresh} />}
        <main id="content" tabIndex={-1}>{route.page !== "credential" && <OperationNotices />}{content}</main>
      </div>
      {sheet && <ShortcutSheet onClose={() => setSheet(false)} />}
    </div>
  );
}

function ScopeChip({ settings, demo, error }: { settings?: Settings; demo: boolean; error?: string }) {
  const state = settings?.connectionStatus ?? "";
  const tone = error ? "failed" : state === "healthy" ? "ok" : state ? "pending" : "idle";
  const label = error ? "Not connected" : !settings ? "Connecting" : state === "healthy" ? "Connected" : state === "degraded" ? "Partial data" : state;
  const count = settings?.namespaces.length ?? 0;
  return (
    <a className="scope-chip" href="#/scope" aria-label={`Cluster scope: ${label}, ${count} ${count === 1 ? "namespace" : "namespaces"}, no secret values${demo ? ", demo data" : ""}. Open scope and access.`}>
      <span className={`scope-dot scope-${tone}`} aria-hidden="true" />
      <span className="scope-state">{label}</span>
      {settings && <span className="scope-part">{count} {count === 1 ? "namespace" : "namespaces"}</span>}
      <span className="scope-part">No values</span>
      {demo && <span className="scope-demo">Demo data</span>}
    </a>
  );
}

// A reload failed after a good one. The page keeps the old data, so say it is old.
function StaleNotice({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <div className="stale-notice" role="alert">
      <p><strong>Could not refresh.</strong> The data below is from the last refresh and may be out of date. {error}</p>
      <button type="button" className="button small" onClick={onRetry}>Retry</button>
    </div>
  );
}

function Status({ error }: { error?: string }) {
  if (error) return <div className="error" role="alert"><p><strong>Could not load data.</strong> {error}</p><button className="button" onClick={() => window.location.reload()}>Retry</button></div>;
  return <p className="loading" role="status">Loading</p>;
}
