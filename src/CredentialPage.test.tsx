import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { CredentialPage, heldVersion, retireCommandFor } from "./CredentialPage";
import { rotationTone } from "./CredentialList";
import { SessionContext, type Me } from "./actions";
import { withStoryPods, withStoryState } from "./demo";
import rawFixture from "./demo/fixture.json";
import type { Credential, Fixture, Rotation } from "./types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const fixture = rawFixture as unknown as Fixture;
const STORY = "jywg7ybosv6rcfhh";
const ESO = "o2kjqtlz7cfgpnf4";
const credential = fixture.details[STORY];
const now = new Date("2026-11-02T10:05:00Z");

describe("credential page", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  function render(rotation: Rotation | null, demo = true, item: Credential = credential) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<CredentialPage credential={item} rotation={rotation} settings={fixture.settings} demo={demo} now={now} />));
  }

  function renderAs(me: Me, demo = false) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<SessionContext.Provider value={me}><CredentialPage credential={credential} rotation={null} settings={fixture.settings} demo={demo} now={now} /></SessionContext.Provider>));
  }

  it("shows every toolbar slot when actions are on", () => {
    renderAs({ actions: true, signedIn: true, user: "ana@example.com", csrf: "t" });
    const labels = [...container.querySelectorAll(".cred-toolbar > button, .cred-toolbar > .guided > button, .cred-toolbar > .tool-pair > .guided > button")].map((node) => node.textContent);
    expect(labels).toEqual(["Write new version", "Sync", "Restart consumers", "Edit", "Rotate", "Refresh", "Verification", "Retire"]);
    expect(container.querySelector("h1")?.textContent).toBe(credential.displayName);
    expect(container.querySelector(".head-verdict")?.textContent).toContain("Can I rotate this now?");
  });

  it("shows the rotation state in the header once a rotation runs", () => {
    render(fixture.story[2].rotation);
    const line = container.querySelector(".verdict-line")?.textContent ?? "";
    expect(line).not.toContain("Ready to rotate");
    expect(line).toMatch(/of \d+ consumers? runs?/);
  });

  it("keeps the toolbar when actions are off or signed out, with the reason", () => {
    renderAs({ actions: false, signedIn: false });
    expect(container.querySelector(".cred-toolbar")).not.toBeNull();
    expect(container.querySelector(".mode-caption")?.textContent).toContain("Actions are off on this server");
    expect([...container.querySelectorAll("button")].find((node) => node.textContent === "Sync")?.getAttribute("aria-disabled")).toBe("true");
    act(() => root.unmount());
    container.remove();
    renderAs({ actions: true, signedIn: false }, true);
    expect(container.querySelector(".mode-caption")?.textContent).toContain("Sign in to run this");
  });

  it("shows the toolbar in the simulated demo session", () => {
    renderAs({ actions: true, signedIn: true, user: "demo@rotaseer.example", csrf: "demo", simulated: true }, true);
    // The app bar and the caption say it, so the toolbar adds no second chip.
    expect(container.querySelector(".actions-chip")).toBeNull();
  });

  it("opens the guided steps from Rotate and follows the rotation", () => {
    render(null, false);
    expect(container.querySelector(".stepper")).toBeNull();
    act(() => [...container.querySelectorAll<HTMLButtonElement>(".cred-toolbar button")].find((node) => node.textContent === "Rotate")!.click());
    expect(container.querySelector(".stepper")).not.toBeNull();
    expect(container.querySelector(".stepper-step.status-current")?.textContent).toContain("rotaseer put");
  });

  it("opens the steps by itself while a rotation runs", () => {
    render(fixture.story[2].rotation);
    expect(container.querySelector(".stepper")).not.toBeNull();
  });

  it("shows the version strip and the history tab", () => {
    render(fixture.story[2].rotation);
    expect(container.querySelector(".version-strip")?.textContent).toContain("Current");
    expect(container.querySelector("#history .history-table")).not.toBeNull();
    expect(container.querySelector("#history")?.textContent).toContain("rotaseer put");
  });

  it("shows the GitOps banner when a bound object is managed", () => {
    const managed = { ...credential, bindings: credential.bindings.map((binding, index) => (index === 0 ? { ...binding, managedBy: "Argo CD" } : binding)) } as Credential;
    render(null, true, managed);
    expect(container.querySelector(".gitops-banner")?.textContent).toContain("Managed by Argo CD. Change it in Git.");
  });

  it("opens on the pods tab and keeps the other views in hidden panels", () => {
    render(fixture.story[2].rotation);
    const tabs = [...container.querySelectorAll<HTMLButtonElement>("[role=tab]")];
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Pods5", "Tree", "Consumers2", "Plan7", "Verification", "History"]);
    expect(container.querySelector<HTMLElement>("#tab-pods")!.hidden).toBe(false);
    expect(container.querySelector<HTMLElement>("#tab-map")!.hidden).toBe(true);
    act(() => tabs[1].click());
    expect(container.querySelector<HTMLElement>("#tab-map")!.hidden).toBe(false);
    expect(tabs[1].getAttribute("aria-selected")).toBe("true");
    expect(container.querySelectorAll(".pods-table tbody tr")).toHaveLength(5);
  });

  it("shows health, sync and pods in the status strip", () => {
    render(fixture.story[2].rotation, true, withStoryPods(credential, fixture.story[2].rotation));
    const cards = [...container.querySelectorAll(".status-card")].map((card) => card.textContent);
    expect(cards[0]).toContain("Healthy");
    expect(cards[1]).toContain("Version 7f3c9a2e");
    expect(cards[2]).toContain("2 have an older value");
  });

  it("opens a detail drawer from a tree node and closes it again", () => {
    render(fixture.story[2].rotation);
    const workload = [...container.querySelectorAll<HTMLButtonElement>(".map-graph button.node-workload")];
    expect(workload).toHaveLength(2);
    expect(workload[0].getAttribute("aria-label")).toBe("Deployment billing/invoice-worker. Grade D. Waiting for restart. State: Waiting. Show details.");
    act(() => workload[0].click());
    const drawer = container.querySelector(".drawer")!;
    expect(drawer.querySelector("h2")!.textContent).toBe("invoice-worker");
    expect(drawer.textContent).toContain("kubectl rollout restart deployment/invoice-worker -n billing");
    expect(workload[0].getAttribute("aria-pressed")).toBe("true");
    act(() => drawer.querySelector<HTMLButtonElement>(".drawer-close")!.click());
    expect(container.querySelector(".drawer")).toBeNull();
    expect(container.querySelectorAll("#map .sr-only li").length).toBeGreaterThan(6);
    expect(container.querySelectorAll(".map-tree button.node-workload")).toHaveLength(2);
  });

  it("says a pod that started before the update still holds an older value", () => {
    render(fixture.story[2].rotation);
    const pod = [...container.querySelectorAll<HTMLButtonElement>(".map-graph button.node-pod")].find((node) => node.getAttribute("aria-label")!.includes("invoice-worker"))!;
    act(() => pod.click());
    const drawer = container.querySelector(".drawer")!;
    expect(drawer.querySelector(".age-tag")!.textContent).toMatch(/^Older/);
    expect(drawer.textContent).not.toContain("kubectl logs");
    act(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
  });

  it("puts sync, edit and restart in the drawer when actions are on", () => {
    renderAs({ actions: true, signedIn: true, user: "ana@example.com", csrf: "t" });
    const synced = container.querySelector<HTMLButtonElement>(".map-graph button.node-external")!;
    act(() => synced.click());
    const labels = [...container.querySelectorAll(".drawer-actions button")].map((node) => node.textContent);
    expect(labels).toContain("Sync now");
    const pod = container.querySelector<HTMLButtonElement>(".map-graph button.node-pod")!;
    act(() => pod.click());
    expect([...container.querySelectorAll(".drawer-actions button")].map((node) => node.textContent)[0]).toMatch(/^Restart /);
  });

  it("opens a pod from the Pods table", () => {
    render(null);
    act(() => container.querySelector<HTMLButtonElement>(".pods-table .row-link")!.click());
    expect(container.querySelector(".drawer-kind")!.textContent).toMatch(/^Pod in /);
    expect(container.querySelector(".pods-table tr.selected")).not.toBeNull();
  });

  it("names the source, the SyncedSecrets and the version each one holds", () => {
    render(fixture.story[2].rotation);
    const facts = container.querySelector(".facts")!.textContent!;
    expect(facts).toContain("ClusterSecretSource/aws-prod");
    expect(facts).toContain("2 SyncedSecrets");
    expect(container.querySelector<HTMLAnchorElement>(".facts a")!.getAttribute("href")).toBe("#/sources/ClusterSecretSource/aws-prod");
    const consumers = container.querySelector("#consumers")!.textContent!;
    expect(consumers).toContain("Holds version 7f3c9a2e");
    expect(consumers).toContain("Rotaseer restarts it after the sync, because rollout is Auto.");
    expect(container.querySelector("#verification")!.textContent).toContain("replacing 2c81e5f0");
    expect(container.querySelector(".callout-migrate")).toBeNull();
  });

  it("handles a live rotation without provider versions", () => {
    const rotation = { ...fixture.story[4].rotation!, newVersion: "", oldVersion: "" };
    render(rotation, false);
    expect(container.textContent).toContain("The provider version is unknown without AWS metadata.");
    expect(container.textContent).not.toContain("Version  became");
    const command = container.querySelector("#retire pre")!.textContent!;
    expect(command).toContain("<old-version-id>");
    expect(container.textContent).toContain("Replace <old-version-id> with the previous version id");
  });

  it("fills the retire command with the exact old version", () => {
    render(fixture.story[4].rotation, true);
    expect(container.querySelector("#retire pre")!.textContent).toContain("--remove-from-version-id 2c81e5f0-9a3b-4d27-8c64-1e0f7b9d2a55");
    expect(container.querySelector(".retire-yes")!.textContent).toContain("Version 2c81e5f0 can go.");
  });

  it("explains a live page with no rotation seen yet", () => {
    render(null, false);
    expect(container.querySelector("#verification")!.textContent).toContain("Tracking starts when a SyncedSecret syncs a new provider version.");
    expect(container.querySelector("#retire")).toBeNull();
  });

  it("offers rotaseer convert for a credential imported from ESO", () => {
    render(null, false, fixture.details[ESO]);
    expect(container.querySelector(".origin-tag")!.textContent).toContain("Imported from ESO");
    const panel = container.querySelector(".callout-migrate")!;
    expect(panel.querySelector("h2")!.textContent).toBe("Migrate with rotaseer convert");
    expect(panel.textContent).toContain("kubectl get externalsecret partner-webhook -n legacy -o yaml | rotaseer convert eso -");
    expect(container.querySelector("#plan")!.textContent).not.toContain("Imported from External Secrets Operator");
    expect(container.querySelector("#verification")!.textContent).toContain("ESO reports an Updated event");
  });
});

