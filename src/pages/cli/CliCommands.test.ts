import { describe, expect, it } from "vitest";
import { CLI_TABS, COMMAND_SUMMARY, INSTALL_COMMANDS, PUT_NOTE, REMOTE_COMMANDS, outputLines, wrapCommand } from "./CliCommands";

describe("cli helpers", () => {
  it("splits output and marks comments", () => {
    expect(outputLines("# note\nkey: 1\n")).toEqual([{ kind: "comment", text: "# note" }, { kind: "output", text: "key: 1" }]);
    expect(outputLines("# a", "command")).toEqual([{ kind: "command", text: "# a" }]);
  });

  it("wraps long commands at flags only and keeps short ones", () => {
    expect(wrapCommand("rotaseer decrypt -i k f")).toBe("rotaseer decrypt -i k f");
    const long = INSTALL_COMMANDS[0];
    const wrapped = wrapCommand(long);
    expect(wrapped.split("\n").length).toBeGreaterThan(1);
    expect(wrapped.replace(/ \\\n {2}/g, " ")).toBe(long);
    expect(wrapCommand("a\nb")).toBe("a\nb");
  });
});

describe("cli command data", () => {
  it("lists every command once and none talks to the server", () => {
    const names = COMMAND_SUMMARY.map((row) => row.command);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain("rotaseer put");
    expect(COMMAND_SUMMARY.every((row) => row.server === "No")).toBe(true);
  });

  it("points every command at a real tab", () => {
    const ids = CLI_TABS.map((tab) => tab.id);
    expect(COMMAND_SUMMARY.every((row) => ids.includes(row.tab))).toBe(true);
  });

  it("has remote commands for get-versions and put, and a note about put", () => {
    expect(REMOTE_COMMANDS[0]).toContain("get-versions");
    expect(REMOTE_COMMANDS[1]).toContain("put");
    expect(PUT_NOTE).toContain("only the CLI");
  });
});
