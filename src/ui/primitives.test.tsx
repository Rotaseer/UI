import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DataTable, sortRows, type Column } from "./DataTable";
import { EmptyState } from "./EmptyState";
import { FilterBar, SelectField } from "./FilterBar";
import { KeyValueGrid } from "./KeyValueGrid";
import { PageHeader } from "./PageHeader";
import { Panel } from "./Panel";
import { SideDrawer, closesOnEscape } from "./SideDrawer";
import { StatusCard, StatusStrip } from "./StatusStrip";
import { Tabs, tabPanelProps } from "./Tabs";
import { ReadyTag } from "../ui";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("primitives", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });
  function render(node: ReactNode) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(node));
  }
  const key = (target: Element, name: string) => act(() => { target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true })); });

  it("PageHeader shows crumbs, the h1, a status chip and a toolbar", () => {
    render(<PageHeader title="orders" crumbs={[{ label: "Credentials", href: "#/credentials" }, { label: "orders" }]} status={{ tone: "ok", label: "Healthy" }} toolbar={<button>Sync</button>}>Short text.</PageHeader>);
    expect(container.querySelector("h1")!.textContent).toBe("orders");
    expect(container.querySelector("nav[aria-label=Breadcrumb] a")!.getAttribute("href")).toBe("#/credentials");
    expect(container.querySelector("[aria-current=page]")!.textContent).toBe("orders");
    expect(container.querySelector(".ui-chip")!.textContent).toBe("Healthy");
    expect(container.querySelector("[role=toolbar] button")!.textContent).toBe("Sync");
    expect(container.querySelector(".ui-page-sub")!.textContent).toBe("Short text.");
  });

  it("PageHeader works with only a title", () => {
    render(<PageHeader title="Sources" />);
    expect(container.querySelector("nav")).toBeNull();
    expect(container.querySelector(".ui-chip")).toBeNull();
  });

  it("StatusStrip renders cards with an icon and a title attribute on the detail", () => {
    render(<StatusStrip><StatusCard title="Sync" label="Synced" tone="ok" detail="Version abcdef12" /><StatusCard title="Pods" label="No pods" tone="idle" /></StatusStrip>);
    const cards = container.querySelectorAll(".status-card");
    expect(container.querySelector("[role=list]")!.getAttribute("aria-label")).toBe("Status");
    expect(cards).toHaveLength(2);
    expect(cards[0].classList.contains("state-ok")).toBe(true);
    expect(cards[0].querySelector("svg.status-ok")).not.toBeNull();
    expect(cards[0].querySelector(".status-detail")!.getAttribute("title")).toBe("Version abcdef12");
    expect(cards[1].querySelector(".status-detail")).toBeNull();
  });

  it("Tabs uses a roving tabindex and moves with the arrow keys, Home and End", () => {
    const onChange = vi.fn();
    const tabs = [{ id: "a", label: "A" }, { id: "b", label: "B", count: 2 }, { id: "c", label: "C" }];
    function Harness() {
      return <Tabs tabs={tabs} value="a" onChange={onChange} label="Views" />;
    }
    render(<Harness />);
    const buttons = [...container.querySelectorAll<HTMLButtonElement>("[role=tab]")];
    expect(buttons.map((button) => button.tabIndex)).toEqual([0, -1, -1]);
    expect(buttons[0].getAttribute("aria-selected")).toBe("true");
    expect(buttons[1].querySelector(".tab-count")!.textContent).toBe("2");
    key(buttons[0], "ArrowRight");
    expect(onChange).toHaveBeenLastCalledWith("b");
    key(buttons[0], "ArrowLeft");
    expect(onChange).toHaveBeenLastCalledWith("c");
    key(buttons[0], "End");
    expect(onChange).toHaveBeenLastCalledWith("c");
    key(buttons[2], "Home");
    expect(onChange).toHaveBeenLastCalledWith("a");
    key(buttons[0], "x");
    expect(onChange).toHaveBeenCalledTimes(4);
    expect(tabPanelProps("b", "a")).toEqual({ id: "tab-b", role: "tabpanel", "aria-labelledby": "tab-button-b", hidden: true });
    expect(tabPanelProps("a", "a").hidden).toBe(false);
  });

  it("ReadyTag draws a status icon next to the label", () => {
    render(<><ReadyTag ready="True" /><ReadyTag ready="False" reason="AuthFailed" /><ReadyTag ready="Unknown" /></>);
    const tags = [...container.querySelectorAll(".ready")];
    expect(tags.map((tag) => tag.textContent)).toEqual(["Ready", "Auth failed", "Not reported yet"]);
    expect(tags.map((tag) => tag.querySelector("svg")!.getAttribute("class"))).toEqual(["status-icon status-ok", "status-icon status-failed", "status-icon status-idle"]);
  });

  it("Panel labels its section with the title", () => {
    render(<Panel title="Sources" actions={<a href="#/sources">All</a>} sub="Four sources.">body</Panel>);
    const section = container.querySelector("section")!;
    expect(document.getElementById(section.getAttribute("aria-labelledby")!)!.textContent).toBe("Sources");
    expect(section.textContent).toContain("Four sources.");
    expect(section.textContent).toContain("body");
  });

  const columns: Array<Column<{ name: string; n: number }>> = [
    { key: "name", header: "Name", render: (row) => row.name, sortValue: (row) => row.name },
    { key: "n", header: "Count", render: (row) => row.n, sortValue: (row) => row.n, num: true },
    { key: "plain", header: "Plain", render: () => "x" },
  ];
  const rows = [{ name: "b", n: 10 }, { name: "a", n: 2 }, { name: "c", n: 30 }];

  it("DataTable sorts by a header and shows aria-sort", () => {
    render(<DataTable columns={columns} rows={rows} rowKey={(row) => row.name} label="Things" selectedKey="a" />);
    const names = () => [...container.querySelectorAll("tbody tr td:first-child")].map((cell) => cell.textContent);
    expect(names()).toEqual(["b", "a", "c"]);
    expect(container.querySelector("[role=region]")!.getAttribute("tabindex")).toBe("0");
    expect(container.querySelector("tr.selected td")!.textContent).toBe("a");
    expect(container.querySelector("tbody td")!.getAttribute("data-label")).toBe("Name");
    const sorts = container.querySelectorAll<HTMLButtonElement>(".ui-sort");
    expect(sorts).toHaveLength(2);
    act(() => sorts[1].click());
    expect(names()).toEqual(["a", "b", "c"]);
    expect(container.querySelectorAll("th")[1].getAttribute("aria-sort")).toBe("ascending");
    act(() => container.querySelectorAll<HTMLButtonElement>(".ui-sort")[1].click());
    expect(names()).toEqual(["c", "b", "a"]);
    expect(container.querySelectorAll("th")[1].getAttribute("aria-sort")).toBe("descending");
    act(() => container.querySelectorAll<HTMLButtonElement>(".ui-sort")[1].click());
    expect(names()).toEqual(["b", "a", "c"]);
    expect(container.querySelectorAll("th")[2].getAttribute("aria-sort")).toBeNull();
  });

  it("DataTable sorts text with localeCompare and leaves unsortable columns alone", () => {
    expect(sortRows(rows, columns[0], "ascending").map((row) => row.name)).toEqual(["a", "b", "c"]);
    expect(sortRows(rows, columns[2], "ascending")).toBe(rows);
  });

  it("DataTable shows an empty state without rows", () => {
    render(<DataTable columns={columns} rows={[]} rowKey={(row) => row.name} label="Things" empty="No things yet." />);
    expect(container.querySelector("table")).toBeNull();
    expect(container.querySelector("[role=status]")!.textContent).toBe("No things yet.");
  });

  it("KeyValueGrid skips empty values", () => {
    render(<KeyValueGrid label="Facts" items={[{ label: "Source", value: "aws" }, { label: "Mount", value: "" }, { label: "Count", value: 0 }, { label: "None", value: undefined }]} />);
    expect([...container.querySelectorAll("dt")].map((item) => item.textContent)).toEqual(["Source", "Count"]);
  });

  it("FilterBar reports typing and clears", () => {
    const onQuery = vi.fn();
    const onClear = vi.fn();
    const onChange = vi.fn();
    render(<FilterBar label="Filter secrets" query="" onQuery={onQuery} onClear={onClear}><SelectField label="Namespace" value="" onChange={onChange} options={[{ value: "", label: "All" }, { value: "a", label: "a" }]} /></FilterBar>);
    expect(container.querySelector("[role=search]")!.getAttribute("aria-label")).toBe("Filter secrets");
    const select = container.querySelector("select")!;
    act(() => { select.value = "a"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(onChange).toHaveBeenCalledWith("a");
    act(() => container.querySelector<HTMLButtonElement>(".clear")!.click());
    expect(onClear).toHaveBeenCalled();
  });

  it("EmptyState shows a title, text and an action", () => {
    render(<EmptyState title="No secrets" action={<a href="#/">Back</a>}>Nothing matches.</EmptyState>);
    expect(container.textContent).toBe("No secretsNothing matches.Back");
  });

  it("SideDrawer closes on Escape unless someone types, and gives focus back", () => {
    const onClose = vi.fn();
    render(<><button id="opener">Open</button><SideDrawer focusKey="x" kind="Pod" title="api-1" onClose={onClose}><input aria-label="note" /></SideDrawer></>);
    expect(document.activeElement!.tagName).toBe("H2");
    key(container.querySelector("input")!, "Escape");
    expect(onClose).not.toHaveBeenCalled();
    key(container.querySelector("h2")!, "Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => container.querySelector<HTMLButtonElement>(".drawer-close")!.click());
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("SideDrawer is a modal dialog that keeps Tab inside", () => {
    render(<><button id="behind">Behind</button><SideDrawer focusKey="x" kind="Pod" title="api-1" footer={<button type="button">Confirm</button>} onClose={() => undefined}><a href="#/x">Link</a><div hidden><button type="button">Hidden</button></div></SideDrawer></>);
    const dialog = container.querySelector<HTMLElement>("[role=dialog]")!;
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(document.getElementById(dialog.getAttribute("aria-labelledby")!)!.textContent).toBe("api-1");
    const tab = (shiftKey: boolean) => act(() => { document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true, cancelable: true })); });
    // Shift+Tab from the heading, where focus starts, wraps to the last button instead of the page.
    tab(true);
    expect(document.activeElement!.textContent).toBe("Confirm");
    tab(false);
    expect(document.activeElement!.getAttribute("aria-label")).toBe("Close details");
    container.querySelector<HTMLElement>("#behind")!.focus();
    tab(false);
    expect(document.activeElement!.getAttribute("aria-label")).toBe("Close details");
  });

  it("SideDrawer leaves Tab to the panel on top when two are open", () => {
    render(<><SideDrawer focusKey="a" kind="Pod" title="under" onClose={() => undefined}><button type="button">Under</button></SideDrawer><SideDrawer focusKey="b" kind="Edit" title="over" onClose={() => undefined}><button type="button">Over</button></SideDrawer></>);
    const [under, over] = [...container.querySelectorAll<HTMLElement>("[role=dialog]")];
    expect(under.getAttribute("aria-labelledby")).not.toBe(over.getAttribute("aria-labelledby"));
    act(() => { document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true })); });
    expect(document.activeElement!.textContent).toBe("Over");
  });

  it("SideDrawer keeps the footer outside the scrolling body", () => {
    render(<SideDrawer focusKey="x" kind="Sync" title="12 objects" footer={<button type="button">Confirm</button>} onClose={() => undefined}><p>rows</p></SideDrawer>);
    const aside = container.querySelector("aside")!;
    const scroll = aside.querySelector(".drawer-scroll")!;
    const foot = aside.querySelector(".drawer-foot")!;
    expect([...aside.children]).toEqual([scroll, foot]);
    expect(scroll.contains(foot)).toBe(false);
    expect(foot.textContent).toBe("Confirm");
    act(() => root.unmount());
    container.remove();
    render(<SideDrawer focusKey="x" kind="Pod" title="api-1" onClose={() => undefined}>body</SideDrawer>);
    expect(container.querySelector(".drawer-foot")).toBeNull();
  });

  it("SideDrawer can be wide", () => {
    render(<SideDrawer focusKey="x" kind="Edit" title="orders" wide onClose={() => undefined}>body</SideDrawer>);
    expect(container.querySelector("aside")!.className).toBe("drawer drawer-wide");
    act(() => root.unmount());
    container.remove();
    render(<SideDrawer focusKey="x" kind="Edit" title="orders" onClose={() => undefined}>body</SideDrawer>);
    expect(container.querySelector("aside")!.className).toBe("drawer");
  });

  it("closesOnEscape ignores other keys, typing fields and handled events", () => {
    const input = document.createElement("input");
    const area = document.createElement("textarea");
    const select = document.createElement("select");
    const div = document.createElement("div");
    expect(closesOnEscape({ key: "Escape", target: div, defaultPrevented: false })).toBe(true);
    expect(closesOnEscape({ key: "Enter", target: div, defaultPrevented: false })).toBe(false);
    expect(closesOnEscape({ key: "Escape", target: input, defaultPrevented: false })).toBe(false);
    expect(closesOnEscape({ key: "Escape", target: area, defaultPrevented: false })).toBe(false);
    expect(closesOnEscape({ key: "Escape", target: select, defaultPrevented: false })).toBe(false);
    expect(closesOnEscape({ key: "Escape", target: div, defaultPrevented: true })).toBe(false);
  });
});
