import { describe, expect, it } from "vitest";
import rawFixture from "./demo/fixture.json";
import { withStoryPods } from "./demo";
import { NO_FILTER, PODS_SHOWN, buildResourceMap, childrenOf, consumerAnchor, kindsIn, matchNodes } from "./mapData";
import type { Binding, Consumer, Credential, Fixture, Pod } from "./types";

const fixture = rawFixture as unknown as Fixture;
const STORY = "jywg7ybosv6rcfhh";
const story = fixture.details[STORY];
// The layout tests use the story credential without pods; the pod tests below add them back.
const bare: Credential = { ...story, bindings: story.bindings.map((item) => ({ ...item, consumers: item.consumers.map(({ pods: _pods, ...rest }) => rest) })) };
const step = (index: number) => fixture.story[index].rotation;
const OLD = "2c81e5f0-9a3b-4d27-8c64-1e0f7b9d2a55";

const consumer = (name: string, patch: Partial<Consumer> = {}): Consumer => ({
  workload: { kind: "Deployment", namespace: "team", name }, mode: "env", reloadHint: "none", rolloutComplete: true, ...patch,
});

const binding = (name: string, consumers: Consumer[], patch: Partial<Binding> = {}): Binding => ({
  externalSecret: { kind: "ExternalSecret", namespace: "team", name }, targetSecret: name, refreshPolicy: "Periodic",
  refreshInterval: "1h", syncState: "healthy", consumers, ...patch,
});

const credential = (bindings: Binding[]): Credential => ({ ...bare, bindings });

