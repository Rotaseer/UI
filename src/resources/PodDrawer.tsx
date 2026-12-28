import { useState, type ReactNode } from "react";
import { ActionButton, RESTARTABLE } from "../actions";
import { CliBlock } from "../actions/CliBlock";
import { describeCommand, restartCommand } from "../actions/commands";
import { formatTime, onRotation, readsAs, refName } from "../format";
import { KindIcon, StatusIcon } from "../icons";
import { age, rowValueAge, type PodRow } from "../pods";
import type { Rotation } from "../types";
import { SideDrawer } from "../ui/SideDrawer";
import { Tabs, tabPanelProps } from "../ui/Tabs";
import { EVENTS_NOTE, podTimeline } from "./podTimeline";
import "./resources.css";

type TabId = "pod-summary" | "pod-timeline" | "pod-commands" | "pod-workload";

interface Props {
  row: PodRow;
  rotation?: Rotation | null;
  now: Date;
  onClose: () => void;
  // Opens the workload node, when the page has one.
  onOpenWorkload?: () => void;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="drawer-field"><dt>{label}</dt><dd>{children}</dd></div>;
}

const reloadWords: Record<string, string> = { reloader: "Reloader restarts it", hot: "The app reloads the file", none: "Nothing reloads it" };

// A pod from the credential page: summary, a derived timeline, its commands and its workload. No logs, no values.
export function PodDrawer({ row, rotation = null, now, onClose, onOpenWorkload }: Props) {
  const [tab, setTab] = useState<TabId>("pod-summary");
  const { pod, workload, binding } = row;
  const consumer = binding.consumers.find((item) => item.workload.kind === workload.kind && refName(item.workload) === refName(workload) && item.mode !== "volume")
    ?? binding.consumers.find((item) => item.workload.kind === workload.kind && refName(item.workload) === refName(workload));
  const valueAge = rowValueAge(row);
  const namespace = workload.namespace ?? "";
  const timeline = podTimeline({ pod, consumer, syncedAt: row.since, previousVersion: !!binding.previousVersion });
  const describe = describeCommand("Pod", namespace, pod.name);
  const restartable = RESTARTABLE.includes(workload.kind) && !!workload.namespace;
  const restart = restartCommand(workload.kind, namespace, workload.name);
  const effect = consumer ? onRotation(consumer, binding.rollout) : undefined;
  const proof = rotation?.consumers.find((item) => item.workload.kind === workload.kind && refName(item.workload) === refName(workload));
  const healthWord = row.health.label;

  return (
    <SideDrawer focusKey={`pod:${namespace}/${pod.name}`} tone={row.tone} icon={<KindIcon kind="pod" />}
      kind={<>Pod{namespace && <> in <code>{namespace}</code></>}</>} title={<code>{pod.name}</code>} onClose={onClose}>
      <p className={`drawer-state state-${row.tone}`}><StatusIcon tone={row.tone} />{healthWord}. {valueAge.label}.</p>
      <Tabs label="Pod details" value={tab} onChange={setTab} tabs={[
        { id: "pod-summary", label: "Summary" }, { id: "pod-timeline", label: "Timeline" },
        { id: "pod-commands", label: "Commands" }, { id: "pod-workload", label: "Workload" },
      ]} />

      <div className="drawer-pane" {...tabPanelProps("pod-summary", tab)}>
        <dl className="drawer-fields">
          <Field label="Phase">{pod.phase}{pod.reason && pod.reason !== healthWord ? `, ${pod.reason}` : ""}</Field>
          <Field label="Ready">{pod.ready ? "Yes" : "No"}</Field>
          <Field label="Restarts">{pod.restarts}</Field>
          <Field label="Started">{pod.startedAt ? `${formatTime(pod.startedAt, now)}, ${age(pod.startedAt, now)} ago` : "Not started"}</Field>
          <Field label="Waiting">{pod.reason && !pod.ready ? pod.reason : "Nothing"}</Field>
          <Field label="Value age"><span className={`age-tag age-${valueAge.tone}`}><StatusIcon tone={valueAge.tone} />{valueAge.label}</span></Field>
          <Field label="Workload">
            {onOpenWorkload
              ? <button type="button" className="link-button" onClick={onOpenWorkload}><code>{workload.kind}/{workload.name}</code></button>
              : <code>{workload.kind}/{workload.name}</code>}
          </Field>
        </dl>
        <p className="drawer-note">Rotaseer compares the pod start time with the time the Secret got its current version. It never reads the value.</p>
      </div>

      <div className="drawer-pane" {...tabPanelProps("pod-timeline", tab)}>
        {timeline.length === 0 ? <p className="drawer-empty">Nothing is known about this pod yet.</p> : (
          <ol className="timeline" aria-label="Pod timeline">
            {timeline.map((entry) => (
              <li key={entry.id}>
                <StatusIcon tone={entry.tone} />
                <div>
                  <span className="timeline-title">{entry.title}</span>
                  {entry.at && <span className="timeline-when">{formatTime(entry.at, now)}</span>}
                  {entry.detail && <span className="timeline-detail">{entry.detail}</span>}
                </div>
              </li>
            ))}
          </ol>
        )}
        <p className="drawer-note">{EVENTS_NOTE} This timeline comes from the pod fields and the sync time.</p>
      </div>

      <div className="drawer-pane" {...tabPanelProps("pod-commands", tab)}>
        <CliBlock label="Describe" command={describe.command} output={describe.output} />
        <p className="drawer-note">Logs are not offered here. They can hold values.</p>
      </div>

      <div className="drawer-pane" {...tabPanelProps("pod-workload", tab)}>
        <dl className="drawer-fields">
          <Field label="Owner"><code>{workload.kind}/{workload.name}</code></Field>
          <Field label="Reads it as">{consumer ? readsAs(consumer) : "Not known"}</Field>
          <Field label="Reload">{consumer ? reloadWords[consumer.reloadHint] ?? consumer.reloadHint : "Not known"}</Field>
          <Field label="Rollout">{consumer ? (consumer.rolloutComplete ? "Complete" : "Not complete") : "Not known"}</Field>
          {effect && <Field label="On rotation">{effect.text}</Field>}
          {proof && <Field label="Proof">{`Grade ${proof.grade}`}</Field>}
        </dl>
        {restartable ? (
          <div className="drawer-actions">
            <ActionButton label={`Restart ${workload.name}`} request={{ action: "restart", kind: workload.kind, namespace, name: workload.name }} />
          </div>
        ) : <p className="drawer-note">A {workload.kind} cannot be restarted from here.</p>}
        {restartable && <CliBlock label="Restart" command={restart.command} output={restart.output} />}
      </div>
    </SideDrawer>
  );
}
