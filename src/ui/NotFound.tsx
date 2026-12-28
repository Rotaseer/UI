import "./primitives.css";

interface Props {
  // What was looked for, for example "source" or "page".
  what: string;
  // The id or the hash that matched nothing.
  detail?: string;
  to?: { href: string; label: string };
}

// A plain not found page: a heading, what was asked for and a way back.
export function NotFound({ what, detail, to = { href: "#/", label: "Back to Overview" } }: Props) {
  return (
    <section className="not-found" aria-labelledby="not-found-title">
      <h1 id="not-found-title" tabIndex={-1}>{what === "page" ? "Page not found" : `This ${what} was not found`}</h1>
      <p>{what === "page" ? "Nothing lives at this address." : `It is not in the current snapshot. It may have been deleted, or it is outside the namespaces this server watches.`}</p>
      {detail && <p className="not-found-detail"><code>{detail}</code></p>}
      <a className="button primary" href={to.href}>{to.label}</a>
    </section>
  );
}
