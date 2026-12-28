import { useState, type ReactNode } from "react";
import { CliBlock } from "./actions/CliBlock";
import { Terminal } from "./ui";
import { RovingTabs } from "./pages/scope/ScopeStatus";
import {
  CLI_DOCS_URL, CLI_TABS, COMMAND_SUMMARY, DECRYPT_NOTE, EDIT_COMMAND, EDIT_NOTE, EXAMPLE_NOTE, INSTALL_COMMANDS, KEYGEN_COMMAND, PUT_NOTE, REMOTE_COMMANDS, outputLines, wrapCommand,
} from "./pages/cli/CliCommands";
import "./pages/cli/cli.css";
import type { CliSample } from "./types";

export { CLI_DOCS_URL, outputLines, wrapCommand };

function StepCard({ index, title, children }: { index: number; title: string; children: ReactNode }) {
  return (
    <section className="cli-card" aria-label={title}>
      <h3><span className="step-index">{index}</span>{title}</h3>
      {children}
    </section>
  );
}

export function CliPage({ sample, example = false }: { sample: CliSample; example?: boolean }) {
  const [tab, setTab] = useState(CLI_TABS[0].id);
  const panel = (id: string) => ({ id: `cli-panel-${id}`, role: "tabpanel" as const, "aria-labelledby": `cli-tab-${id}`, hidden: tab !== id, className: "cli-panel" });
  const install = INSTALL_COMMANDS.join("\n");

  return (
    <div className="cli-view app-view">
      <header className="page-head">
        <h1 tabIndex={-1}>CLI</h1>
        <p>The rotaseer binary runs on your machine. Nothing here talks to the server.</p>
      </header>
      <p className="doc-link"><a href={CLI_DOCS_URL}>Read the CLI reference on GitHub</a></p>
      {example && <p className="cli-example" role="note">{EXAMPLE_NOTE}</p>}

      <table className="cli-summary">
        <caption className="sr-only">Commands</caption>
        <thead><tr><th scope="col">Command</th><th scope="col">What it does</th><th scope="col">Talks to server</th></tr></thead>
        <tbody>
          {COMMAND_SUMMARY.map((row) => (
            <tr key={row.command}><td><code>{row.command}</code></td><td>{row.does}</td><td>{row.server}</td></tr>
          ))}
        </tbody>
      </table>

      <section className="cli-card cli-install" aria-label="Install">
        <h3>Install</h3>
        <p>Download a release for your platform and put <code>rotaseer</code> on your PATH, or install with Go.</p>
        <CliBlock label="Install" command={install} />
      </section>

      <RovingTabs tabs={CLI_TABS} active={tab} onChange={setTab} label="Tasks" prefix="cli" />

      <div {...panel("encrypt")}>
        <p className="cli-lede">Only values whose key matches the regex are encrypted. Keys, comments and layout stay readable, so a review diff still makes sense. A MAC over the whole file catches any edit made without the key.</p>
        <StepCard index={1} title="Create a key">
          <p>The identity stays on your machine. Share only the recipient.</p>
          <CliBlock label="Create a key" command={KEYGEN_COMMAND} output={sample.recipient} />
        </StepCard>
        <StepCard index={2} title="Encrypt the values">
          <p>The file <code>{sample.file}</code> is replaced in place. Commit the encrypted file.</p>
          <CliBlock label="Encrypt the values" command={wrapCommand(sample.encryptCommand)} />
          <div className="file-pair">
            <Terminal label={`${sample.file} before, sample values`} lines={outputLines(sample.plain)} />
            <Terminal label={`${sample.file} after`} lines={outputLines(sample.encrypted)} />
          </div>
          <p className="notes">The sample values are made up. The encrypted text changes every time the sample is made, because age wraps the data key with fresh randomness.</p>
        </StepCard>
      </div>

      <div {...panel("decrypt")}>
        <StepCard index={1} title="Decrypt a file">
          <p>The output matches the file before encryption. It goes to the terminal, never to disk.</p>
          <CliBlock label="Decrypt it" command={sample.decryptCommand} />
          <p className="cli-warn" role="note">{DECRYPT_NOTE}</p>
          <Terminal label="Decrypted sample, made up values" lines={outputLines(sample.decrypted)} />
        </StepCard>
        <StepCard index={2} title="Edit in place">
          <p>Opens the decrypted file in your editor. On save it is encrypted again.</p>
          <CliBlock label="Edit it" command={EDIT_COMMAND} />
          <p className="cli-warn" role="note">{EDIT_NOTE}</p>
        </StepCard>
        <details className="identity">
          <summary>Show the demo identity</summary>
          <p>This key is public and only opens the sample above. Never publish a real identity.</p>
          <pre tabIndex={0} aria-label="Demo identity"><code>{sample.identity}</code></pre>
        </details>
      </div>

      <div {...panel("convert")}>
        <p className="cli-lede">Turns ExternalSecrets and stores into SyncedSecrets and sources. It prints what it could not convert, and <code>--strict</code> makes that an error.</p>
        <StepCard index={1} title="Convert the manifests">
          <CliBlock label="Convert" command={sample.convert.command} />
          <div className="file-pair">
            <Terminal label="legacy.yaml, ESO" lines={outputLines(sample.convert.input)} />
            <Terminal label="rotaseer.yaml" lines={outputLines(sample.convert.output)} />
          </div>
        </StepCard>
        {sample.convert.issues.length > 0 && (
          <StepCard index={2} title="Not converted">
            <ul className="blockers">{sample.convert.issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>
          </StepCard>
        )}
      </div>

      <div {...panel("remote")}>
        <p className="cli-lede">Reads the source from your current kube context and logs in to the provider with your own credentials. Neither command prints a value.</p>
        <StepCard index={1} title="List versions">
          <p><code>get-versions</code> lists versions and dates.</p>
          <CliBlock label="List versions" command={wrapCommand(REMOTE_COMMANDS[0])} />
        </StepCard>
        <StepCard index={2} title="Write a new version">
          <p><code>put</code> prints the new version id.</p>
          <CliBlock label="Write a new version" command={wrapCommand(REMOTE_COMMANDS[1])} />
          <p className="cli-warn" role="note">{PUT_NOTE}</p>
        </StepCard>
      </div>
    </div>
  );
}
