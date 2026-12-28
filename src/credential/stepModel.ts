import { refName } from "../format";
import type { Binding, Credential, ObjectRef, PlanStep, Rotation } from "../types";

// The state of one rotation step, worked out only from the credential and the rotation.
export type StepStatus = "done" | "current" | "waiting" | "locked" | "automatic";

// What the person does in this step. "edit" and "sync" and "restart" are buttons, the rest are CLI or checks.
export type StepTier = "edit" | "cli-write" | "sync" | "restart" | "timer" | "verify" | "retire" | "other";

export interface StepView {
  step: PlanStep;
  status: StepStatus;
  tier: StepTier;
  // Why the step has this status, one short sentence.
  note: string;
  // Only for a locked retire step.
  blockers: string[];
}

export function tierFor(kind: string): StepTier {
  switch (kind) {
    case "fix": return "edit";
    case "rotate_remote": return "cli-write";
    case "force_sync": return "sync";
    case "restart": return "restart";
    case "wait_propagation": return "timer";
    case "verify": return "verify";
    case "retire": return "retire";
    default: return "other";
  }
}

const same = (a: ObjectRef, b: ObjectRef) => refName(a) === refName(b);

function bindingUpdated(rotation: Rotation | null, target: ObjectRef): boolean {
  return !!rotation?.bindings.some((item) => same(item.externalSecret, target) && item.status === "updated");
}

function proofFor(rotation: Rotation | null, target: ObjectRef) {
  return rotation?.consumers.find((proof) => same(proof.workload, target));
}

function adopted(rotation: Rotation | null, target: ObjectRef): boolean {
  if (target.kind === "Credential") return !!rotation && rotation.consumers.length > 0 && rotation.consumers.every((proof) => proof.status === "adopted");
  return proofFor(rotation, target)?.status === "adopted";
}

const FINISHED = ["VERIFIED", "RETIRE_READY"];

function isDone(step: PlanStep, rotation: Rotation | null): boolean {
  if (!rotation) return false;
  switch (step.kind) {
    // The plan only lists a fix step while the problem is still there.
    case "fix":
      return false;
    case "rotate_remote":
      return true;
    case "force_sync":
      return bindingUpdated(rotation, step.target);
    case "restart":
    case "wait_propagation":
      return adopted(rotation, step.target) || FINISHED.includes(rotation.state);
    case "verify": {
      const proof = proofFor(rotation, step.target);
      if (proof) return proof.status === "adopted" && (proof.grade === "A" || proof.grade === "B");
      return FINISHED.includes(rotation.state);
    }
    default:
      return false;
  }
}

/**
 * Orders the plan into stepper rows. The first step that is not done is the
 * current one, and so are the steps of the same kind right behind it (two
 * SyncedSecrets can sync together). Retire stays locked until the proof
 * recommends it. Automatic steps are shown but never block the next one.
 */
export function buildStepViews(credential: Credential, rotation: Rotation | null): StepView[] {
  const steps = [...credential.plan.steps].sort((a, b) => a.order - b.order);
  const done = steps.map((step) => isDone(step, rotation));
  const firstOpen = steps.findIndex((step, index) => !done[index] && !step.automatic && step.kind !== "retire");
  const currentKind = firstOpen >= 0 ? steps[firstOpen].kind : "";
  return steps.map((step, index): StepView => {
    const tier = tierFor(step.kind);
    const base = { step, tier, blockers: [] as string[] };
    if (done[index]) return { ...base, status: "done", note: doneNote(step) };
    if (step.kind === "retire") {
      if (rotation?.retire.recommended) return { ...base, status: "current", note: "Every consumer runs the new value and the soak time passed. You can retire the old version." };
      const blockers = rotation ? rotation.retire.blockers : ["No rotation seen yet."];
      return { ...base, status: "locked", note: "Locked until the proof allows it.", blockers };
    }
    if (step.automatic) return { ...base, status: "automatic", note: "Rotaseer or Reloader does this. Run the command only if verification shows it did not happen." };
    if (firstOpen >= 0 && step.kind === currentKind && index >= firstOpen && contiguous(steps, done, firstOpen, index)) {
      return { ...base, status: "current", note: currentNote(step) };
    }
    return { ...base, status: "waiting", note: "Waits for the steps before it." };
  });
}

// True when every step between the first open one and this one has the same kind or is done.
function contiguous(steps: PlanStep[], done: boolean[], from: number, to: number): boolean {
  for (let i = from; i <= to; i++) if (!done[i] && steps[i].kind !== steps[from].kind) return false;
  return true;
}

function doneNote(step: PlanStep): string {
  switch (step.kind) {
    case "fix": return "Nothing left to fix.";
    case "rotate_remote": return "A new version is current.";
    case "force_sync": return "This SyncedSecret holds the new version.";
    case "restart": return "The pods run the new value.";
    case "wait_propagation": return "The file updated in the pods.";
    default: return "Checked.";
  }
}

function currentNote(step: PlanStep): string {
  switch (step.kind) {
    case "rotate_remote": return "Write the new value from your terminal. The dashboard never takes a value.";
    case "force_sync": return "Pull the new version into the Secret now.";
    case "restart": return "Restart the workload so its pods read the new value.";
    case "wait_propagation": return "Wait for the file to update inside the pods.";
    case "verify": return "Check that the app works with the new value.";
    default: return step.reason;
  }
}

/** Index of the first step that needs a person, or -1 when nothing is left. */
export function currentIndex(views: StepView[]): number {
  return views.findIndex((view) => view.status === "current");
}

/** Counts for the stepper header. */
export function progress(views: StepView[]): { done: number; total: number } {
  return { done: views.filter((view) => view.status === "done").length, total: views.length };
}

/** Parses 30s, 5m, 1h30m, 2d. Returns 0 when it cannot read the text. */
export function parseWindow(text: string): number {
  const units: Record<string, number> = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
  let total = 0;
  for (const match of text.matchAll(/(\d+)\s*([smhd])/g)) total += Number(match[1]) * units[match[2]];
  return total;
}

/** Milliseconds left of the stale window, counted from the latest update. Never below 0. */
export function windowLeft(credential: Credential, rotation: Rotation | null, now: Date): number | null {
  const window = parseWindow(credential.plan.maxStaleWindow);
  const updates = rotation?.bindings.flatMap((item) => (item.updatedAt ? [Date.parse(item.updatedAt)] : [])) ?? [];
  if (!window || updates.length === 0) return null;
  return Math.max(0, Math.max(...updates) + window - now.getTime());
}

// The version a binding holds, taken from the rotation when one is in progress.
export function heldVersion(binding: Binding, rotation: Rotation | null): { version?: string; at?: string } {
  const proof = rotation?.bindings.find((item) => refName(item.externalSecret) === refName(binding.externalSecret));
  if (proof?.version) return { version: proof.version, at: proof.status === "updated" ? proof.updatedAt : binding.syncedAt };
  return { version: binding.syncedVersion, at: binding.syncedAt };
}
