import { useContext, useMemo } from "react";
import {
  GRADES, formatDay, formatTime, onRotation, readableTimes, readsAs, refName, rotationLabel,
  statusLabel, stepLabel, verdictAnswer, verdictLabel, verdictTone,
} from "./format";
import { Id } from "./Id";
import { ResourceMap } from "./ResourceMap";
import { buildResourceMap, consumerAnchor } from "./mapData";
import { convertCommands, shortVersion } from "./inventory";
import { secretHref, sourceHref } from "./route";
import type { Binding, Credential, ObjectRef, Rotation, Settings } from "./types";
import { Command, CopyButton, ProviderBadge } from "./ui";
import { ActionButton, EditButton, RESTARTABLE, SessionContext, TrackContext } from "./actions";
import { OperationPanel, OperationsContext } from "./operation";

interface Props {
  credential: Credential;
  rotation: Rotation | null;
  settings?: Settings;
  demo: boolean;
  now: Date;
}

export function buildReceipt(credential: Credential, rotation: Rotation) {
  return {
    credential: { id: credential.id, displayName: credential.displayName, key: credential.key },
    rotation: { id: rotation.id, t0: rotation.t0, newVersion: rotation.newVersion, oldVersion: rotation.oldVersion, state: rotation.state },
    externalSecrets: rotation.bindings,
    consumers: rotation.consumers,
    retire: rotation.retire,
    summary: rotation.summary,
    evaluatedAt: rotation.evaluatedAt,
    signed: false,
  };
}

