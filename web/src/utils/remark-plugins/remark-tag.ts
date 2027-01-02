import type { Root, Text } from "mdast";
import type { Node as UnistNode, Parent } from "unist";
import { findTagMatches } from "../../../../shared/tag-grammar";
import type { TagNode, TagNodeData } from "@/types/markdown";

// Keep this allowlist aligned with upstream markdown/extensions/tag.go.
// Links, code, images, and extension nodes remain opaque.
const ELIGIBLE_LITERAL_CONTAINERS = new Set([
  "root",
  "paragraph",
  "heading",
  "emphasis",
  "strong",
  "delete",
  "blockquote",
  "list",
  "listItem",
  "table",
  "tableRow",
  "tableCell",
]);

const VOID_HTML_ELEMENTS = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input", "link",
  "meta", "param", "source", "track", "wbr",
]);

function isParentNode(node: UnistNode): node is Parent {
  return "children" in node && Array.isArray((node as Parent).children);
}

function createTagNode(tagValue: string): TagNode {
  const data: TagNodeData = {
    hName: "span",
    hProperties: { className: "tag", "data-tag": tagValue },
    hChildren: [{ type: "text", value: `#${tagValue}` }],
  };
  return { type: "tagNode", value: tagValue, data };
}

function splitTagsFromText(value: string): UnistNode[] {
  const matches = findTagMatches(value);
  if (matches.length === 0) return [{ type: "text", value }];

  const nodes: UnistNode[] = [];
  let cursor = 0;
  for (const match of matches) {
    if (match.from > cursor) nodes.push({ type: "text", value: value.slice(cursor, match.from) });
    nodes.push(createTagNode(match.value) as unknown as UnistNode);
    cursor = match.to;
  }
  if (cursor < value.length) nodes.push({ type: "text", value: value.slice(cursor) });
  return nodes;
}

/** Find the end of an HTML tag token without treating a quoted > as the end. */
function findHtmlTagEnd(value: string, start: number): number {
  let quote = "";
  for (let index = start + 1; index < value.length; index += 1) {
    const character = value[index];
    if (quote) {
      if (character === quote) quote = "";
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (character === ">") {
      return index;
    }
  }
  return -1;
}

/**
 * MDAST represents inline HTML delimiters as sibling html nodes, with raw
 * contents sometimes represented by ordinary text nodes between them. Track
 * open elements so those text nodes are not treated as Markdown text.
 */
function updateRawHtmlStack(value: string, stack: string[]): void {
  let cursor = 0;
  while (cursor < value.length) {
    const start = value.indexOf("<", cursor);
    if (start < 0) return;

    if (value.startsWith("<!--", start)) {
      const end = value.indexOf("-->", start + 4);
      cursor = end < 0 ? value.length : end + 3;
      continue;
    }
    if (value.startsWith("<![CDATA[", start)) {
      const end = value.indexOf("]]>", start + 9);
      cursor = end < 0 ? value.length : end + 3;
      continue;
    }

    const next = value[start + 1];
    if (next === "!" || next === "?") {
      const end = findHtmlTagEnd(value, start);
      cursor = end < 0 ? value.length : end + 1;
      continue;
    }

    let nameStart = start + 1;
    const closing = value[nameStart] === "/";
    if (closing) nameStart += 1;
    if (!/[A-Za-z]/.test(value[nameStart] ?? "")) {
      cursor = start + 1;
      continue;
    }

    let nameEnd = nameStart + 1;
    while (/[A-Za-z0-9:-]/.test(value[nameEnd] ?? "")) nameEnd += 1;
    const tagName = value.slice(nameStart, nameEnd).toLowerCase();
    const end = findHtmlTagEnd(value, start);
    if (end < 0) return;

    if (closing) {
      const stackIndex = stack.lastIndexOf(tagName);
      if (stackIndex >= 0) stack.splice(stackIndex);
    } else {
      const selfClosing = /\/\s*>$/.test(value.slice(start, end + 1));
      if (!selfClosing && !VOID_HTML_ELEMENTS.has(tagName)) stack.push(tagName);
    }
    cursor = end + 1;
  }
}

/**
 * Walk the MDAST tree after remark-gfm has resolved inline / block structure.
 * Adjacent text nodes are combined only when they share an eligible parent,
 * matching the upstream Goldmark AST transform.
 */
function transformEligibleText(
  parent: Parent,
  ancestors: readonly string[],
  inheritedRawHtmlStack: readonly string[] = [],
): void {
  const originalChildren = parent.children;
  const nextChildren: UnistNode[] = [];
  const rawHtmlStack = [...inheritedRawHtmlStack];
  let index = 0;

  while (index < originalChildren.length) {
    const child = originalChildren[index];

    if (child.type === "html") {
      const htmlValue = (child as UnistNode & { value?: unknown }).value;
      if (typeof htmlValue === "string") updateRawHtmlStack(htmlValue, rawHtmlStack);
      nextChildren.push(child);
      index += 1;
      continue;
    }

    if (
      child.type === "text" &&
      rawHtmlStack.length === 0 &&
      ancestors.every((type) => ELIGIBLE_LITERAL_CONTAINERS.has(type))
    ) {
      const textRun: Text[] = [child as Text];
      let value = (child as Text).value;
      index += 1;

      while (index < originalChildren.length && originalChildren[index].type === "text") {
        const nextText = originalChildren[index] as Text;
        textRun.push(nextText);
        value += nextText.value;
        index += 1;
      }

      const matches = findTagMatches(value);
      if (matches.length === 0) nextChildren.push(...textRun);
      else nextChildren.push(...splitTagsFromText(value));
      continue;
    }

    if (isParentNode(child)) {
      transformEligibleText(child, [...ancestors, child.type], rawHtmlStack);
    }
    nextChildren.push(child);
    index += 1;
  }

  parent.children = nextChildren;
}

export const remarkTag = () => (tree: Root) => {
  transformEligibleText(tree, [tree.type]);
};
