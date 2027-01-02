import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import remarkGfm from "remark-gfm";
import { describe, expect, it } from "vitest";
import { remarkTag } from "@/utils/remark-plugins/remark-tag";

const renderTaggedMarkdown = (content: string): string =>
  renderToStaticMarkup(
    <ReactMarkdown remarkPlugins={[remarkGfm, remarkTag]} rehypePlugins={[rehypeRaw]}>
      {content}
    </ReactMarkdown>,
  );

const extractRenderedTags = (html: string): string[] =>
  [...html.matchAll(/data-tag="([^"]+)"/g)].map((match) => match[1]);

describe("remarkTag Markdown AST parity", () => {
  it("recognizes tags in the upstream eligible block and inline containers", () => {
    const html = renderTaggedMarkdown([
      "# Heading #heading",
      "",
      "Paragraph #plain, *#emphasis*, **#strong**, and ~~#strike~~.",
      "",
      "> #blockquote",
      "",
      "- #list",
      "  - #nested-list",
      "",
      "| Header | Value |",
      "| --- | --- |",
      "| #table-cell | #second-cell |",
    ].join("\n"));

    expect(extractRenderedTags(html)).toEqual([
      "heading",
      "plain",
      "emphasis",
      "strong",
      "strike",
      "blockquote",
      "list",
      "nested-list",
      "table-cell",
      "second-cell",
    ]);
  });

  it("uses the shared Unicode and Emoji 17 tag grammar", () => {
    const html = renderTaggedMarkdown("#C++ #O’Brien #测试/計画/🚀 #family👨‍👩‍👧‍👦");
    expect(extractRenderedTags(html)).toEqual(["C++", "O’Brien", "测试/計画/🚀", "family👨‍👩‍👧‍👦"]);
  });

  it("does not turn link labels or destinations into tags", () => {
    const html = renderTaggedMarkdown("[#link-label](https://example.com/#link-destination) #outside");

    expect(extractRenderedTags(html)).toEqual(["outside"]);
    expect(html).toContain('href="https://example.com/#link-destination"');
    expect(html).toContain("#link-label");
  });

  it("does not turn inline, fenced, or indented code into tags", () => {
    const html = renderTaggedMarkdown([
      "Visible #visible and `#inline-code`.",
      "",
      "```text",
      "#fenced-code",
      "```",
      "",
      "    #indented-code",
    ].join("\n"));

    expect(extractRenderedTags(html)).toEqual(["visible"]);
    expect(html).toContain("#inline-code");
    expect(html).toContain("#fenced-code");
    expect(html).toContain("#indented-code");
  });

  it("does not turn inline HTML, HTML blocks, or comments into tags", () => {
    const html = renderTaggedMarkdown([
      "Before #before <span>#inline-html</span> after.",
      "",
      "<div>",
      "#html-block",
      "</div>",
      "",
      "<!-- #html-comment -->",
      "",
      "After #after.",
    ].join("\n"));

    expect(extractRenderedTags(html)).toEqual(["before", "after"]);
    expect(html).toContain("#inline-html");
    expect(html).toContain("#html-block");
    expect(html).not.toContain("#html-comment");
  });
});
