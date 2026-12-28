import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { describeCommand } from "./actions/commands";
import { KebabMenu, type KebabItem } from "./actions/KebabMenu";
import { ObjectMenu } from "./actions/ObjectMenu";
import { formatTime } from "./format";
import { Icon, KindIcon, StatusIcon } from "./icons";
import { shortVersion } from "./inventory";
import { NO_FILTER, childrenOf, kindsIn, matchNodes, type MapEdge, type MapNode, type ResourceMap as MapData, type TreeFilter, type TreeMatch } from "./mapData";
import { age } from "./pods";
import { TreeFilters, ZOOM_STEPS } from "./resources/TreeFilters";
import "./resources/resources.css";

interface Props {
  map: MapData;
  now: Date;
  selected?: string;
  onSelect: (node: MapNode) => void;
}

interface ViewProps extends Props {
  match: TreeMatch;
  zoom: number;
}

const toneWords: Record<string, string> = { idle: "No change", ok: "Healthy or adopted", pending: "Waiting", failed: "Failing" };
const stateWords: Record<string, string> = { idle: "No change", ok: "Healthy", pending: "Waiting", failed: "Failing" };

// The menu for a node. Kinds with a known object get the shared object menu, the rest a short list.
function NodeMenu({ node, onSelect }: { node: MapNode; onSelect: (node: MapNode) => void }): ReactNode {
  const open = () => onSelect(node);
  const where = node.meta?.startsWith("in ") ? node.meta.slice(3) : "";
  if (node.kind === "more") return null;
  if (node.kind === "external" || node.kind === "workload" || node.kind === "pod") {
    return <ObjectMenu kind={node.kind === "pod" ? "Pod" : node.label} namespace={where} name={node.name} onOpenPanel={open} />;
  }
  const items: KebabItem[] = [{ label: "Open details", onSelect: open }];
  if (node.kind === "secret") items.push({ label: "Describe", command: describeCommand("Secret", where, node.name).command });
  else if (node.kind === "cluster") items.push({ label: "Describe", command: `kubectl describe clusterexternalsecret ${node.name}` });
  else if (node.kind === "store" && node.meta) {
    const [kind, ...rest] = node.meta.split("/");
    if (rest.length) items.push({ label: "Describe the source", command: describeCommand(kind, rest.length === 2 ? rest[0] : "", rest[rest.length - 1]).command });
  }
  return <KebabMenu label={`Actions for ${node.label} ${node.name}`} items={items} />;
}

function NodeCard({ node, now, selected, dim, onSelect }: { node: MapNode; now: Date; selected: boolean; dim?: "dim" | "path"; onSelect: (node: MapNode) => void }) {
  const where = node.meta?.startsWith("in ") ? node.meta.slice(3) : undefined;
  const extra = where ? undefined : node.meta;
  const label = `${node.label} ${where ? `${where}/` : ""}${node.name}. ${node.grade ? `Grade ${node.grade}. ` : ""}${node.chip ? `${node.chip}. ` : ""}State: ${stateWords[node.tone] ?? node.tone}. ${node.version ? `Version ${shortVersion(node.version)}. ` : ""}${selected ? "Selected. " : ""}Show details.`;
  const trail = node.kind === "pod"
    ? (node.since ? `Up ${age(node.since, now)}` : "")
    : [node.version ? shortVersion(node.version) : "", node.since ? age(node.since, now) : ""].filter(Boolean).join(" · ");
  return (
    <div className={`node-shell${dim ? ` ${dim}` : ""}`} data-node={node.id}>
      <button type="button" className={`node node-${node.kind} node-tone-${node.tone}${selected ? " selected" : ""}`}
        aria-pressed={selected} aria-label={label} title={`${node.label} ${node.name}`} onClick={() => onSelect(node)}>
        <span className="node-icon"><KindIcon kind={node.kind} /></span>
        <span className="node-body">
          <code className="node-name">{node.short ? <><span className="node-prefix">…-</span>{node.short}</> : node.name}</code>
          <span className="node-kind">{node.label}{where && <> <span className="node-ns">{where}</span></>}{extra && <> · {extra}</>}</span>
          {node.chip && (
            <span className="node-chip">
              <StatusIcon tone={node.tone} />
              <span className="node-chip-text" title={node.chip}>{node.chip}{node.at ? ` ${formatTime(node.at, now)}` : ""}</span>
              {node.grade && <span className={`node-grade grade-${node.grade.toLowerCase()}`} aria-hidden="true">{node.grade}</span>}
            </span>
          )}
          {trail && (
            <span className="node-trail">
              {node.kind !== "pod" && <span className="node-sync" aria-hidden="true"><Icon name="sync" /></span>}
              <code title={node.version ?? undefined}>{trail}</code>
            </span>
          )}
        </span>
      </button>
      <span className="node-menu"><NodeMenu node={node} onSelect={onSelect} /></span>
    </div>
  );
}

const dimOf = (match: TreeMatch, id: string): "dim" | "path" | undefined => (!match.active || match.matches.has(id) ? undefined : match.path.has(id) ? "path" : "dim");

interface Path { id: string; d: string; tone: string }

// An elbow line with rounded corners, from the right side of one box to the left side of the next.
export function elbow(x1: number, y1: number, x2: number, y2: number): string {
  const mid = x1 + (x2 - x1) / 2;
  if (Math.abs(y2 - y1) < 1) return `M${x1},${y1} H${x2}`;
  const dir = y2 > y1 ? 1 : -1;
  const r = Math.min(8, Math.abs(y2 - y1) / 2, (x2 - x1) / 2);
  return `M${x1},${y1} H${mid - r} Q${mid},${y1} ${mid},${y1 + dir * r} V${y2 - dir * r} Q${mid},${y2} ${mid + r},${y2} H${x2}`;
}

