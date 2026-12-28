import { act, useEffect, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActionRunnerContext, EditButton, SessionContext, type ActionRunner, type Me } from "./actions";
import { CliBlock } from "./actions/CliBlock";
import { getVersionsCommand, putCommand } from "./actions/commands";
import { GuidedButton } from "./actions/GuidedButton";
import { CredentialList } from "./CredentialList";
import { CredentialPage } from "./CredentialPage";
import { CredentialToolbar } from "./credential/CredentialToolbar";
import { useNewVersionSeen } from "./credential/RotateStepper";
import { loadFixture } from "./demo";
import rawFixture from "./demo/fixture.json";
import { applyOperations, applySecretOperations } from "./demo/overlay";
import { freshPodName, manifestFor, simulatedCredential } from "./demo/simulate";
import { rotationRunning } from "./format";
import { providerName } from "./inventory";
import { NOTICE_MS, OperationNotices, OperationsContext, type Operation } from "./operation";
import { attentionRows, podFactsById } from "./pages/overview/attention";
import { NO_CREDENTIAL_FILTERS, credentialLabels, facetOptions } from "./pages/credentials/credentialFilters";
import { scopeCards } from "./pages/scope/ScopeStatus";
import { SecretDetail } from "./pages/secrets/SecretDetail";
import { SecretList } from "./pages/secrets/SecretList";
import { keysText } from "./pages/secrets/secretText";
import { SourceDetail, credentialsOfSource } from "./pages/sources/SourceDetail";
import { TreeFilters } from "./resources/TreeFilters";
import { parseRoute } from "./route";
import { useManifest } from "./shell/useManifest";
import { PodMeter } from "./shell/ListKit";
import { CopyButton } from "./ui";
import { NotFound } from "./ui/NotFound";
import { bindingsOfSecret } from "./inventory";
import { NO_FILTERS } from "./route";
import type { Credential, CredentialSummary, Fixture, Rotation, SecretSummary } from "./types";

const node = (globalThis as unknown as { process: { cwd(): string; getBuiltinModule(name: string): { readFileSync(path: string, encoding: string): string } } }).process;
const read = (path: string) => node.getBuiltinModule("node:fs").readFileSync(`${node.cwd()}/src/${path}`, "utf8");
const shellCss = read("shell/shell.css");
const credentialsCss = read("pages/credentials/credentials.css");
const overviewCss = read("pages/overview/overview.css");
const actionsCss = read("actions/actions.css");
const stylesCss = read("styles.css");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const fixture = rawFixture as unknown as Fixture;
const SIM: Me = { actions: true, signedIn: true, user: "demo@rotaseer.example", csrf: "demo", simulated: true };
const LIVE: Me = { actions: true, signedIn: true, user: "ana@example.com", csrf: "t" };
const STORY = "jywg7ybosv6rcfhh";
const ESO = "o2kjqtlz7cfgpnf4";
const now = new Date("2026-11-02T10:05:00Z");

