import type { TermLine } from "../../ui";

export const CLI_DOCS_URL = "https://github.com/Rotaseer/CLI/blob/main/docs/cli.md";

// Splits a text block into terminal lines, dropping the trailing empty line.
export function outputLines(text: string, kind: TermLine["kind"] = "output"): TermLine[] {
  const lines = text.replace(/\n$/, "").split("\n");
  return lines.map((line) => ({ kind: line.startsWith("#") && kind === "output" ? "comment" : kind, text: line }));
}

// Breaks a long command after its flags so it fits a narrow screen, as a shell would accept it.
export function wrapCommand(command: string, width = 64): string {
  if (command.length <= width || command.includes("\n")) return command;
  const parts = command.split(/ (?=--?[a-z])/);
  const lines: string[] = [];
  for (const part of parts) {
    const last = lines[lines.length - 1];
    if (last !== undefined && last.length + part.length + 1 <= width) lines[lines.length - 1] = `${last} ${part}`;
    else lines.push(part);
  }
  return lines.join(" \\\n  ");
}

export interface CommandRow {
  command: string;
  does: string;
  server: "No";
  tab: string;
}

// Every command runs on your machine. Only get-versions and put reach a provider.
export const COMMAND_SUMMARY: CommandRow[] = [
  { command: "rotaseer keygen", does: "Makes an age key pair.", server: "No", tab: "encrypt" },
  { command: "rotaseer encrypt", does: "Encrypts the values of a file that match a regex.", server: "No", tab: "encrypt" },
  { command: "rotaseer decrypt", does: "Prints the decrypted file to the terminal.", server: "No", tab: "decrypt" },
  { command: "rotaseer edit", does: "Opens an encrypted file in your editor and encrypts it again on save.", server: "No", tab: "decrypt" },
  { command: "rotaseer convert eso", does: "Turns ESO manifests into Rotaseer manifests.", server: "No", tab: "convert" },
  { command: "rotaseer get-versions", does: "Lists the versions of a remote key.", server: "No", tab: "remote" },
  { command: "rotaseer put", does: "Writes a new version of a remote key.", server: "No", tab: "remote" },
];

export const CLI_TABS = [
  { id: "encrypt", label: "Encrypt" },
  { id: "decrypt", label: "Decrypt and edit" },
  { id: "convert", label: "Convert ESO" },
  { id: "remote", label: "Remote keys" },
];

export const INSTALL_COMMANDS = [
  "gh release download --repo Rotaseer/CLI --pattern '*_linux_amd64.tar.gz' --pattern checksums.txt",
  "go install github.com/Rotaseer/CLI/cmd/rotaseer@latest",
];

export const KEYGEN_COMMAND = "rotaseer keygen -o demo.agekey";

export const REMOTE_COMMANDS = [
  "rotaseer get-versions --source ClusterSecretSource/aws-prod prod/orders-db",
  "rotaseer put --source ClusterSecretSource/aws-prod -f new-value.json prod/orders-db",
];

export const EDIT_COMMAND = "rotaseer edit -i demo.agekey orders.yaml";

export const EXAMPLE_NOTE = "These commands use example names, like orders.yaml and prod/orders-db. Use your own.";

export const PUT_NOTE = "put sends a value to the provider, so only the CLI does it. The dashboard and the server never send or read a value.";

export const DECRYPT_NOTE = "Never in a browser. Decrypt runs on your machine with your own key, so the dashboard has no button for it.";

export const EDIT_NOTE = "Never in a browser. Edit opens the plain text in your editor, so it only runs in your terminal.";