describe("rotation helpers", () => {
  it("fills the old version only when it is known", () => {
    expect(retireCommandFor("x --remove-from-version-id <old-version-id>", "abc")).toBe("x --remove-from-version-id abc");
    expect(retireCommandFor("x --remove-from-version-id <old-version-id>", "")).toBe("x --remove-from-version-id <old-version-id>");
  });

  it("takes the held version from the rotation when there is one", () => {
    const [billing] = credential.bindings;
    expect(heldVersion(billing, null).version).toBe(billing.syncedVersion);
    expect(heldVersion(billing, fixture.story[1].rotation)).toEqual({ version: billing.syncedVersion, at: billing.syncedAt });
    expect(heldVersion(billing, fixture.story[2].rotation)).toEqual({ version: "7f3c9a2e-1b4d-4c8a-9e21-5d6f0a8b3c71", at: "2026-11-02T10:01:10Z" });
  });

  it("shows the story rotation state in the demo list", () => {
    const items = withStoryState(fixture.credentials, STORY, "CONSUMERS_PENDING");
    expect(items.find((item) => item.id === STORY)?.rotationState).toBe("CONSUMERS_PENDING");
    expect(items.filter((item) => item.rotationState).length).toBe(1);
    expect(withStoryState(fixture.credentials, STORY, undefined).every((item) => !item.rotationState)).toBe(true);
  });

  it("colors rotation states", () => {
    expect(rotationTone("RETIRE_READY")).toBe("ok");
    expect(rotationTone("CONSUMERS_PENDING")).toBe("pending");
    expect(rotationTone("STALLED")).toBe("failed");
  });
});

