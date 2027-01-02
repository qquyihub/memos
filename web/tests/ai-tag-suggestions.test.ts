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

  it("ignores hashtags inside fenced, tilde-fenced and multiline inline code", () => {
    const markdown = [
      "Keep #visible.",
      "`#inline-code`",
      "``#multiline",
      "inline-code``",
      "```ts",
      "const example = '#fenced-code';",
      "```",
      "~~~md",
      "#tilde-fenced-code",
      "~~~",
      "    #indented-code",
      "\\t#tab-indented-code",
      "Then #another-tag.",
    ].join("\n");
    expect(extractDraftTags(markdown)).toEqual(["visible", "another-tag"]);
  });

  it("deduplicates existing tags and ignores invalid boundaries", () => {
    expect(extractDraftTags("##not-a-tag #valid #valid and #with space")).toEqual(["not-a-tag", "valid", "with"]);
    expect(isValidSuggestionTag("技术/自建")).toBe(true);
    expect(isValidSuggestionTag("")).toBe(false);
    expect(isValidSuggestionTag("contains space")).toBe(false);
    expect(isValidSuggestionTag("#leading-hash")).toBe(false);
    expect(isValidSuggestionTag("a".repeat(257))).toBe(false);
  });

  it("orders candidate tags by usage, validates them and applies upstream limits", () => {
    const counts = Object.fromEntries([
      ["frequent", 12],
      ["older", 2],
      ["invalid tag", 100],
      ["unicode/路径", 8],
      ["汉".repeat(90), 1],
    ]);
    expect(toCandidateTags(counts)).toEqual(["frequent", "unicode/路径", "older"]);
  });

  it("accepts Unicode 17 emoji sequences and upstream extension characters", () => {
    expect(isValidSuggestionTag("C++")).toBe(true);
    expect(isValidSuggestionTag("a&b")).toBe(true);
    expect(isValidSuggestionTag("技术/自建")).toBe(true);
    expect(isValidSuggestionTag("don't")).toBe(true);
    expect(isValidSuggestionTag("👩‍💻")).toBe(true);
    expect(isValidSuggestionTag("🏳️‍🌈")).toBe(true);
    expect(isValidSuggestionTag("1️⃣")).toBe(true);
    expect(isValidSuggestionTag("🏴\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}")).toBe(true);
    expect(isValidSuggestionTag("👩‍")).toBe(false);
    expect(isValidSuggestionTag("not/a valid tag/")).toBe(false);
  });

  it("uses Emoji 17 tag matches when extracting draft tags", () => {
    expect(extractDraftTags("Emoji #👩‍💻 #🏳️‍🌈 #1️⃣ and nested #项目/读书")).toEqual([
      "👩‍💻",
      "🏳️‍🌈",
      "1️⃣",
      "项目/读书",
    ]);
  });

  it("enforces the upstream 256-byte tag value limit", () => {
    expect(isValidSuggestionTag("a".repeat(256))).toBe(true);
    expect(isValidSuggestionTag("a".repeat(257))).toBe(false);
    expect(isValidSuggestionTag("汉".repeat(86))).toBe(false);
  });

  it("caps candidate lists at 64 entries", () => {
    const counts = Object.fromEntries(Array.from({ length: 80 }, (_, index) => [`tag-${index}`, 100 - index]));
    expect(toCandidateTags(counts)).toHaveLength(64);
    expect(toCandidateTags(counts)[0]).toBe("tag-0");
  });
});
