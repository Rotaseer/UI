import { describe, expect, it } from "vitest";
import { applyCommand, asOutcome, convertEsoCommand, describeCommand, getVersionsCommand, putCommand, restartCommand, retireCommand, syncCommand } from "./commands";

describe("command builders", () => {
  it("syncs with the force-sync annotation and never with rotaseer sync", () => {
    const sync = syncCommand("SyncedSecret", "billing", "orders-db");
    expect(sync.command).toBe("kubectl annotate syncedsecret orders-db -n billing rotaseer.io/force-sync=$(date +%s) --overwrite");
    expect(sync.output).toBe("syncedsecret.rotaseer.io/orders-db annotated");
    expect(sync.command).not.toContain("rotaseer sync");
  });

  it("syncs an ExternalSecret with the ESO annotation", () => {
    expect(syncCommand("ExternalSecret", "legacy", "partner").command).toContain(" force-sync=$(date +%s)");
  });

  it("restarts, applies and describes", () => {
    expect(restartCommand("Deployment", "billing", "orders-api")).toEqual({ command: "kubectl rollout restart deployment/orders-api -n billing", output: "deployment.apps/orders-api restarted" });
    expect(restartCommand("StatefulSet", "b", "db").command).toContain("statefulset/db");
    expect(applyCommand("SecretSource", "billing", "aws").command).toBe("kubectl apply --server-side -f aws.yaml -n billing");
    expect(applyCommand("SecretSource", "billing", "aws", { takeOver: true }).command).toBe("kubectl apply --server-side --force-conflicts -f aws.yaml -n billing");
    const apply = applyCommand("SecretSource", "billing", "aws");
    expect(asOutcome(apply, "allowed")).toEqual(apply);
    expect(asOutcome(apply, "conflict").output).toContain("--force-conflicts");
    expect(asOutcome(restartCommand("Deployment", "b", "x"), "forbidden").output).toBe("Error from server (Forbidden)");
    expect(describeCommand("Pod", "billing", "orders-api-1").command).toBe("kubectl describe pod orders-api-1 -n billing");
    expect(describeCommand("ClusterSecretSource", "", "aws").command).toBe("kubectl describe clustersecretsource aws");
  });

  it("puts and lists versions from a local file, with no value in the string", () => {
    const put = putCommand({ source: "ClusterSecretSource/aws-prod", key: "prod/orders-db" });
    expect(put.command).toBe("rotaseer put --source ClusterSecretSource/aws-prod -f new-value.json prod/orders-db");
    expect(getVersionsCommand({ source: "SecretSource/aws", key: "k" }).command).toBe("rotaseer get-versions --source SecretSource/aws k");
  });

  it("converts ESO manifests", () => {
    expect(convertEsoCommand("legacy", "partner-webhook").command).toBe("kubectl get externalsecret partner-webhook -n legacy -o yaml | rotaseer convert eso -");
  });

  it("retires with the command that can be undone", () => {
    expect(retireCommand("aws", "v1", "prod/db").command).toContain("--remove-from-version-id v1");
    expect(retireCommand("azure", "v1", "db").command).toContain("--enabled false");
    expect(retireCommand("gcp", "3", "db").command).toBe("gcloud secrets versions disable 3 --secret=db");
    expect(retireCommand("vault", "2", "kv/db").command).toBe("vault kv delete -versions=2 kv/db");
    expect(retireCommand("aws", "", "db").command).toContain("<old-version-id>");
    expect(retireCommand("fake", "1", "db").command.startsWith("#")).toBe(true);
  });
});