describe("credential page keyboard and ESO wording", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });
  function render(item: Credential, rotation: Rotation | null = null) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<CredentialPage credential={item} rotation={rotation} settings={fixture.settings} demo now={now} />));
  }

  it("moves between the tabs with the arrow keys", () => {
    render(credential, fixture.story[2].rotation);
    const tabs = () => [...container.querySelectorAll<HTMLButtonElement>("[role=tab]")];
    expect(tabs().map((tab) => tab.tabIndex)).toEqual([0, -1, -1, -1, -1, -1]);
    act(() => { tabs()[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true })); });
    expect(tabs()[1].getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(tabs()[1]);
    expect(container.querySelector<HTMLElement>("#tab-map")!.hidden).toBe(false);
    act(() => { tabs()[1].dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true, cancelable: true })); });
    expect(tabs()[5].getAttribute("aria-selected")).toBe("true");
    act(() => { tabs()[5].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true })); });
    expect(tabs()[0].getAttribute("aria-selected")).toBe("true");
  });

  it("puts the full text in a title on each status detail", () => {
    render(credential);
    const details = [...container.querySelectorAll(".status-detail")];
    expect(details.length).toBe(3);
    for (const detail of details) expect(detail.getAttribute("title")).toBe(detail.textContent);
  });

  it("does not read 0 of 1 synced for an ESO import that ESO has not reported", () => {
    const item = fixture.details[ESO];
    render({ ...item, bindings: item.bindings.map((binding) => ({ ...binding, syncState: "unknown", syncedVersion: undefined, previousVersion: undefined })) });
    const strip = container.querySelector(".status-strip")!.textContent!;
    expect(strip).toContain("Not reported by ESO");
    expect(strip).toContain("Version not tracked for ESO imports");
    expect(strip).not.toMatch(/0 of 1 synced/);
    expect(strip).not.toContain("No SyncedSecret");
    expect(container.querySelectorAll(".status-card")[1].querySelector(".status-value")!.textContent).toBe("Not reported by ESO");
  });

  it("names the target Secret and namespace in the empty consumers and pods text", () => {
    const item = fixture.details[ESO];
    const bare: Credential = { ...item, bindings: item.bindings.map((binding) => ({ ...binding, consumers: [] })) };
    render(bare);
    const target = bare.bindings[0];
    expect(container.querySelector("#consumers .empty")!.textContent).toContain(`${target.targetSecret} in ${target.externalSecret.namespace}`);
    expect(container.querySelector("#pods .pods-empty")!.textContent).toContain(`${target.targetSecret} in ${target.externalSecret.namespace}`);
  });
});