function download(name: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function scrollTo(id: string, focus = false) {
  const target = document.getElementById(id);
  if (!target) return;
  target.scrollIntoView?.({ block: "start" });
  if (focus) target.focus({ preventScroll: true });
}

export const OLD_VERSION_PLACEHOLDER = "<old-version-id>";

// Without AWS metadata the old version is unknown, so the placeholder stays for the human to fill in.
export function retireCommandFor(command: string, oldVersion: string): string {
  return oldVersion ? command.replace(OLD_VERSION_PLACEHOLDER, oldVersion) : command;
}

export function CredentialPage({ credential, rotation, settings, demo, now }: Props) {
  const { plan } = credential;
  const ops = useContext(OperationsContext);
  const tone = verdictTone(plan.verdict);
  const consumers = credential.bindings.flatMap((binding) => binding.consumers.map((consumer) => ({ consumer, binding })));
  const namespaces = new Set(credential.bindings.map((binding) => binding.externalSecret.namespace));
  const imported = credential.origin === "eso";
  const me = useContext(SessionContext);
  const kinds = [...new Set(credential.bindings.map((binding) => binding.externalSecret.kind || "ExternalSecret"))];
  const syncedBy = kinds.map((kind) => {
    const count = credential.bindings.filter((binding) => (binding.externalSecret.kind || "ExternalSecret") === kind).length;
    return `${count} ${kind}${count === 1 ? "" : "s"}`;
  }).join(" and ") || "Nothing";
  const migrate = imported ? convertCommands(credential) : [];
  const notes = (plan.notes ?? []).filter((note) => !(imported && note.startsWith("Imported from External Secrets Operator")));
  const [sourceKind, ...sourceRest] = credential.key.storeRef.split("/");
  const sourceLink = sourceKind === "ClusterSecretSource" && sourceRest.length === 1 ? sourceHref({ kind: sourceKind, name: sourceRest[0] })
    : sourceKind === "SecretSource" && sourceRest.length === 2 ? sourceHref({ kind: sourceKind, namespace: sourceRest[0], name: sourceRest[1] }) : "";
  const parents = [...new Set(credential.bindings.flatMap((binding) => (binding.parent ? [binding.parent.name] : [])))];
  const adopted = rotation?.consumers.filter((proof) => proof.status === "adopted").length ?? 0;
  const retireStep = plan.steps.find((step) => step.kind === "retire");
  const retireCommand = retireStep && rotation ? retireCommandFor(retireStep.command, rotation.oldVersion) : "";
  const map = useMemo(() => buildResourceMap(credential, rotation), [credential, rotation]);
  const anchored = new Set<string>();
  const receipt = rotation ? JSON.stringify(buildReceipt(credential, rotation), null, 2) : "";

  const steps = (
    <>
      <ol className="steps">
      {plan.steps.map((step) => (
        <li key={step.order} className={`step step-${step.kind}`}>
          <span className="step-num" aria-hidden="true">{step.order}</span>
          <div className="step-body">
            <h3>
              <span className="sr-only">Step {step.order}. </span>{stepLabel(step.kind)}
              {step.target.kind !== "Credential" && <span className="step-target"><span className="step-target-kind">{step.target.kind}</span> <code>{refName(step.target)}</code></span>}
              {step.automatic && <span className="step-auto">{imported ? "Automatic if Reloader runs" : "Automatic"}</span>}
            </h3>
            <p>{step.reason}</p>
            {step.automatic && <p className="auto-note">Run the command only if verification shows it did not restart.</p>}
            {step.command ? <Command text={step.command} /> : <p className="sub">No exact command for this step. Use your provider tools.</p>}
            {!demo && <StepAction kind={step.kind} target={step.target} />}
          </div>
        </li>
      ))}
      </ol>
      {notes.length > 0 && <ul className="notes">{notes.map((note) => <li key={note}>{note}</li>)}</ul>}
    </>
  );

  return (
    <TrackContext.Provider value={demo ? null : ops?.start ?? null}>
    <article className="credential">
      <header className="answer" id="answer">
        <p className="crumb"><a href="#/credentials">Credentials</a>{imported && <span className="origin-tag">Imported from ESO</span>}</p>
        <div className="title-row">
          <h1 tabIndex={-1}><code>{credential.displayName}</code></h1>
          {!demo && <CredentialToolbar credential={credential} />}
        </div>
        {rotation ? (
          <p className={`verdict-line tone-${rotationHeaderTone(rotation.state)}`}>
            <span className="verdict-tag">{rotationLabel(rotation.state)}</span>
            <span>
              {adopted} of {rotation.consumers.length} {rotation.consumers.length === 1 ? "consumer runs" : "consumers run"} {rotation.newVersion ? <code>{shortVersion(rotation.newVersion)}</code> : "the new value"}. Started at {formatTime(rotation.t0, now)}.{" "}
              <button className="link-button" onClick={() => scrollTo(rotation.retire.recommended ? "retire" : "verification")}>
                {rotation.retire.recommended ? "Retire the old version" : "See verification"}
              </button>
            </span>
          </p>
        ) : (
          <p className={`verdict-line tone-${tone}`}>
            <span className="verdict-tag">{verdictLabel(plan.verdict)}</span>
            <span>{verdictAnswer(plan)}</span>
          </p>
        )}
        <dl className="facts">
          <div><dt>Stale window</dt><dd>{plan.maxStaleWindow || "Not known"}</dd></div>
          <div><dt>Source</dt><dd><span className="source-cell"><ProviderBadge provider={credential.key.provider} />{sourceLink ? <a href={sourceLink}><Id text={credential.key.storeRef} /></a> : <Id text={credential.key.storeRef} />}</span>{(credential.key.location || credential.key.region) && <span className="sub"><Id text={credential.key.location || credential.key.region} />{credential.key.mount && <>, mount <code>{credential.key.mount}</code></>}</span>}</dd></div>
          <div><dt>Synced by</dt><dd>{syncedBy}{parents.length > 0 && <> from ClusterExternalSecret <code>{parents.join(", ")}</code></>}</dd></div>
          {credential.properties.length > 0 && <div><dt>Properties</dt><dd>{credential.properties.map((property) => <code key={property} className="ns">{property}</code>)}</dd></div>}
        </dl>
      </header>
      {!demo && <OperationPanel credential={credential} />}

      {imported && (
        <aside className="callout callout-migrate" aria-labelledby="migrate-title">
          <h2 id="migrate-title">Migrate with rotaseer convert</h2>
          <p>External Secrets Operator syncs this credential today. Rotaseer only reads its objects. Convert them into a SecretSource and SyncedSecrets, check the output, then apply it and remove the ESO objects.</p>
          {migrate.map((command) => <Command key={command} text={command} />)}
          <p className="sub">Add <code>--strict</code> to fail on any field it cannot convert. See the <a href="#/cli">CLI page</a> for a sample.</p>
        </aside>
      )}

      <section id="map" aria-labelledby="map-title">
        <h2 id="map-title">Resource map</h2>
        <p className="lede">From the provider key to each workload that reads it. Select a workload for details.</p>
        <ResourceMap map={map} now={now} onSelect={(anchor) => scrollTo(anchor, true)} />
      </section>

      <section id="consumers" aria-labelledby="consumers-title">
        <h2 id="consumers-title">Consumers</h2>
        <p className="lede">{consumers.length} {consumers.length === 1 ? "workload reads" : "workloads read"} this value in {namespaces.size} {namespaces.size === 1 ? "namespace" : "namespaces"}.</p>
        {consumers.length === 0 ? <p className="empty">No workload in scope reads this value.</p> : (
          <ul className="consumers">
            {consumers.map(({ consumer, binding }) => {
              const effect = onRotation(consumer, binding.rollout);
              const held = heldVersion(binding, rotation);
              const problems = bindingProblems(binding);
              const anchor = consumerAnchor(binding, consumer.workload);
              const first = !anchored.has(anchor);
              anchored.add(anchor);
              return (
                <li key={`${refName(binding.externalSecret)}:${refName(consumer.workload)}:${consumer.container ?? ""}`} id={first ? anchor : undefined} tabIndex={first ? -1 : undefined}>
                  <div className="who">
                    <Id strong text={refName(consumer.workload)} />
                    <span className="sub">{consumer.workload.kind}</span>
                  </div>
                  <div className="how">
                    <p>{readsAs(consumer)}, from Secret <code>{binding.targetSecret}</code>.</p>
                    <p className="sub">Synced by {binding.externalSecret.kind || "ExternalSecret"} {binding.externalSecret.kind === "SyncedSecret" && binding.externalSecret.namespace ? <a href={secretHref(binding.externalSecret.namespace, binding.externalSecret.name)}><code>{refName(binding.externalSecret)}</code></a> : <code>{refName(binding.externalSecret)}</code>}, {binding.refreshPolicy === "OnChange" ? "refreshes only when the ExternalSecret changes" : binding.refreshPolicy === "CreatedOnce" ? "never refreshes after creation" : <>refreshes every <code>{binding.refreshInterval || "?"}</code></>}{binding.rollout && <>, rollout {binding.rollout}</>}.</p>
                    {held.version && <p className="sub">Holds version <code title={held.version}>{shortVersion(held.version)}</code>{held.at && <> since {formatTime(held.at, now)}</>}.</p>}
                  </div>
                  <div className={`effect effect-${problems.length ? "blocked" : effect.tone}`}>
                    <p>{effect.text}</p>
                    {consumer.verifyUrl && <p className="sub">App check at <Id text={consumer.verifyUrl} /></p>}
                    {problems.map((problem) => <p key={problem} className="problem">{problem}</p>)}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {credential.producers.length > 0 && (
          <p className="warning-line">Written by {credential.producers.map((producer) => <code key={refName(producer)}>{refName(producer)}</code>)}. A manual change in the store will be overwritten.</p>
        )}
      </section>

      <section id="plan" aria-labelledby="plan-title">
        <h2 id="plan-title">Rotation plan</h2>
        {rotation ? <details className="plan-fold"><summary>Show the {plan.steps.length} steps</summary>{steps}</details> : <>
          <p className="lede">{me.actions ? "Run the steps in order. A button runs its step as you, after a dry run and your confirm." : "Run the steps in order. Rotaseer shows the commands and does not run them."}</p>
          {steps}
        </>}
      </section>

      {rotation ? (
        <>
          <section id="verification" aria-labelledby="verification-title">
            <h2 id="verification-title">Verification</h2>
            <p className="lede">
              {rotation.newVersion
                ? <>Version <code>{shortVersion(rotation.newVersion)}</code> became current at {formatTime(rotation.t0, now)}{rotation.oldVersion && <>, replacing <code>{shortVersion(rotation.oldVersion)}</code></>}.</>
                : <>ESO reported the new value at {formatTime(rotation.t0, now)}. The provider version is unknown without AWS metadata.</>}{" "}
              Checked at {formatTime(rotation.evaluatedAt, now)}.
            </p>
            <ul className="sync-list">
              {rotation.bindings.map((binding) => (
                <li key={refName(binding.externalSecret)}>
                  <code>{refName(binding.externalSecret)}</code>{" "}
                  <span className={binding.status === "updated" ? "ok" : "pending"}>
                    {binding.status === "updated" && binding.updatedAt ? `updated at ${formatTime(binding.updatedAt, now)}` : statusLabel(binding.status).toLowerCase()}
                  </span>
                  {binding.version && <span className="sub-inline">holds <code title={binding.version}>{shortVersion(binding.version)}</code></span>}
                </li>
              ))}
            </ul>
            <ul className="proofs">
              {rotation.consumers.map((proof) => (
                <li key={refName(proof.workload)}>
                  <span className={`grade grade-${proof.grade.toLowerCase()}`} aria-label={`Grade ${proof.grade}`}>{proof.grade}</span>
                  <div>
                    <p><Id strong text={refName(proof.workload)} /> <span className="status">{statusLabel(proof.status)}</span></p>
                    <ul className="evidence">{proof.evidence.map((line) => <li key={line}>{readableTimes(line, now)}</li>)}</ul>
                  </div>
                </li>
              ))}
            </ul>
            <dl className="legend">
              {GRADES.map(([grade, meaning]) => <div key={grade}><dt className={`grade grade-${grade.toLowerCase()}`}>{grade}</dt><dd>{meaning}</dd></div>)}
            </dl>
          </section>

          <section id="retire" aria-labelledby="retire-title">
            <h2 id="retire-title">Retire</h2>
            {rotation.retire.recommended ? (
              <>
                <p className="retire-yes"><strong>Retire recommended.</strong> Every consumer adopted with grade B or better and the soak time passed.{rotation.oldVersion && <> Version <code>{shortVersion(rotation.oldVersion)}</code> can go.</>}</p>
                {retireCommand && <Command text={retireCommand} />}
                {retireCommand.includes(OLD_VERSION_PLACEHOLDER) && <p className="sub">Replace {OLD_VERSION_PLACEHOLDER} with the previous version id from the provider.</p>}
              </>
            ) : (
              <>
                <p className="retire-no">Keep the old version until these clear:</p>
                <ul className="blockers">{rotation.retire.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul>
              </>
            )}
            <ul className="notes">
              {rotation.retire.oldVersionLastAccessed && <li>Old version last accessed on {formatDay(rotation.retire.oldVersionLastAccessed)}.</li>}
              {rotation.retire.notes?.map((note) => <li key={note}>{note}</li>)}
            </ul>
          </section>

          <section id="receipt" aria-labelledby="receipt-title">
            <h2 id="receipt-title">Receipt</h2>
            <p className="receipt-summary">{readableTimes(rotation.summary, now)}</p>
            <div className="receipt-actions">
              <button className="button" onClick={() => download(`rotaseer-receipt-${rotation.id}.json`, receipt)}>Download JSON</button>
              <CopyButton text={receipt} label="Copy JSON" />
              <span className="sub">Not signed in this version.</span>
            </div>
            <pre className="receipt" tabIndex={0} aria-label="Receipt JSON"><code>{receipt}</code></pre>
          </section>
        </>
      ) : !demo ? (
        <section id="verification" aria-labelledby="verification-title">
          <h2 id="verification-title">Verification</h2>
          <p className="lede">{imported ? "No rotation seen yet. Tracking starts when ESO reports an Updated event for one of these ExternalSecrets." : "No rotation seen yet. Tracking starts when a SyncedSecret syncs a new provider version."}</p>
          {settings?.verification?.message && <p className="notes">{settings.verification.message}</p>}
        </section>
      ) : null}
    </article>
    </TrackContext.Provider>
  );
}

function bindingProblems(binding: Binding): string[] {
  const problems: string[] = [];
  if (binding.syncState && !["healthy", "synced"].includes(binding.syncState.toLowerCase())) problems.push(`Sync is ${binding.syncState.toLowerCase() === "failed" ? "failing" : binding.syncState.toLowerCase()} for ${refName(binding.externalSecret)}.`);
  if (binding.versionPin) problems.push(`Pinned to version ${binding.versionPin}, so it will not pick up a new value.`);
  if (binding.refreshPolicy === "CreatedOnce") problems.push("Refresh policy CreatedOnce never syncs again.");
  return problems;
}

// The version a binding holds, taken from the rotation when one is in progress.
export function heldVersion(binding: Binding, rotation: Rotation | null): { version?: string; at?: string } {
  const proof = rotation?.bindings.find((item) => refName(item.externalSecret) === refName(binding.externalSecret));
  if (proof?.version) return { version: proof.version, at: proof.status === "updated" ? proof.updatedAt : binding.syncedAt };
  return { version: binding.syncedVersion, at: binding.syncedAt };
}

/**
 * The dashboard button for a plan step, when it can run the step itself.
 * Writing the new value stays in the CLI, so no secret value ever passes
 * through the server.
 */
export function StepAction({ kind, target }: { kind: string; target: ObjectRef }) {
  const namespace = target.namespace ?? "";
  if (!namespace) return null;
  if (kind === "force_sync" && (target.kind === "SyncedSecret" || target.kind === "ExternalSecret")) {
    return <ActionButton label="Sync now" request={{ action: "sync", kind: target.kind, namespace, name: target.name }} />;
  }
  if (kind === "restart" && RESTARTABLE.includes(target.kind)) {
    return <ActionButton label="Restart" request={{ action: "restart", kind: target.kind, namespace, name: target.name }} />;
  }
  if (kind === "fix" && (target.kind === "SyncedSecret" || target.kind === "SecretSource")) {
    return <EditButton kind={target.kind} namespace={namespace} name={target.name} />;
  }
  return null;
}

// Cluster actions for the whole credential, like the sync and restart buttons of a GitOps tool.
function CredentialToolbar({ credential }: { credential: Credential }) {
  const me = useContext(SessionContext);
  if (!me.actions) return null;
  const syncable = credential.bindings.filter((binding) => binding.externalSecret.namespace && (binding.externalSecret.kind === "SyncedSecret" || binding.externalSecret.kind === "ExternalSecret" || !binding.externalSecret.kind));
  const workloads = new Map<string, ObjectRef>();
  for (const binding of credential.bindings) {
    for (const consumer of binding.consumers) {
      if (consumer.workload.namespace && RESTARTABLE.includes(consumer.workload.kind)) workloads.set(refName(consumer.workload), consumer.workload);
    }
  }
  const many = syncable.length > 1;
  return (
    <div className="toolbar" role="toolbar" aria-label="Actions">
      {syncable.slice(0, 3).map((binding) => {
        const ref = binding.externalSecret;
        return <ActionButton key={`sync-${refName(ref)}`} label={many ? `Sync ${refName(ref)}` : "Sync"} request={{ action: "sync", kind: ref.kind || "ExternalSecret", namespace: ref.namespace ?? "", name: ref.name }} />;
      })}
      {[...workloads.values()].slice(0, 3).map((workload) => (
        <ActionButton key={`restart-${refName(workload)}`} label={`Restart ${workload.name}`} request={{ action: "restart", kind: workload.kind, namespace: workload.namespace ?? "", name: workload.name }} />
      ))}
      {syncable.length === 1 && syncable[0].externalSecret.kind === "SyncedSecret" && (
        <EditButton kind="SyncedSecret" namespace={syncable[0].externalSecret.namespace} name={syncable[0].externalSecret.name} />
      )}
    </div>
  );
}

function rotationHeaderTone(state: string): string {
  if (state === "VERIFIED" || state === "RETIRE_READY") return "safe";
  if (state === "STALLED") return "blocked";
  return "steps";
}
