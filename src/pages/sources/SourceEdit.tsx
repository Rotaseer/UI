import { EditButton } from "../../actions";
import { applyCommand } from "../../actions/commands";
import { GuideButton } from "../credentials/GuideButton";
import type { SourceSummary } from "../../types";

// A SecretSource opens the edit drawer. A ClusterSecretSource is cluster wide, so it shows the kubectl way.
export function SourceEdit({ source, variant = "quiet" }: { source: SourceSummary; variant?: "primary" | "quiet" }) {
  if (source.kind === "SecretSource" && source.namespace) return <EditButton kind="SecretSource" namespace={source.namespace} name={source.name} variant={variant} />;
  return (
    <GuideButton
      label="Edit ClusterSecretSource"
      icon="edit"
      command={applyCommand(source.kind, source.namespace ?? "", source.name).command}
      reason="A ClusterSecretSource is edited with kubectl."
      why="Cluster wide sources are changed in the terminal, so the change goes through your own access."
    />
  );
}
