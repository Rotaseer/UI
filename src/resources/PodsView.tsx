import { ActionButton, RESTARTABLE } from "../actions";
import { ObjectMenu } from "../actions/ObjectMenu";
import { readsAs, refName } from "../format";
import { KindIcon, StatusIcon } from "../icons";
import { age, credentialPods, noPodsText, podsNewValue, rowValueAge, sortOldestFirst, type PodRow } from "../pods";
import type { Credential, Rotation } from "../types";
import "./resources.css";

export function podRowId(row: PodRow): string {
  return `pod-row:${row.workload.namespace ?? ""}/${row.pod.name}`;
}

interface Group {
  key: string;
  workload: PodRow["workload"];
  rows: PodRow[];
}

// One group per workload. Groups with the oldest pod first, then the pods inside each group the same way.
export function groupByWorkload(rows: PodRow[]): Group[] {
  const groups = new Map<string, Group>();
  for (const row of sortOldestFirst(rows)) {
    const key = `${row.workload.kind}/${refName(row.workload)}`;
    const group = groups.get(key);
    if (group) group.rows.push(row);
    else groups.set(key, { key, workload: row.workload, rows: [row] });
  }
  return [...groups.values()];
}

interface TableProps {
  rows: PodRow[];
  now: Date;
  selected?: string;
  empty?: string;
  rotation?: Rotation | null;
  onSelect: (row: PodRow) => void;
}

function Summary({ rows }: { rows: PodRow[] }) {
  const summary = podsNewValue(rows);
  const stale = rows.filter((row) => row.value === "stale").length;
  const current = rows.filter((row) => row.value === "current").length;
  const other = rows.length - stale - current;
  const failing = rows.filter((row) => row.health.tone === "failed").length;
  return (
    <div className="pods-summary">
      <p className="pods-summary-text">
        <StatusIcon tone={summary.tone} />
        <span>
          {summary.text}
          <span className="pods-summary-sub">{stale ? `${stale} ${stale === 1 ? "has" : "have"} an older value. Restart ${stale === 1 ? "it" : "them"} to pick up the new one.` : failing ? `${failing} not healthy.` : "No pod holds an older value."}</span>
        </span>
      </p>
      <div>
        <div className="pods-bar" role="img" aria-label={`${current} on the new value, ${stale} on an older value, ${other} not measured`}>
          {current > 0 && <span className="bar-current" style={{ width: `${(current / rows.length) * 100}%` }} />}
          {stale > 0 && <span className="bar-stale" style={{ width: `${(stale / rows.length) * 100}%` }} />}
          {other > 0 && <span className="bar-other" style={{ width: `${(other / rows.length) * 100}%` }} />}
        </div>
        <ul className="pods-key" aria-hidden="true">
          <li><i className="bar-current" />New value {current}</li>
          <li><i className="bar-stale" />Older value {stale}</li>
          {other > 0 && <li><i className="bar-other" />Not measured {other}</li>}
        </ul>
      </div>
    </div>
  );
}

function GroupTable({ group, now, selected, rotation, onSelect }: { group: Group; now: Date; selected?: string; rotation?: Rotation | null; onSelect: (row: PodRow) => void }) {
  const { workload, rows } = group;
  const summary = podsNewValue(rows);
  const proof = rotation?.consumers.find((item) => item.workload.kind === workload.kind && refName(item.workload) === refName(workload));
  const consumer = rows[0].binding.consumers.find((item) => item.workload.kind === workload.kind && refName(item.workload) === refName(workload));
  const restartable = RESTARTABLE.includes(workload.kind) && !!workload.namespace;
  return (
    <section className="pods-group" aria-label={`${workload.kind} ${refName(workload)}`}>
      <header className="pods-group-head">
        <div className="pods-group-title">
          <KindIcon kind="workload" />
          <h3 title={`${workload.kind}/${refName(workload)}`}>{workload.name}</h3>
          <span className="sub-inline">{workload.kind}{workload.namespace ? ` in ${workload.namespace}` : ""}</span>
        </div>
        <div className="pods-group-meta">
          {consumer && <span className="sub-inline">{readsAs(consumer)}</span>}
          {proof && <span className={`node-grade grade-${proof.grade.toLowerCase()}`} title={`Consumer grade ${proof.grade}`}>{proof.grade}</span>}
          <span className="pods-group-count"><StatusIcon tone={summary.tone} />{summary.total ? `${summary.current} of ${summary.total} on the new value` : `${rows.length} ${rows.length === 1 ? "pod" : "pods"}`}</span>
          {restartable && <ActionButton variant="quiet" label="Restart" request={{ action: "restart", kind: workload.kind, namespace: workload.namespace!, name: workload.name }} />}
        </div>
      </header>
      <div className="table-wrap" role="region" aria-label={`Pods of ${workload.name}`} tabIndex={0}>
        <table className="pods-table">
          <thead>
            <tr>
              <th scope="col">Pod</th>
              <th scope="col">Phase</th>
              <th scope="col">Ready</th>
              <th scope="col" className="num">Restarts</th>
              <th scope="col" className="num">Started</th>
              <th scope="col">Value age</th>
              <th scope="col" className="col-menu"><span className="sr-only">Menu</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const id = podRowId(row);
              const valueAge = rowValueAge(row);
              return (
                <tr key={id} className={selected === id ? "selected" : undefined} data-pod={row.pod.name}>
                  <td data-label="Pod" className="pod-name">
                    <button type="button" className="row-link" onClick={() => onSelect(row)} title={row.pod.name} aria-label={`Pod ${row.pod.name}. Show details.`}>
                      <code>{row.pod.name}</code>
                    </button>
                  </td>
                  <td data-label="Phase"><span className={`pod-status state-${row.health.tone}`}><StatusIcon tone={row.health.tone} />{row.health.label}</span></td>
                  <td data-label="Ready">{row.pod.ready ? "Yes" : "No"}</td>
                  <td data-label="Restarts" className={row.pod.restarts ? "num warn" : "num"}>{row.pod.restarts}</td>
                  <td data-label="Started" className="num" title={row.pod.startedAt}>{row.pod.startedAt ? `${age(row.pod.startedAt, now)} ago` : "-"}</td>
                  <td data-label="Value age"><span className={`age-tag age-${valueAge.tone}`}><StatusIcon tone={valueAge.tone} />{valueAge.label}</span></td>
                  <td className="col-menu">
                    <ObjectMenu kind="Pod" namespace={row.workload.namespace ?? ""} name={row.pod.name} onOpenPanel={() => onSelect(row)} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// Every pod that reads the credential, grouped by workload, the oldest value first.
export function PodsTable({ rows, now, selected, empty, rotation, onSelect }: TableProps) {
  if (rows.length === 0) return <p className="pods-empty">{empty ?? "No pod reads this value right now."}</p>;
  return (
    <div className="pods-view">
      <Summary rows={rows} />
      {groupByWorkload(rows).map((group) => <GroupTable key={group.key} group={group} now={now} selected={selected} rotation={rotation} onSelect={onSelect} />)}
    </div>
  );
}

interface Props {
  credential: Credential;
  now: Date;
  rotation?: Rotation | null;
  selected?: string;
  onOpenPod?: (row: PodRow) => void;
}

export function PodsView({ credential, now, rotation = null, selected, onOpenPod }: Props) {
  const rows = credentialPods(credential, rotation);
  return <PodsTable rows={rows} now={now} rotation={rotation} selected={selected} empty={noPodsText(credential)} onSelect={(row) => onOpenPod?.(row)} />;
}