describe("resource map builder", () => {
  it("lays out the remote key, SyncedSecrets, Secrets and workloads, all idle before a rotation", () => {
    const map = buildResourceMap(bare, null);
    expect(map.columns).toBe(4);
    expect(map.rows).toBe(2);
    expect(map.nodes.map((node) => node.kind)).toEqual(["store", "external", "secret", "workload", "external", "secret", "workload"]);
    expect(map.edges).toHaveLength(6);
    expect(map.nodes.every((node) => node.tone === "idle")).toBe(true);
    expect(map.nodes[0]).toMatchObject({ label: "Remote key", name: "prod/orders-db", chip: "No rotation seen", span: 2 });
    expect(map.nodes.filter((node) => node.kind === "external").map((node) => [node.label, node.chip])).toEqual([
      ["SyncedSecret", "Synced, rollout Manual"], ["SyncedSecret", "Synced, rollout Auto"],
    ]);
    expect(map.nodes.filter((node) => node.kind === "secret").map((node) => node.chip)).toEqual(["Holds version 2c81e5f0", "Holds version 2c81e5f0"]);
    expect(map.nodes.filter((node) => node.kind === "workload").map((node) => node.chip)).toEqual(["subPath file", "Env variable"]);
    expect(map.edges.map((edge) => edge.label)).toContain("SyncedSecret billing/orders-db reads remote key prod/orders-db. Synced, rollout Manual.");
  });

  it("links each workload to its consumer row", () => {
    const map = buildResourceMap(bare, null);
    const worker = map.nodes.find((node) => node.name === "invoice-worker")!;
    expect(worker.anchor).toBe(consumerAnchor(story.bindings[0], story.bindings[0].consumers[0].workload));
    expect(map.nodes.filter((node) => node.anchor).map((node) => node.kind)).toEqual(["workload", "workload"]);
  });

  it("shows the new version while every Secret still holds the old one", () => {
    const map = buildResourceMap(bare, step(1));
    expect(map.nodes[0]).toMatchObject({ chip: "New version 7f3c9a2e", tone: "ok", at: step(1)!.t0 });
    expect(map.nodes.filter((node) => node.kind === "external").every((node) => node.tone === "pending")).toBe(true);
    expect(map.nodes.filter((node) => node.kind === "secret").map((node) => [node.chip, node.tone])).toEqual([
      ["Holds version 2c81e5f0", "pending"], ["Holds version 2c81e5f0", "pending"],
    ]);
    expect(map.edges.filter((edge) => edge.tone === "pending")).toHaveLength(6);
  });

  it("grades each workload during verification", () => {
    const map = buildResourceMap(bare, step(2));
    const node = (name: string) => map.nodes.find((item) => item.name === name)!;
    expect(node("checkout-api")).toMatchObject({ tone: "ok", grade: "A", chip: "Adopted" });
    expect(node("invoice-worker")).toMatchObject({ tone: "pending", grade: "D", chip: "Waiting for restart" });
    expect(map.nodes.find((item) => item.id === "es:billing/orders-db")).toMatchObject({ chip: "Updated", tone: "ok", at: "2026-11-02T10:01:10Z" });
    expect(map.nodes.find((item) => item.id === "secret:billing/orders-db")).toMatchObject({ chip: "Holds version 7f3c9a2e", tone: "ok" });
    const pending = map.edges.filter((edge) => edge.tone === "pending");
    expect(pending.map((edge) => edge.to)).toEqual([node("invoice-worker").id]);
    expect(pending[0].label).toBe("Deployment billing/invoice-worker reads Secret billing/orders-db as subpath file. Waiting for restart.");
  });

  it("marks every edge adopted and the key ready to retire at the end", () => {
    expect(buildResourceMap(bare, step(3)).edges.every((edge) => edge.tone === "ok")).toBe(true);
    expect(buildResourceMap(bare, step(4)).nodes[0]).toMatchObject({ chip: "Old version can retire", tone: "ok" });
  });

  it("shows a failing sync with its reason", () => {
    const map = buildResourceMap(fixture.details["zqlbcg3mi4l67nns"], null);
    expect(map.nodes.find((node) => node.kind === "external")).toMatchObject({ parent: "store", chip: "Sync failing, unauthorized", tone: "failed", column: 1 });
    expect(map.edges.filter((edge) => edge.tone === "failed").map((edge) => edge.id)).toEqual(["store>es:ledger/ledger-signing-key", "es:ledger/ledger-signing-key>secret:ledger/ledger-signing-key"]);
  });

  it("keeps the ESO kinds for an imported credential", () => {
    const map = buildResourceMap(fixture.details["o2kjqtlz7cfgpnf4"], null);
    expect(map.nodes.find((node) => node.kind === "external")).toMatchObject({ label: "ExternalSecret", chip: "Synced" });
    expect(map.nodes.find((node) => node.kind === "secret")).toMatchObject({ chip: "Value not shown" });
  });

  it("gives each of twelve workloads its own row", () => {
    const many = Array.from({ length: 12 }, (_, index) => consumer(`app-${index}`));
    const map = buildResourceMap(credential([binding("db", many)]), null);
    expect(map.rows).toBe(12);
    expect(map.nodes.filter((node) => node.kind === "workload").map((node) => node.row)).toEqual([...Array(12).keys()]);
    expect(map.nodes.find((node) => node.kind === "external")).toMatchObject({ row: 0, span: 12 });
    expect(map.nodes[0].span).toBe(12);
  });

  it("keeps a row for a Secret nobody reads and merges containers of one workload", () => {
    const map = buildResourceMap(credential([
      binding("unused", []),
      binding("db", [consumer("api", { container: "a" }), consumer("api", { container: "b", mode: "subPath" })]),
    ]), null);
    expect(map.rows).toBe(2);
    const workloads = map.nodes.filter((node) => node.kind === "workload");
    expect(workloads).toHaveLength(1);
    expect(workloads[0]).toMatchObject({ row: 1, chip: "Env variable, subPath file" });
    expect(childrenOf(map, "secret:team/unused")).toEqual([]);
  });

  it("adds a column for ClusterExternalSecret parents and mixes them with plain bindings", () => {
    const parent = { kind: "ClusterExternalSecret", name: "shared" };
    const map = buildResourceMap(credential([
      binding("a", [consumer("x")], { parent }),
      binding("b", [consumer("y")]),
      binding("c", [consumer("z")], { externalSecret: { kind: "ExternalSecret", namespace: "other", name: "c" }, parent }),
    ]), null);
    expect(map.columns).toBe(5);
    expect(childrenOf(map, "ces:shared").map((node) => node.id)).toEqual(["es:team/a", "es:other/c"]);
    expect(childrenOf(map, "store").map((node) => node.id)).toEqual(["ces:shared", "es:team/b"]);
    expect(map.nodes.find((node) => node.id === "ces:shared")).toMatchObject({ row: 0, span: 2, chip: "Owns 2" });
    expect(map.nodes.find((node) => node.id === "es:team/b")).toMatchObject({ row: 2, column: 2 });
  });

  it("shows workloads the verifier skips as idle, not pending", () => {
    const job = consumer("migrate", { workload: { kind: "Job", namespace: "team", name: "migrate" } });
    const puller = consumer("puller", { mode: "imagePull" });
    const api = consumer("api");
    const rotation = { ...step(4)!, consumers: [{ ...step(4)!.consumers[0], workload: api.workload }] };
    expect(rotation.state).toBe("RETIRE_READY");
    const map = buildResourceMap(credential([binding("db", [job, puller, api])]), rotation);
    const node = (name: string) => map.nodes.find((item) => item.name === name)!;
    expect(node("migrate")).toMatchObject({ chip: "Not running", tone: "idle" });
    expect(node("puller")).toMatchObject({ chip: "Image pull only", tone: "idle" });
    expect(node("api")).toMatchObject({ tone: "ok" });
    expect(map.edges.some((edge) => edge.tone === "pending")).toBe(false);
  });

  it("returns a lone key node when nothing syncs the value", () => {
    const map = buildResourceMap(credential([]), null);
    expect(map.nodes).toHaveLength(1);
    expect(map.edges).toEqual([]);
    expect(map.rows).toBe(1);
  });

  it("never puts a value in the map", () => {
    const text = JSON.stringify([0, 1, 2, 3, 4].map((index) => buildResourceMap(bare, step(index))));
    expect(text).not.toContain("demo-password");
    expect(text).toContain(OLD.slice(0, 8));
  });

  it("draws each pod after its workload, with health and whether it holds the current value", () => {
    const map = buildResourceMap(story, null);
    expect(map.columns).toBe(5);
    const pods = map.nodes.filter((node) => node.kind === "pod");
    expect(pods.length).toBeGreaterThan(0);
    expect(pods.every((node) => node.column === 4 && node.parent?.startsWith("wl:") && node.target?.pod)).toBe(true);
    const worker = map.nodes.find((node) => node.name === "invoice-worker")!;
    expect(worker.span).toBe(childrenOf(map, worker.id).length);
    expect(pods[0].chip).toBe("Running, current value");
  });

  it("marks pods that started before the update as holding an older value, until the story rolls them", () => {
    const sync = step(2);
    const before = buildResourceMap(story, sync).nodes.filter((node) => node.kind === "pod" && node.id.includes("invoice-worker"));
    expect(before.every((node) => node.tone === "pending" && node.chip === "Running, older value")).toBe(true);
    const after = buildResourceMap(withStoryPods(story, step(3)), step(3)).nodes.filter((node) => node.kind === "pod");
    expect(after.every((node) => node.tone === "ok")).toBe(true);
  });

  it("folds pods past the limit into one node", () => {
    const pods: Pod[] = Array.from({ length: 9 }, (_, i) => ({ name: `api-${i}`, phase: "Running", ready: true, restarts: 0 }));
    const map = buildResourceMap(credential([binding("db", [consumer("api", { pods })])]), null);
    const shown = map.nodes.filter((node) => node.kind === "pod");
    expect(shown).toHaveLength(PODS_SHOWN - 1);
    expect(map.nodes.find((node) => node.kind === "more")).toMatchObject({ name: "6 more" });
    expect(map.rows).toBe(PODS_SHOWN);
  });

  it("marks a crashing pod as failed", () => {
    const pods: Pod[] = [{ name: "api-0", phase: "Running", ready: false, reason: "CrashLoopBackOff", restarts: 7 }];
    const node = buildResourceMap(credential([binding("db", [consumer("api", { pods })])]), null).nodes.find((item) => item.kind === "pod")!;
    expect(node).toMatchObject({ tone: "failed", chip: "CrashLoopBackOff", meta: "7 restarts" });
  });
});

