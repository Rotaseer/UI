import { StatusIcon } from "../../icons";
import type { AttentionTile } from "./attention";
import "./overview.css";

// Five counts that answer "what needs me now". Each one opens the list it counts.
export function AttentionTiles({ tiles }: { tiles: AttentionTile[] }) {
  return (
    <ul className="attn-tiles" aria-label="What needs you now">
      {tiles.map((tile) => (
        <li key={tile.id} className={`attn-tile state-${tile.tone}`} data-tile={tile.id}>
          <a href={tile.href} aria-label={`${tile.label}: ${tile.count === null ? "reading" : tile.count}. ${tile.detail}`}>
            <span className="attn-label"><StatusIcon tone={tile.tone} />{tile.label}</span>
            <strong className="attn-count">{tile.count === null ? "..." : tile.count}</strong>
            <span className="attn-detail" title={tile.detail}>{tile.detail}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
