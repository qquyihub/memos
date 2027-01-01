import { describe, expect, it } from "vitest";
import { shouldPreserveNativeMemoContextMenu } from "@/components/MemoView/contextMenu";

describe("memo right-click handling", () => {
  it("keeps the browser context menu for selected text", () => {
    const paragraph = document.createElement("p");
    expect(shouldPreserveNativeMemoContextMenu(paragraph, "selected words")).toBe(true);
  });

  it.each(["a", "img", "video", "button", "input", "textarea", "[contenteditable='true']"])(
    "keeps the browser context menu for native interactive target %s",
    (selector) => {
      const target = document.createElement("div");
      const child = document.createElement(selector.startsWith("[") ? "div" : selector);
      if (selector.startsWith("[")) child.setAttribute("contenteditable", "true");
      target.append(child);
      expect(shouldPreserveNativeMemoContextMenu(child, "")).toBe(true);
    },
  );

  it("uses the memo action menu for ordinary card content", () => {
    const paragraph = document.createElement("p");
    expect(shouldPreserveNativeMemoContextMenu(paragraph, "")).toBe(false);
  });

  it("keeps native behavior for a marked custom-content target", () => {
    const target = document.createElement("div");
    target.setAttribute("data-native-context-menu", "");
    expect(shouldPreserveNativeMemoContextMenu(target, "")).toBe(true);
  });
});
