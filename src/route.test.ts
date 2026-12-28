import { describe, expect, it } from "vitest";
import { NO_FILTERS, credentialHref, credentialsHref, parseRoute, routeKey, secretHref, secretsHref, section, sourceHref, sourceId } from "./route";

describe("routes", () => {
  it("parses every page", () => {
    expect(parseRoute("")).toEqual({ page: "overview" });
    expect(parseRoute("#/")).toEqual({ page: "overview" });
    expect(parseRoute("#/sources")).toEqual({ page: "sources" });
    expect(parseRoute("#/secrets")).toEqual({ page: "secrets", filters: NO_FILTERS });
    expect(parseRoute("#/credentials")).toEqual({ page: "credentials" });
    expect(parseRoute("#/credentials?verdict=BLOCKED")).toEqual({ page: "credentials", verdict: "BLOCKED" });
    expect(parseRoute("#/credentials?verdict=nope")).toEqual({ page: "credentials" });
    expect(credentialsHref("BLOCKED")).toBe("#/credentials?verdict=BLOCKED");
    expect(credentialsHref()).toBe("#/credentials");
    expect(parseRoute("#/credentials?state=inflight")).toEqual({ page: "credentials", state: "inflight" });
    expect(parseRoute("#/credentials?pods=old&state=retire")).toEqual({ page: "credentials", state: "retire", pods: "old" });
    expect(parseRoute("#/credentials?state=nope&pods=nope")).toEqual({ page: "credentials" });
    expect(credentialsHref({ state: "retire" })).toBe("#/credentials?state=retire");
    expect(credentialsHref({ verdict: "BLOCKED", pods: "old" })).toBe("#/credentials?verdict=BLOCKED&pods=old");
    expect(routeKey({ page: "credentials", state: "inflight" })).toBe("credentials:inflight");
    expect(routeKey({ page: "credentials", verdict: "BLOCKED" })).toBe("credentials:BLOCKED");
    expect(parseRoute("#/cli")).toEqual({ page: "cli" });
    expect(parseRoute("#/scope")).toEqual({ page: "scope" });
    expect(parseRoute("#/nowhere")).toEqual({ page: "notfound", hash: "#/nowhere" });
    expect(parseRoute("#")).toEqual({ page: "overview" });
  });

  it("parses detail pages and rejects bad ids", () => {
    expect(parseRoute("#/credentials/jywg7ybosv6rcfhh")).toEqual({ page: "credential", id: "jywg7ybosv6rcfhh" });
    expect(parseRoute("#/credentials/NOT-AN-ID")).toEqual({ page: "notfound", hash: "#/credentials/NOT-AN-ID" });
    expect(parseRoute("#/credentials/zzzz")).toMatchObject({ page: "notfound" });
    expect(parseRoute("#/secrets/billing")).toMatchObject({ page: "notfound" });
    expect(parseRoute("#/sources/ClusterSecretSource/aws-prod")).toEqual({ page: "source", kind: "ClusterSecretSource", name: "aws-prod" });
    expect(parseRoute("#/sources/SecretSource/ledger/ledger-keyvault")).toEqual({ page: "source", kind: "SecretSource", namespace: "ledger", name: "ledger-keyvault" });
    expect(parseRoute("#/sources/SecretSource/ledger-keyvault")).toMatchObject({ page: "notfound" });
    expect(parseRoute("#/sources/ClusterSecretSource/x/aws-prod")).toMatchObject({ page: "notfound" });
    expect(parseRoute("#/sources/Other/aws-prod")).toMatchObject({ page: "notfound" });
    expect(parseRoute("#/sources/Bogus/x")).toMatchObject({ page: "notfound" });
    expect(parseRoute("#/secrets/checkout/orders-db")).toEqual({ page: "secret", namespace: "checkout", name: "orders-db" });
  });

  it("round trips secret filters and drops unknown values", () => {
    const filters = { query: "orders db", source: "SecretSource/ledger/ledger-keyvault", namespace: "ledger", ready: "failing", rollout: "Auto" };
    expect(parseRoute(secretsHref(filters))).toEqual({ page: "secrets", filters });
    expect(secretsHref()).toBe("#/secrets");
    expect(secretsHref({ namespace: "billing" })).toBe("#/secrets?namespace=billing");
    expect(parseRoute("#/secrets?ready=maybe&rollout=Sometimes")).toEqual({ page: "secrets", filters: NO_FILTERS });
  });

  it("builds links and nav sections", () => {
    expect(credentialHref("jywg7ybosv6rcfhh")).toBe("#/credentials/jywg7ybosv6rcfhh");
    expect(sourceHref({ kind: "ClusterSecretSource", name: "aws-prod" })).toBe("#/sources/ClusterSecretSource/aws-prod");
    expect(sourceId({ kind: "SecretSource", namespace: "ledger", name: "kv" })).toBe("SecretSource/ledger/kv");
    expect(secretHref("checkout", "orders-db")).toBe("#/secrets/checkout/orders-db");
    expect(section("source")).toBe("sources");
    expect(section("secret")).toBe("secrets");
    expect(section("credential")).toBe("credentials");
    expect(section("cli")).toBe("cli");
  });

  it("keeps the same key while only the filters change", () => {
    expect(routeKey(parseRoute("#/secrets?q=a"))).toBe(routeKey(parseRoute("#/secrets?q=ab")));
    expect(routeKey(parseRoute("#/secrets/a/b"))).not.toBe(routeKey(parseRoute("#/secrets/a/c")));
    expect(routeKey(parseRoute("#/sources/ClusterSecretSource/a"))).toBe("source:ClusterSecretSource/a");
  });
});
