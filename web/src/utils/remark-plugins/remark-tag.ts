import type { Root, Text } from "mdast";
import type { Node as UnistNode, Parent } from "unist";
import { findTagMatches } from "../../../../shared/tag-grammar";
import type { TagNode, TagNodeData } from "@/types/markdown";

// Keep this allowlist aligned with upstream markdown/extensions/tag.go.
// In particular, links, code, raw HTML, images, and extension nodes are
// intentionally opaque: tags only come from eligible literal Markdown text.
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

function isParentNode(node: UnistNode): node is Parent {
  return "children" in node && Array.isArray((node as Parent).children);
}

function createTagNode(tagValue: string): TagNode {
  const data: TagNodeData = {
    hName: "span",
    hProperties: {
      className: "tag",
      "data-tag": tagValue,
    },
    hChildren: [{ type: "text", value: `#${tagValue}` }],
  };

  return {
    type: "tagNode",
    value: tagValue,
    data,
  };
}

/**
 * Convert one eligible literal text run into plain text and tag nodes using
 * the exact shared Unicode / Emoji 17 scanner used by the Worker.
 */
function splitTagsFromText(value: string): UnistNode[] {
  const matches = findTagMatches(value);
  if (matches.length === 0) {
    return [{ type: "text", value }];
  }

  const nodes: UnistNode[] = [];
  let cursor = 0;

  for (const match of matches) {
    if (match.from > cursor) {
      nodes.push({ type: "text", value: value.slice(cursor, match.from) });
    }
    nodes.push(createTagNode(match.value) as unknown as UnistNode);
    cursor = match.to;
  }

  if (cursor < value.length) {
    nodes.push({ type: "text", value: value.slice(cursor) });
  }
  return nodes;
}

/**
 * Walk the MDAST tree after remark-gfm has resolved inline / block structure.
 * Adjacent text nodes are considered as one literal run, but only when they
 * share an eligible parent. This mirrors upstream's Goldmark AST transformer.
 */
function transformEligibleText(parent: Parent, ancestors: readonly string[]): void {
  const originalChildren = parent.children;
  const nextChildren: UnistNode[] = [];
  let index = 0;

  while (index < originalChildren.length) {
    const child = originalChildren[index];

    if (child.type === "text" && ancestors.every((type) => ELIGIBLE_LITERAL_CONTAINERS.has(type))) {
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
      if (matches.length === 0) {
        // Retain the original nodes and their positional metadata when there
        // is no transformation to apply.
        nextChildren.push(...textRun);
      } else {
        nextChildren.push(...splitTagsFromText(value));
      }
      continue;
    }

    if (isParentNode(child)) {
      transformEligibleText(child, [...ancestors, child.type]);
    }
    nextChildren.push(child);
    index += 1;
  }

  parent.children = nextChildren;
}

export const remarkTag = () => {
  return (tree: Root) => {
    transformEligibleText(tree, [tree.type]);
  };
};
