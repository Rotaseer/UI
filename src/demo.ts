import type { Credential, CredentialSummary, Fixture, Rotation, SecretSummary, StoryStep } from "./types";
import rawFixture from "./demo/fixture.json";
import { freshPodName } from "./demo/simulate";

const ISO = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

function shiftOne(iso: string, offset: number): string {
  const time = Date.parse(iso);
  // Midnight values have day resolution, so move them by whole days, rounded down.
  const step = iso.endsWith("T00:00:00Z") ? Math.floor(offset / DAY) * DAY : offset;
  return new Date(time + step).toISOString().replace(".000Z", "Z");
}

// Moves every timestamp in the value, including ones inside sentences.
export function shiftTimestamps<T>(value: T, offset: number): T {
  if (typeof value === "string") return value.replace(ISO, (match) => shiftOne(match, offset)) as T;
  if (Array.isArray(value)) return value.map((item) => shiftTimestamps(item, offset)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, shiftTimestamps(item, offset)])) as T;
  }
  return value;
}

// The offset that makes the last story step happen now, in whole minutes.
export function storyOffset(fixture: Fixture, now = Date.now()): number {
  const last = fixture.story[fixture.story.length - 1];
  return Math.floor((now - Date.parse(last.at)) / MINUTE) * MINUTE;
}

export function loadFixture(now = Date.now()): Fixture {
  const fixture = rawFixture as unknown as Fixture;
  return shiftTimestamps(fixture, storyOffset(fixture, now));
}

export function clampStep(index: number, count: number): number {
  return Math.min(Math.max(index, 0), count - 1);
}

// In the demo the list shows the state of the story rotation.
export function withStoryState(items: CredentialSummary[], credentialId: string | undefined, state: string | undefined): CredentialSummary[] {
  if (!credentialId) return items;
  return items.map((item) => (item.id === credentialId ? { ...item, rotationState: state ?? "" } : item));
}

// In the demo the story step carries the rows of the SyncedSecrets it changes.
export function withStorySecrets(items: SecretSummary[], stepSecrets: SecretSummary[] | undefined): SecretSummary[] {
  if (!stepSecrets?.length) return items;
  const byName = new Map(stepSecrets.map((item) => [`${item.namespace}/${item.name}`, item]));
  return items.map((item) => byName.get(`${item.namespace}/${item.name}`) ?? item);
}

// The demo pods are a fixed snapshot. After a consumer adopts the new value in the story,
// its pods are replaced by new ones that started at the adoption time, as a rollout would.
export function withStoryPods(credential: Credential, rotation: Rotation | null): Credential {
  if (!rotation) return credential;
  const adopted = new Map(rotation.consumers
    .filter((proof) => proof.status === "adopted" && proof.adoptedAt)
    .map((proof) => [`${proof.workload.kind}/${proof.workload.namespace ?? ""}/${proof.workload.name}`, proof.adoptedAt!]));
  if (adopted.size === 0) return credential;
  return {
    ...credential,
    bindings: credential.bindings.map((binding) => ({
      ...binding,
      consumers: binding.consumers.map((consumer) => {
        const at = adopted.get(`${consumer.workload.kind}/${consumer.workload.namespace ?? ""}/${consumer.workload.name}`);
        if (!at || !consumer.pods) return consumer;
        return {
          ...consumer,
          pods: consumer.pods.map((pod) => ({ ...pod, name: freshPodName(pod.name, consumer.workload.name, at), startedAt: at, restarts: 0 })),
        };
      }),
    })),
  };
}

// The SyncedSecrets of a credential at a story step, with the versions the step's secrets report.
export function withStoryBindings(credential: Credential, stepSecrets: SecretSummary[] | undefined): Credential {
  if (!stepSecrets?.length) return credential;
  return {
    ...credential,
    bindings: credential.bindings.map((binding) => {
      const synced = stepSecrets.find((item) => item.namespace === binding.externalSecret.namespace && item.name === binding.externalSecret.name)?.syncedVersions[0];
      if (!synced || synced.version === binding.syncedVersion) return binding;
      return { ...binding, previousVersion: binding.syncedVersion, syncedVersion: synced.version, syncedAt: synced.syncedAt ?? binding.syncedAt };
    }),
  };
}

// One credential as it is at a story step. Every demo page reads it from here, so they agree.
export function storyCredential(credential: Credential, step: StoryStep | undefined): Credential {
  if (!step || step.credentialId !== credential.id) return credential;
  return withStoryBindings(withStoryPods(credential, step.rotation), step.secrets);
}
