// Builders for the terminal equivalent of every dashboard action. The strings
// hold names and placeholders only, never a value. The output line is a made
// up example of what the command prints.

export interface CliCommand {
  command: string;
  output: string;
}

const RESOURCE: Record<string, { type: string; group: string }> = {
  SyncedSecret: { type: "syncedsecret", group: "syncedsecret.rotaseer.io" },
  SecretSource: { type: "secretsource", group: "secretsource.rotaseer.io" },
  ClusterSecretSource: { type: "clustersecretsource", group: "clustersecretsource.rotaseer.io" },
  ExternalSecret: { type: "externalsecret", group: "externalsecret.external-secrets.io" },
  Deployment: { type: "deployment", group: "deployment.apps" },
  StatefulSet: { type: "statefulset", group: "statefulset.apps" },
  DaemonSet: { type: "daemonset", group: "daemonset.apps" },
  Secret: { type: "secret", group: "secret" },
  Pod: { type: "pod", group: "pod" },
};

function resource(kind: string) {
  return RESOURCE[kind] ?? { type: kind.toLowerCase(), group: kind.toLowerCase() };
}

function scope(namespace: string): string {
  return namespace ? ` -n ${namespace}` : "";
}

/** There is no `rotaseer sync`. The controller syncs when this annotation changes. */
export function syncCommand(kind: string, namespace: string, name: string): CliCommand {
  const target = resource(kind);
  const annotation = kind === "ExternalSecret" ? "force-sync" : "rotaseer.io/force-sync";
  return {
    command: `kubectl annotate ${target.type} ${name}${scope(namespace)} ${annotation}=$(date +%s) --overwrite`,
    output: `${target.group}/${name} annotated`,
  };
}

export function restartCommand(kind: string, namespace: string, name: string): CliCommand {
  const target = resource(kind);
  return {
    command: `kubectl rollout restart ${target.type}/${name}${scope(namespace)}`,
    output: `${target.group}/${name} restarted`,
  };
}

/** `takeOver` adds `--force-conflicts`, the flag that takes fields from another field manager. */
export function applyCommand(kind: string, namespace: string, name: string, { takeOver = false } = {}): CliCommand {
  const target = resource(kind);
  return {
    command: `kubectl apply --server-side${takeOver ? " --force-conflicts" : ""} -f ${name}.yaml${scope(namespace)}`,
    output: `${target.group}/${name} serverside-applied`,
  };
}

const REFUSED: Record<string, string> = {
  conflict: "error: Apply failed with conflicts. Rerun with --force-conflicts to take over the fields.",
  forbidden: "Error from server (Forbidden)",
  not_found: "Error from server (NotFound)",
  invalid: "Error from server (Invalid)",
  failed: "Unable to connect to the server",
  unauthenticated: "error: You must be logged in to the server (Unauthorized)",
};

/** The same command with the output kubectl prints when the dry run did not allow it. */
export function asOutcome(cli: CliCommand, outcome: string): CliCommand {
  return outcome in REFUSED ? { ...cli, output: REFUSED[outcome] } : cli;
}

export function describeCommand(kind: string, namespace: string, name: string): CliCommand {
  const target = resource(kind);
  return {
    command: `kubectl describe ${target.type} ${name}${scope(namespace)}`,
    output: `Name:         ${name}`,
  };
}

/** The CLI flags for a store reference. `SecretSource/billing/vault` is `--source SecretSource/vault --namespace billing`. */
export function sourceFlags(storeRef: string): string {
  const [kind, ...rest] = storeRef.split("/");
  if (rest.length === 2) return `--source ${kind}/${rest[1]} --namespace ${rest[0]}`;
  return `--source ${storeRef}`;
}

/** `source` is the store reference, for example ClusterSecretSource/aws-prod. The value goes in a local file. */
export function putCommand({ source, key }: { source: string; key: string }): CliCommand {
  return {
    command: `rotaseer put ${sourceFlags(source)} -f new-value.json ${key}`,
    output: `Wrote a new version of ${key}`,
  };
}

export function getVersionsCommand({ source, key }: { source: string; key: string }): CliCommand {
  return {
    command: `rotaseer get-versions ${sourceFlags(source)} ${key}`,
    output: `${key}: 2 versions, newest first`,
  };
}

export function convertEsoCommand(namespace: string, name: string): CliCommand {
  return {
    command: `kubectl get externalsecret ${name}${scope(namespace)} -o yaml | rotaseer convert eso -`,
    output: `SyncedSecret ${name} written to standard output`,
  };
}

export const OLD_VERSION_PLACEHOLDER = "<old-version-id>";

/** The provider command that can be undone. A version is never deleted for good. */
export function retireCommand(provider: string, oldVersion: string, key: string): CliCommand {
  const version = oldVersion || OLD_VERSION_PLACEHOLDER;
  switch (provider) {
    case "aws":
      return {
        command: `aws secretsmanager update-secret-version-stage --secret-id ${key} --version-stage AWSPREVIOUS --remove-from-version-id ${version}`,
        output: `Removed the AWSPREVIOUS stage from version ${version}`,
      };
    case "azure":
      return {
        command: `az keyvault secret set-attributes --vault-name <vault-name> --name ${key} --version ${version} --enabled false`,
        output: `Version ${version} is disabled`,
      };
    case "gcp":
      return {
        command: `gcloud secrets versions disable ${version} --secret=${key}`,
        output: `Disabled version [${version}] of secret [${key}]`,
      };
    case "vault":
      return {
        command: `vault kv delete -versions=${version} ${key}`,
        output: `Version ${version} is soft deleted and can be undeleted`,
      };
    default:
      return {
        command: `# Disable version ${version} of ${key} with your provider tool. Do not delete it.`,
        output: "",
      };
  }
}
