import { findTagMatches, isCompleteTagValue } from "../../../../shared/tag-grammar";

const MAX_CANDIDATE_BYTES = 256;

export function isValidSuggestionTag(tag: string): boolean {
  const byteLength = new TextEncoder().encode(tag).byteLength;
  return byteLength > 0 && byteLength <= MAX_CANDIDATE_BYTES && isCompleteTagValue(tag);
}

/** Extract tags from Markdown text while excluding code spans and fenced code blocks. */
export function extractDraftTags(content: string): string[] {
  const source = content.replace(/```[\\s\\S]*?```/g, " ").replace(/`[^`\\n]*`/g, " ");
  return [...new Set(findTagMatches(source).map((match) => match.value))];
}

/** Candidate ordering and limits mirror the upstream 26.11.3 editor hook. */
export function toCandidateTags(counts: Record<string, number> | undefined): string[] {
  return Object.entries(counts ?? {})
    .sort(([, a], [, b]) => b - a)
    .map(([tag]) => tag)
    .filter(isValidSuggestionTag)
    .slice(0, 64);
}
