import { describe, expect, it } from "vitest";
import { extractDraftTags, isValidSuggestionTag, toCandidateTags } from "@/components/MemoEditor/aiTagSuggestions";

describe("AI tag suggestion helpers", () => {
  it("extracts Unicode, nested and symbol tags from Markdown", () => {
    expect(extractDraftTags("Reading #读书 and #技术/自建 #C++ #a&b")).toEqual([
      "读书",
      "技术/自建",
      "C++",
      "a&b",
    ]);
  });

  it("ignores hashtags inside fenced and inline code", () => {
    const markdown = [
      "Keep #visible.",
      "`#inline-code`",
      "```ts",
      "const example = '#fenced-code';",
      "```",
      "Then #another-tag.",
    ].join("\n");
    expect(extractDraftTags(markdown)).toEqual(["visible", "another-tag"]);
  });

  it("deduplicates existing tags and ignores invalid boundaries", () => {
    expect(extractDraftTags("##not-a-tag #valid #valid and #with space")).toEqual(["valid", "with"]);
    expect(isValidSuggestionTag("技术/自建")).toBe(true);
    expect(isValidSuggestionTag("")).toBe(false);
    expect(isValidSuggestionTag("contains space")).toBe(false);
    expect(isValidSuggestionTag("#leading-hash")).toBe(false);
    expect(isValidSuggestionTag("a".repeat(101))).toBe(false);
  });

  it("orders candidate tags by usage, validates them and applies upstream limits", () => {
    const counts = Object.fromEntries([
      ["frequent", 12],
      ["older", 2],
      ["invalid tag", 100],
      ["unicode/路径", 8],
      ["x".repeat(90), 1],
    ]);
    expect(toCandidateTags(counts)).toEqual(["frequent", "unicode/路径", "older"]);
  });

  it("caps candidate lists at 64 entries", () => {
    const counts = Object.fromEntries(Array.from({ length: 80 }, (_, index) => [`tag-${index}`, 100 - index]));
    expect(toCandidateTags(counts)).toHaveLength(64);
    expect(toCandidateTags(counts)[0]).toBe("tag-0");
  });
});