describe("node versions and filters", () => {
  const pods = (patch: Partial<Pod>): Pod => ({ name: "api-1", phase: "Running", ready: true, restarts: 0, startedAt: "2026-11-02T10:00:00Z", ...patch });
  const withPods = () => buildResourceMap(credential([
    binding("db", [consumer("api", { pods: [pods({}), pods({ name: "api-2", ready: false, reason: "CrashLoopBackOff", phase: "Running" })] })], { syncedVersion: "abcdef123456", syncedAt: "2026-11-02T09:00:00Z" }),
    binding("cache", [consumer("worker")]),
  ]), null);

  it("puts the held version and its time on the SyncedSecret and Secret nodes, and the start time on pods", () => {
    const map = withPods();
    expect(map.nodes.find((node) => node.id === "es:team/db")).toMatchObject({ version: "abcdef123456", since: "2026-11-02T09:00:00Z" });
    expect(map.nodes.find((node) => node.id === "secret:team/db")).toMatchObject({ version: "abcdef123456", since: "2026-11-02T09:00:00Z" });
    expect(map.nodes.filter((node) => node.kind === "pod").map((node) => node.since)).toEqual(["2026-11-02T10:00:00Z", "2026-11-02T10:00:00Z"]);
  });

  it("keeps every node when no filter is set", () => {
    const map = withPods();
    const match = matchNodes(map, NO_FILTER);
    expect(match.active).toBe(false);
    expect(match.matches.size).toBe(map.nodes.length);
  });

  it("matches by name and keeps the ancestors as the path", () => {
    const map = withPods();
    const match = matchNodes(map, { ...NO_FILTER, query: "worker" });
    expect(match.active).toBe(true);
    expect([...match.matches].every((id) => id.includes("worker"))).toBe(true);
    expect(match.path.has("store")).toBe(true);
    expect(match.path.has("es:team/cache")).toBe(true);
    expect(match.path.has("es:team/db")).toBe(false);
  });

  it("shows only failing nodes", () => {
    const map = withPods();
    const match = matchNodes(map, { ...NO_FILTER, onlyFailing: true });
    expect([...match.matches].map((id) => map.nodes.find((node) => node.id === id)!.name)).toEqual(["api-2"]);
    expect(match.path.has("wl:team/db:Deployment/team/api")).toBe(true);
  });

  it("filters by kind and lists the kinds that exist", () => {
    const map = withPods();
    expect([...matchNodes(map, { ...NO_FILTER, kind: "secret" }).matches]).toHaveLength(2);
    expect(kindsIn(map).map((item) => item.kind)).toEqual(["store", "external", "secret", "workload", "pod"]);
  });
});