function useConnectors(edges: MapEdge[], key: string) {
  const ref = useRef<HTMLDivElement>(null);
  const [paths, setPaths] = useState<Path[]>([]);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const measure = () => {
      // Offsets, not screen rectangles, so zooming the graph does not bend the lines.
      const boxes = new Map<string, { left: number; right: number; mid: number }>();
      root.querySelectorAll<HTMLElement>("[data-node]").forEach((element) => {
        const cell = element.offsetParent as HTMLElement | null;
        const left = (cell?.offsetLeft ?? 0) + element.offsetLeft;
        const top = (cell?.offsetTop ?? 0) + element.offsetTop;
        boxes.set(element.dataset.node!, { left, right: left + element.offsetWidth, mid: top + element.offsetHeight / 2 });
      });
      const next: Path[] = [];
      for (const edge of edges) {
        const from = boxes.get(edge.from);
        const to = boxes.get(edge.to);
        if (!from || !to) continue;
        next.push({ id: edge.id, tone: edge.tone, d: elbow(from.right, from.mid, to.left, to.mid) });
      }
      setPaths(next);
      setSize({ width: root.offsetWidth, height: root.offsetHeight });
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    document.fonts?.ready.then(measure);
    return () => observer.disconnect();
  }, [key]);

  return { ref, paths, size };
}

function Graph({ map, now, selected, onSelect, match, zoom }: ViewProps) {
  const key = map.nodes.map((node) => `${node.id}:${node.tone}:${node.chip}:${node.version ?? ""}`).join("|");
  const { ref, paths, size } = useConnectors(map.edges, key);
  return (
    <div className="map-scroll">
      <div className="map-zoom-box" style={size.width ? { width: size.width * zoom, height: size.height * zoom } : undefined}>
        <div className="map-zoom" style={zoom === 1 ? undefined : { transform: `scale(${zoom})` }}>
          <div className="map-graph" ref={ref} style={{ gridTemplateColumns: `repeat(${map.columns}, var(--node-width))`, gridTemplateRows: `repeat(${map.rows}, auto)` }}>
            <svg className="map-edges" width={size.width} height={size.height} aria-hidden="true" focusable="false">
              {paths.map((path) => <path key={path.id} className={`edge edge-${path.tone}`} d={path.d} />)}
            </svg>
            {map.nodes.map((node) => (
              <div key={node.id} className="map-cell" style={{ gridColumn: node.column + 1, gridRow: `${node.row + 1} / span ${node.span}` }}>
                <NodeCard node={node} now={now} selected={selected === node.id} dim={dimOf(match, node.id)} onSelect={onSelect} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Tree({ map, now, selected, onSelect, match }: ViewProps) {
  const tone = new Map(map.edges.map((edge) => [edge.to, edge.tone]));
  const branch = (node: MapNode) => {
    const children = childrenOf(map, node.id);
    return (
      <li key={node.id} className={`edge-${tone.get(node.id) ?? "idle"}`}>
        <NodeCard node={node} now={now} selected={selected === node.id} dim={dimOf(match, node.id)} onSelect={onSelect} />
        {children.length > 0 && <ul>{children.map(branch)}</ul>}
      </li>
    );
  };
  const root = map.nodes.find((node) => !node.parent);
  return root ? <ul className="map-tree">{branch(root)}</ul> : null;
}

export function ResourceMap(props: Props) {
  const { map } = props;
  const [filter, setFilter] = useState<TreeFilter>(NO_FILTER);
  const [zoom, setZoom] = useState(1);
  const match = useMemo(() => matchNodes(map, filter), [map, filter]);
  const kinds = useMemo(() => kindsIn(map), [map]);
  const tones = [...new Set(map.nodes.map((node) => node.tone))];
  const root = useRef<HTMLDivElement>(null);
  // The largest zoom step at which the whole graph fits the width of the box.
  const fit = () => {
    const graph = root.current?.querySelector<HTMLElement>(".map-graph");
    const box = root.current?.querySelector<HTMLElement>(".map-scroll");
    if (!graph || !box || !graph.offsetWidth) return;
    const room = box.clientWidth - 40;
    setZoom([...ZOOM_STEPS].reverse().find((step) => graph.offsetWidth * step <= room) ?? ZOOM_STEPS[0]);
  };
  return (
    <>
      <div className="map" ref={root}>
        <TreeFilters filter={filter} onFilter={setFilter} kinds={kinds} zoom={zoom} onZoom={setZoom} onFit={fit} matched={match.matches.size} total={map.nodes.length} />
        {match.active && match.matches.size === 0 && <p className="map-empty" role="status">No object matches. Clear the filters to see the whole tree.</p>}
        <Graph {...props} match={match} zoom={zoom} />
        <Tree {...props} match={match} zoom={zoom} />
      </div>
      <ul className="map-legend" aria-hidden="true">
        {(["ok", "pending", "failed", "idle"] as const).filter((tone) => tones.includes(tone)).map((tone) => (
          <li key={tone}><StatusIcon tone={tone} />{toneWords[tone]}</li>
        ))}
      </ul>
      <div className="sr-only">
        <p>Connections, from the remote key to each pod:</p>
        <ul>{map.edges.map((edge) => <li key={edge.id}>{edge.label}</li>)}</ul>
      </div>
    </>
  );
}