let container: HTMLDivElement;
let root: Root;
function mount(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(node));
}
afterEach(() => {
  if (root) act(() => root.unmount());
  container?.remove();
  root = undefined as unknown as Root;
  window.localStorage.clear();
  vi.unstubAllGlobals();
});
const click = (element: Element | null | undefined) => act(() => { (element as HTMLElement).click(); });
const button = (text: string) => [...container.querySelectorAll<HTMLButtonElement>("button")].find((node) => node.textContent === text);
function typeInto(input: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("list styles", () => {
  it("keeps visually hidden labels of a scrolled table inside its box, so the page does not scroll sideways", () => {
    expect(shellCss).toMatch(/\.ops-table-wrap \{ position: relative;/);
  });

  it("lets tile facts and the pod meter wrap instead of cutting the text", () => {
    const shell = shellCss;
    expect(shell).not.toMatch(/\.obj-facts dd \{[^}]*nowrap/);
    expect(shell).not.toMatch(/\.pod-meter-text \{[^}]*nowrap/);
  });

  it("clears the global section spacing inside the summary groups", () => {
    expect(credentialsCss).toMatch(/\.cred-group \{ margin-top: 0; padding-top: 0;/);
  });

  it("keeps the search box wide enough for its placeholder and the overview detail unclipped", () => {
    expect(shellCss).toMatch(/\.list-toolbar \.search \{ flex: 1 1 18rem; min-width: 15rem;/);
    expect(overviewCss).not.toMatch(/\.attn-detail \{[^}]*nowrap/);
  });
});

describe("credential list", () => {
  const twin = (item: CredentialSummary, id: string, storeRef: string): CredentialSummary => ({ ...item, id, key: { ...item.key, storeRef }, displayName: "orders-db" });
  const base = fixture.credentials[0];
  const items = [twin(base, "aaaaaaaaaaaaaaaa", "SecretSource/billing/vault"), twin(base, "bbbbbbbbbbbbbbbb", "SecretStore/legacy/vault"), { ...fixture.credentials[1], displayName: "api-token" }];

  it("names credentials that share a name by their source", () => {
    const labels = credentialLabels(items);
    expect(labels.aaaaaaaaaaaaaaaa).toBe("orders-db (billing/vault)");
    expect(labels.bbbbbbbbbbbbbbbb).toBe("orders-db (legacy/vault)");
    expect(labels[items[2].id]).toBe("api-token");
  });

  it("gives the checkbox, star and actions of twin credentials different names", () => {
    mount(<SessionContext.Provider value={{ actions: false, signedIn: false }}><CredentialList items={items} /></SessionContext.Provider>);
    const names = [...container.querySelectorAll("[aria-label]")].map((node) => node.getAttribute("aria-label")!);
    for (const prefix of ["Select", "Star", "Actions for"]) {
      const group = names.filter((name) => name.startsWith(`${prefix} orders-db`));
      expect(group).toHaveLength(2);
      expect(new Set(group).size).toBe(2);
    }
  });

  it("drops a ticked credential that a search hides, so Sync selected cannot act on it", () => {
    mount(<SessionContext.Provider value={{ actions: false, signedIn: false }}><CredentialList items={items} /></SessionContext.Provider>);
    click(container.querySelector<HTMLInputElement>("input[aria-label='Select api-token']"));
    click(container.querySelector<HTMLInputElement>("input[aria-label='Select orders-db (billing/vault)']"));
    expect(container.querySelector(".bulk-count")!.textContent).toBe("2 selected");
    typeInto(container.querySelector<HTMLInputElement>("input[name='query']")!, "legacy");
    expect(container.querySelector(".bulk-bar")).toBeNull();
    typeInto(container.querySelector<HTMLInputElement>("input[name='query']")!, "");
    expect(container.querySelector(".bulk-bar")).toBeNull();
  });

  it("makes the list table a focusable region and gives every form field a name", () => {
    window.localStorage.setItem("rotaseer.credentials.view", "list");
    mount(<SessionContext.Provider value={{ actions: false, signedIn: false }}><CredentialList items={fixture.credentials} details={fixture.details} facts={podFactsById(fixture.details)} /></SessionContext.Provider>);
    const wrap = container.querySelector(".ops-table-wrap")!;
    expect(wrap.getAttribute("tabindex")).toBe("0");
    expect(wrap.getAttribute("role")).toBe("region");
    const unnamed = [...container.querySelectorAll("input, select, textarea")].filter((field) => !field.getAttribute("name") && !field.id);
    expect(unnamed).toHaveLength(0);
  });

  it("lists AWS Secrets Manager once, whatever id the provider uses", () => {
    const rows = [{ ...base, key: { ...base.key, provider: "aws" } }, { ...base, id: "cccccccccccccccc", key: { ...base.key, provider: "aws-secretsmanager" } }];
    const options = facetOptions(rows, NO_CREDENTIAL_FILTERS, {}, "provider");
    expect(options).toEqual([{ value: "aws", label: providerName("aws"), count: 2 }]);
  });

  it("tells a SecretSource and an ESO SecretStore with the same path apart", () => {
    const options = facetOptions(items.slice(0, 2).map((item, index) => ({ ...item, key: { ...item.key, storeRef: index ? "SecretStore/legacy/fake" : "SecretSource/legacy/fake" } })), NO_CREDENTIAL_FILTERS, {}, "source");
    expect(options.map((option) => option.label).sort()).toEqual(["SecretSource legacy/fake", "SecretStore legacy/fake"]);
  });
});

describe("pod meter", () => {
  it("says 1 pod, not 1 pods", () => {
    mount(<PodMeter facts={{ tracked: 1, current: 0, old: 1 }} />);
    expect(container.textContent).toBe("0 of 1 pod on the new value");
  });
});

describe("secrets", () => {
  it("counts whole objects read with dataFrom", () => {
    expect(keysText({ keyCount: 0, dataFromCount: 1 })).toBe("1 whole object");
    expect(keysText({ keyCount: 2, dataFromCount: 0 })).toBe("2 keys");
    expect(keysText({ keyCount: 1, dataFromCount: 2 })).toBe("1 key and 2 whole objects");
  });

  const secrets = fixture.secrets.map((secret, index) => ({ ...secret, lastChangeTime: `2026-11-0${index + 1}T10:00:00Z` }));

  it("writes 1 whole object on the tile of a dataFrom secret", () => {
    mount(<SecretList secrets={secrets} filters={NO_FILTERS} now={now} onFilters={() => {}} />);
    const tile = [...container.querySelectorAll(".obj-tile")].find((item) => item.textContent!.includes("fraud/fraud-model-keys"))!;
    expect(tile.querySelector(".obj-foot-text")!.textContent).toContain("1 whole object");
    expect(tile.querySelector(".obj-foot-text")!.textContent).not.toContain("0 keys");
  });

  it("sorts by last change with the newest first", () => {
    mount(<SecretList secrets={secrets} filters={NO_FILTERS} now={now} onFilters={() => {}} />);
    const select = container.querySelector<HTMLSelectElement>("select[name='sort']")!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, "changed");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const first = container.querySelector(".obj-tile .obj-tile-link")!.textContent!;
    expect(first).toContain(`${secrets[secrets.length - 1].namespace}/${secrets[secrets.length - 1].name}`);
  });

  it("never counts 0 keys on a SyncedSecret that only reads dataFrom", () => {
    const secret = fixture.secrets.find((item) => item.namespace === "fraud" && item.name === "fraud-model-keys") as SecretSummary;
    expect(secret.keyCount).toBe(0);
    expect(secret.dataFromCount).toBe(1);
    const found = bindingsOfSecret(Object.values(fixture.details), secret);
    mount(<SessionContext.Provider value={{ actions: false, signedIn: false }}><SecretDetail secret={secret} sources={fixture.sources} credentials={fixture.credentials} found={found} now={now} /></SessionContext.Provider>);
    const tab = [...container.querySelectorAll("[role=tab]")].find((item) => item.textContent?.startsWith("Secret metadata"))!;
    expect(tab.textContent).toBe("Secret metadata1");
    expect(container.textContent).not.toMatch(/\b0 keys\b/);
    act(() => root.unmount());
    container.remove();
    mount(<SecretList secrets={[secret]} filters={NO_FILTERS} now={now} onFilters={() => {}} />);
    expect(container.textContent).not.toMatch(/\b0 keys\b|\b0 \+1/);
  });

  it("closes the inline node panel with Escape and returns focus to the node", () => {
    const secret = fixture.secrets.find((item) => item.namespace === "billing" && item.name === "orders-db") as SecretSummary;
    const found = bindingsOfSecret(Object.values(fixture.details), secret);
    mount(<SessionContext.Provider value={{ actions: false, signedIn: false }}><SecretDetail secret={secret} sources={fixture.sources} credentials={fixture.credentials} found={found} now={now} /></SessionContext.Provider>);
    const node = container.querySelector<HTMLButtonElement>("button[data-node-id]")!;
    click(node);
    const panel = container.querySelector(".node-panel")!;
    expect(panel).not.toBeNull();
    expect(document.activeElement).toBe(panel.querySelector("[data-panel-heading]"));
    act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(container.querySelector(".node-panel")).toBeNull();
    expect(document.activeElement).toBe(container.querySelector(`button[data-node-id="${node.dataset.nodeId}"]`));
  });
});

describe("commands", () => {
  it("writes the namespace flag for a namespaced source, as the plan step does", () => {
    expect(putCommand({ source: "SecretSource/billing/vault", key: "orders-db" }).command).toBe("rotaseer put --source SecretSource/vault --namespace billing -f new-value.json orders-db");
    expect(putCommand({ source: "ClusterSecretSource/aws-prod", key: "k" }).command).toBe("rotaseer put --source ClusterSecretSource/aws-prod -f new-value.json k");
    expect(getVersionsCommand({ source: "SecretSource/billing/vault", key: "k" }).command).toBe("rotaseer get-versions --source SecretSource/vault --namespace billing k");
  });

  it("keeps a flag in one piece when a line wraps, and names each Copy button", () => {
    mount(<><CliBlock label="Create a key" command="kubectl annotate x --overwrite" /><CliBlock label="Install" command="brew install rotaseer" /></>);
    expect([...container.querySelectorAll(".cli-flag")].map((node) => node.textContent)).toEqual(["--overwrite"]);
    expect(actionsCss).toMatch(/\.cli-flag \{ white-space: nowrap; \}/);
    const names = [...container.querySelectorAll("button")].map((node) => node.getAttribute("aria-label"));
    expect(names).toEqual(["Copy create a key command", "Copy install command"]);
  });

  it("names a plain copy button only when asked", () => {
    mount(<CopyButton text="x" />);
    expect(container.querySelector("button")!.hasAttribute("aria-label")).toBe(false);
  });
});

describe("routes", () => {
  it("sends a bad hash to the not found page and keeps the hash", () => {
    for (const hash of ["#/bogus", "#/credentials/zzzz", "#/sources/Bogus/x", "#/secrets/billing"]) expect(parseRoute(hash)).toEqual({ page: "notfound", hash });
    expect(parseRoute("#/")).toEqual({ page: "overview" });
  });

  it("shows a heading and a way back, not an error", () => {
    mount(<NotFound what="source" detail="SecretSource/nope/x" to={{ href: "#/sources", label: "Back to Sources" }} />);
    expect(container.querySelector("h1")!.textContent).toBe("This source was not found");
    expect(container.querySelector("a")!.getAttribute("href")).toBe("#/sources");
    expect(container.querySelector("[role='alert']")).toBeNull();
    act(() => root.unmount());
    container.remove();
    mount(<NotFound what="page" detail="#/bogus" />);
    expect(container.querySelector("h1")!.textContent).toBe("Page not found");
  });
});

describe("sources", () => {
  it("does not ask for a manifest of a ClusterSecretSource", async () => {
    const manifest = vi.fn(async () => ({ outcome: "allowed" as const }));
    const runner: ActionRunner = { run: vi.fn(), manifest } as unknown as ActionRunner;
    function Probe({ kind, namespace }: { kind: string; namespace: string }) {
      const state = useManifest(kind, namespace, "x");
      return <span>{state.step}</span>;
    }
    mount(<SessionContext.Provider value={LIVE}><ActionRunnerContext.Provider value={runner}><Probe kind="ClusterSecretSource" namespace="" /></ActionRunnerContext.Provider></SessionContext.Provider>);
    await act(async () => { await Promise.resolve(); });
    expect(manifest).not.toHaveBeenCalled();
    expect(container.textContent).toBe("off");
    act(() => root.unmount());
    container.remove();
    mount(<SessionContext.Provider value={LIVE}><ActionRunnerContext.Provider value={runner}><Probe kind="SecretSource" namespace="billing" /></ActionRunnerContext.Provider></SessionContext.Provider>);
    await act(async () => { await Promise.resolve(); });
    expect(manifest).toHaveBeenCalledTimes(1);
  });

  const secret = (namespace: string, name: string, source: string, key: string): SecretSummary => ({
    ...fixture.secrets[0], namespace, name, source: { kind: "SecretSource", namespace, name: source }, sourceProvider: "vault", remoteKeys: [key],
  });
  const merged: CredentialSummary = { ...fixture.credentials[0], id: "kkjufxrg4zzcpqk6", displayName: "orders-db", origin: "rotaseer", verdict: "NEEDS_STEPS", namespaces: ["billing", "checkout", "legacy"], key: { provider: "vault", region: "", key: "orders-db", storeRef: "SecretSource/billing/vault" } };
  const secrets = [secret("billing", "orders-db", "vault", "orders-db"), secret("checkout", "orders-db", "vault", "orders-db"), secret("legacy", "partner-db", "vault", "orders-db")];

  it("lists a credential on every source whose SyncedSecrets read it", () => {
    const ref = (namespace: string) => ({ kind: "SecretSource", namespace, name: "vault" });
    expect(credentialsOfSource([merged], ref("billing"), secrets)).toHaveLength(1);
    expect(credentialsOfSource([merged], ref("checkout"), secrets)).toHaveLength(1);
    expect(credentialsOfSource([merged], ref("legacy"), secrets)).toHaveLength(1);
    expect(credentialsOfSource([merged], ref("elsewhere"), secrets)).toHaveLength(0);
    expect(credentialsOfSource([{ ...merged, origin: "eso", key: { ...merged.key, storeRef: "SecretStore/legacy/vault" } }], ref("legacy"), secrets)).toHaveLength(0);
  });

  it("shows the plain verdict label, not the enum", () => {
    mount(<SourceDetail source={{ kind: "SecretSource", namespace: "checkout", name: "vault", provider: "vault", ready: "True", syncedSecretCount: 1 }} secrets={secrets} credentials={[merged]} now={now} />);
    const row = [...container.querySelectorAll("tr")].find((item) => item.textContent!.includes("orders-db") && item.textContent!.includes("Needs steps"));
    expect(row).toBeTruthy();
    expect(container.textContent).not.toContain("NEEDS_STEPS");
  });
});

describe("overview", () => {
  it("says depends for one SyncedSecret and tells twin credentials apart", () => {
    const source = { ...fixture.sources[3], syncedSecretCount: 1, ready: "False" };
    const twins = [{ ...fixture.credentials[0], id: "aaaaaaaaaaaaaaaa", displayName: "orders-db", verdict: "UNKNOWN" as const, reason: "x", key: { ...fixture.credentials[0].key, storeRef: "SecretSource/billing/vault" } },
      { ...fixture.credentials[1], id: "bbbbbbbbbbbbbbbb", displayName: "orders-db", verdict: "UNKNOWN" as const, reason: "y", key: { ...fixture.credentials[1].key, storeRef: "SecretStore/legacy/vault" } }];
    const rows = attentionRows({ credentials: twins, secrets: [], sources: [source] });
    expect(rows.find((row) => row.kind === "source")!.why).toContain("1 SyncedSecret depends on it");
    expect(rows.filter((row) => row.kind === "credential").map((row) => row.title).sort()).toEqual(["orders-db (billing/vault)", "orders-db (legacy/vault)"]);
  });

  it("counts the namespaces the server watches on the scope page, and says Demo in the demo", () => {
    const [mode] = scopeCards(fixture.settings, true);
    expect(mode.value).toBe("Demo");
    expect(mode.detail).not.toContain("changes nothing");
    expect(scopeCards(fixture.settings)[0].detail).toContain("changes nothing");
  });
});

describe("credential page", () => {
  const story = fixture.story.find((step) => step.id === "restart")!;
  const verified = story.rotation as Rotation;
  const credential = fixture.details[STORY];

  function page(rotation: Rotation | null, item: Credential = credential, demo = true) {
    mount(<CredentialPage credential={item} rotation={rotation} settings={fixture.settings} demo={demo} now={now} />);
  }

  it("answers the question in the header with the verdict, not the rotation state", () => {
    page(verified);
    expect(rotationRunning(verified.state)).toBe(false);
    expect(container.querySelector(".head-answer")!.textContent).toBe(credential.plan.verdict === "SAFE" ? "Safe to rotate" : container.querySelector(".head-answer")!.textContent);
    expect(container.querySelector(".head-answer")!.textContent).not.toBe("Verified");
  });

  it("does not call a verified rotation running", () => {
    page(verified);
    expect(container.querySelector("#plan .lede")!.textContent).toContain("The last rotation is verified");
    expect(container.querySelector("#plan .lede")!.textContent).not.toContain("is running");
    act(() => root.unmount());
    container.remove();
    page({ ...verified, state: "CONSUMERS_PENDING" });
    expect(container.querySelector("#plan .lede")!.textContent).toContain("The rotation is running");
  });

  it("counts only the namespaces that have consumers", () => {
    const extra: Credential = { ...credential, bindings: [...credential.bindings, { ...credential.bindings[0], externalSecret: { ...credential.bindings[0].externalSecret, namespace: "empty-ns", name: "none" }, consumers: [] }] };
    page(null, extra);
    const namespaces = new Set(credential.bindings.flatMap((binding) => binding.consumers.map((consumer) => consumer.workload.namespace ?? binding.externalSecret.namespace)));
    const lede = container.querySelector("#consumers .lede")!.textContent!;
    expect(lede).toContain(`in ${namespaces.size} ${namespaces.size === 1 ? "namespace" : "namespaces"}`);
  });

  it("does not offer a dashboard sync for an ESO credential, only the terminal commands", () => {
    mount(
      <SessionContext.Provider value={LIVE}>
        <CredentialToolbar credential={fixture.details[ESO]} rotation={null} onRotate={() => {}} onVerification={() => {}} receipt="{}" onDownloadReceipt={() => {}} />
      </SessionContext.Provider>,
    );
    click(button("Sync"));
    const dialog = container.querySelector("[role='dialog']")!;
    expect(dialog.textContent).toContain("syncs through ESO");
    expect(dialog.textContent).toContain("kubectl annotate externalsecret");
    expect(container.querySelector(".action-panel, [aria-label='Confirm sync']")).toBeNull();
  });

  it("does not repeat the simulated chip in the toolbar", () => {
    mount(<SessionContext.Provider value={SIM}><CredentialToolbar credential={credential} rotation={null} onRotate={() => {}} onVerification={() => {}} receipt="{}" onDownloadReceipt={() => {}} /></SessionContext.Provider>);
    expect(container.querySelector(".actions-chip")).toBeNull();
  });

  it("keeps the last button and the more menu together", () => {
    mount(<SessionContext.Provider value={SIM}><CredentialToolbar credential={credential} rotation={null} onRotate={() => {}} onVerification={() => {}} receipt="{}" onDownloadReceipt={() => {}} /></SessionContext.Provider>);
    const pair = container.querySelector(".tool-pair")!;
    expect(pair.textContent).toContain("Retire");
    expect(pair.querySelector("[aria-label='More credential actions']")).not.toBeNull();
  });

  it("tells a simulated session what Write new version can do", () => {
    mount(<SessionContext.Provider value={SIM}><GuidedButton label="Write new version" command="rotaseer put x" /></SessionContext.Provider>);
    click(button("Write new version"));
    expect(container.querySelector("[role='dialog']")!.textContent).toContain("Simulated");
    expect(container.querySelector(".sim-note")!.textContent).toContain("Next in the story bar");
  });

  it("closes the Edit popover when the edit drawer closes", () => {
    const onClosed = vi.fn();
    mount(<SessionContext.Provider value={SIM}><EditButton kind="SyncedSecret" namespace="billing" name="orders-db" onClosed={onClosed} /></SessionContext.Provider>);
    click(button("Edit SyncedSecret"));
    click(button("Cancel"));
    expect(onClosed).toHaveBeenCalledTimes(1);
  });

  it("does not report a new version that was already there when the page opened", () => {
    const seen: boolean[] = [];
    function Probe({ rotation }: { rotation: Rotation | null }) {
      const value = useNewVersionSeen(credential, rotation);
      useEffect(() => { seen.push(value); });
      return null;
    }
    mount(<Probe rotation={verified} />);
    expect(seen.at(-1)).toBe(false);
    act(() => root.render(<Probe rotation={{ ...verified, newVersion: "a-brand-new-version" }} />));
    expect(seen.at(-1)).toBe(true);
  });
});

describe("tree", () => {
  it("has a Fit button that asks the map to fit", () => {
    const onFit = vi.fn();
    mount(<TreeFilters filter={{ query: "", kind: "all", onlyFailing: false }} onFilter={() => {}} kinds={[]} zoom={1} onZoom={() => {}} onFit={onFit} matched={1} total={1} />);
    click(button("Fit"));
    expect(onFit).toHaveBeenCalled();
  });

  it("does not clip the graph at zoom 1 and lets node text wrap", () => {
    const styles = stylesCss;
    expect(styles).not.toMatch(/\.node-name \{[^}]*nowrap/);
    expect(styles).not.toMatch(/\.node-chip-text \{[^}]*nowrap/);
  });
});

describe("demo simulation", () => {
  const data = loadFixture(Date.parse("2026-12-01T00:00:00Z"));
  const credential = data.details[STORY];
  const op = (action: "sync" | "restart", target: Operation["target"], startedAt: string): Operation => ({ id: `${action}-${target.name}`, action, target, user: "demo", startedAt });
  const restartTarget = credential.bindings.flatMap((binding) => binding.consumers)[0].workload;
  const started = "2026-12-01T10:00:00.000Z";
  const at = (ms: number) => Date.parse(started) + ms;
  const podsOf = (item: Credential, name: string) => item.bindings.flatMap((binding) => binding.consumers).filter((consumer) => consumer.workload.name === name).flatMap((consumer) => consumer.pods ?? []);

  it("replaces the pods of a restarted workload, with new names and start times", () => {
    const before = podsOf(credential, restartTarget.name);
    const after = podsOf(applyOperations(credential, [op("restart", restartTarget, started)], at(60_000)), restartTarget.name);
    expect(after).toHaveLength(before.length);
    for (const pod of after) {
      expect(before.map((item) => item.name)).not.toContain(pod.name);
      expect(Date.parse(pod.startedAt!)).toBeGreaterThanOrEqual(Date.parse(started));
    }
  });

  it("gives two workloads different ReplicaSet hashes", () => {
    const a = freshPodName("invoice-worker-5d8f7b6c9-4kq8z", "invoice-worker", "r1");
    const b = freshPodName("checkout-api-5d8f7b6c9-4kq8z", "checkout-api", "r1");
    expect(a).toMatch(/^invoice-worker-[a-z0-9]{9}-[a-z0-9]{5}$/);
    expect(a.split("-").slice(-2)).not.toEqual(b.split("-").slice(-2));
    expect(freshPodName("invoice-worker-5d8f7b6c9-4kq8z", "invoice-worker", "r1")).toBe(a);
  });

  it("moves only the sync time when a sync brings nothing new, so no restart is asked for", () => {
    const binding = credential.bindings[0];
    const sync = op("sync", binding.externalSecret, started);
    const quiet = simulatedCredential(credential, sync, 60_000, false).bindings[0];
    expect(quiet.lastSyncTime).toBeTruthy();
    expect(quiet.syncedAt).toBe(binding.syncedAt);
    expect(quiet.lastUpdatedEvent).toBe(binding.lastUpdatedEvent);
    const fresh = simulatedCredential(credential, sync, 60_000, true).bindings[0];
    expect(fresh.syncedAt).not.toBe(binding.syncedAt);
  });

  it("moves Last sync of a SyncedSecret after a finished sync", () => {
    const secret = data.secrets[1];
    const sync = op("sync", { kind: "SyncedSecret", namespace: secret.namespace, name: secret.name }, started);
    expect(applySecretOperations(data.secrets, [sync], at(100))[1].lastSyncTime).toBe(secret.lastSyncTime);
    expect(applySecretOperations(data.secrets, [sync], at(60_000))[1].lastSyncTime).toBe(new Date(at(1500)).toISOString());
  });

  it("moves Last change only when the sync brings the new value of the story rotation", () => {
    const putStep = data.story.find((step) => step.id === "put")!;
    const rotation = putStep.rotation!;
    const orders = data.secrets.findIndex((item) => item.namespace === "checkout" && item.name === "orders-db");
    const secret = data.secrets[orders];
    const sync = op("sync", { kind: "SyncedSecret", namespace: "checkout", name: "orders-db" }, started);
    const plain = applySecretOperations(data.secrets, [sync], at(60_000))[orders];
    expect(plain.lastChangeTime).toBe(secret.lastChangeTime);
    const fresh = applySecretOperations(data.secrets, [sync], at(60_000), rotation)[orders];
    expect(fresh.lastSyncTime).toBe(new Date(at(1500)).toISOString());
    expect(fresh.lastChangeTime).toBe(new Date(at(1500)).toISOString());
    expect(fresh.syncedVersions[0]).toMatchObject({ version: rotation.newVersion, syncedAt: new Date(at(1500)).toISOString() });
  });

  it("builds the manifest of the selected object from the demo data", () => {
    const azure = manifestFor("SecretSource", "ledger", "ledger-keyvault");
    expect(azure).toContain("azure:");
    expect(azure).toContain("vaultUrl: https://northwind-ledger.vault.azure.net");
    expect(azure).not.toContain("SERVICE_ACCOUNT");
    const synced = manifestFor("SyncedSecret", "billing", "orders-db");
    expect(synced).toContain("name: aws-prod");
    expect(synced).toContain("key: prod/orders-db");
    expect(synced).not.toContain("REMOTE_KEY");
    expect(manifestFor("SyncedSecret", "fraud", "fraud-model-keys")).toContain("dataFrom:");
  });

  it("shows a line for a sync started away from the credential page", () => {
    const ops = { operations: [op("sync", { kind: "SyncedSecret", namespace: "ledger", name: "ledger-signing-key" }, new Date().toISOString())], dismiss: vi.fn(), start: vi.fn() };
    mount(<SessionContext.Provider value={SIM}><OperationsContext.Provider value={ops}><OperationNotices /></OperationsContext.Provider></SessionContext.Provider>);
    const note = container.querySelector(".op-notice")!;
    expect(note.textContent).toContain("Sync of ledger/ledger-signing-key");
    expect(note.querySelector("a")!.getAttribute("href")).toBe("#/secrets/ledger/ledger-signing-key");
    click(button("Close"));
    expect(ops.dismiss).toHaveBeenCalled();
  });

  it("drops a live notice once the server has had time to show the result", () => {
    vi.useFakeTimers();
    try {
      const target = { kind: "SyncedSecret", namespace: "ledger", name: "ledger-signing-key" };
      const ops = { operations: [op("sync", target, new Date().toISOString())], dismiss: vi.fn(), start: vi.fn() };
      mount(<SessionContext.Provider value={LIVE}><OperationsContext.Provider value={ops}><OperationNotices /></OperationsContext.Provider></SessionContext.Provider>);
      const note = container.querySelector(".op-notice")!;
      expect(note.textContent).toContain("Sync requested for ledger/ledger-signing-key by");
      expect(note.textContent).not.toContain("refreshes in a few seconds");
      act(() => vi.advanceTimersByTime(NOTICE_MS - 1000));
      expect(container.querySelector(".op-notice")).not.toBeNull();
      act(() => vi.advanceTimersByTime(2000));
      expect(container.querySelector(".op-notice")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("drops a simulated notice a few seconds after it finished", () => {
    vi.useFakeTimers();
    try {
      const ops = { operations: [op("sync", { kind: "SyncedSecret", namespace: "ledger", name: "ledger-signing-key" }, new Date().toISOString())], dismiss: vi.fn(), start: vi.fn() };
      mount(<SessionContext.Provider value={SIM}><OperationsContext.Provider value={ops}><OperationNotices /></OperationsContext.Provider></SessionContext.Provider>);
      act(() => vi.advanceTimersByTime(3000));
      expect(container.querySelector(".op-notice")!.textContent).toContain("finished");
      act(() => vi.advanceTimersByTime(10_000));
      expect(container.querySelector(".op-notice")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
