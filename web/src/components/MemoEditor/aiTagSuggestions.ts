const MAX_TAG_LENGTH = 100;
const MAX_CANDIDATE_BYTES = 256;

  return /[\p{L}\p{N}\p{S}]/u.test(char) || char === "_" || char === "-" || char === "/" || char === "&";
  return /[\\p{L}\\p{N}\\p{S}]/u.test(char) || char === "_" || char === "-" || char === "/" || char === "&";
}

export function isValidSuggestionTag(tag: string): boolean {
  const chars = [...tag];
  return chars.length > 0 && chars.length <= MAX_TAG_LENGTH && chars.every(isTagCharacter);
}

/** Match Worker tag scanning: ignore fenced and inline code before extracting tags. */
  const source = content.replace(/```[\s\S]*?```/g, " ").replace(/`[^`\n]*`/g, " ");
  const source = content.replace(/```[\\s\\S]*?```/g, " ").replace(/`[^`\\n]*`/g, " ");
  const chars = [...source];
  const tags = new Set<string>();
  for (let index = 0; index < chars.length; index++) {
    if (chars[index] !== "#" || (index > 0 && chars[index - 1] === "#") || !isTagCharacter(chars[index + 1] || "")) {
      continue;
    }
    let end = index + 1;
    while (end < chars.length && isTagCharacter(chars[end])) end++;
    const tag = chars.slice(index + 1, end).join("");
    if (isValidSuggestionTag(tag)) tags.add(tag);
    index = end - 1;
  }
  return [...tags];
}

/** Candidate ordering and limits mirror the upstream 26.11.3 editor hook. */
export function toCandidateTags(counts: Record<string, number> | undefined): string[] {
  const encoder = new TextEncoder();
  return Object.entries(counts ?? {})
    .sort(([, a], [, b]) => b - a)
    .map(([tag]) => tag)
    .filter((tag) => isValidSuggestionTag(tag) && encoder.encode(tag).byteLength <= MAX_CANDIDATE_BYTES)
    .slice(0, 64);
}
