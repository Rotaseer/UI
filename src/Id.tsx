// Lets long identifiers wrap after a slash instead of mid-word.
export function Id({ text, strong = false }: { text: string; strong?: boolean }) {
  const parts = text.split("/");
  return <code className={strong ? "id strong" : "id"}>{parts.map((part, index) => <span key={index}>{index > 0 && <>/<wbr /></>}{part}</span>)}</code>;
}
