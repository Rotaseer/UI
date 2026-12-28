import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { SessionContext, type Me } from "../../actions";
import { GuideButton } from "./GuideButton";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("GuideButton", () => {
  let container: HTMLDivElement;
  let root: Root;
  afterEach(() => { act(() => root.unmount()); container.remove(); });
  function show(me: Me, reason?: string) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<SessionContext.Provider value={me}><GuideButton label="Sync" command={"kubectl annotate a\nkubectl annotate b"} reason={reason} /></SessionContext.Provider>));
  }

  it("looks disabled, explains why, and opens the commands on click", () => {
    show({ actions: false, signedIn: false });
    const button = container.querySelector("button")!;
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.getAttribute("title")).toContain("Actions are off");
    expect(document.body.textContent).not.toContain("kubectl annotate a");
    act(() => button.click());
    expect(document.body.textContent).toContain("kubectl annotate a");
    expect(document.body.textContent).toContain("kubectl annotate b");
    act(() => button.click());
    expect(document.body.textContent).not.toContain("kubectl annotate a");
  });

  it("uses a custom reason in place of the mode reason", () => {
    show({ actions: true, signedIn: true, user: "dev", csrf: "c" }, "This one syncs through ESO.");
    expect(container.querySelector("button")!.getAttribute("title")).toContain("This one syncs through ESO.");
  });
});
