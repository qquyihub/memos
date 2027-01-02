import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { extractDraftTags } from "./aiTagSuggestions";

export type AIInlineTagState =
  | { status: "loading" | "error" | "limited" }
  | { status: "ready"; tags: string[]; stale?: boolean };

interface Props {
  content: string;
  state?: AIInlineTagState;
  onAccept: (tag: string) => void;
  onRetry: () => void;
  labels: {
    title: string;
    loading: string;
    error: string;
    limited: string;
    empty: string;
    retry: string;
  };
}

export default function AIInlineTagSuggestions({ content, state, onAccept, onRetry, labels }: Props) {
  const existing = useMemo(() => new Set(extractDraftTags(content)), [content]);
  if (!state || !content.trim()) return null;

  if (state.status !== "ready") {
    const message = state.status === "loading" ? labels.loading : state.status === "limited" ? labels.limited : labels.error;
    return (
      <div className="flex w-full flex-wrap items-center gap-2 text-xs text-muted-foreground" role="status" aria-live="polite">
        <span>{message}</span>
        {state.status === "error" && <Button size="sm" variant="ghost" onClick={onRetry}>{labels.retry}</Button>}
      </div>
    );
  }

  const suggestions = state.tags.filter((tag) => !existing.has(tag));
  if (suggestions.length === 0) {
    if (state.tags.length > 0) return null;
    return (
      <div className="flex w-full flex-wrap items-center gap-2 text-xs text-muted-foreground" role="status" aria-live="polite">
        <span>{labels.empty}</span>
        {state.stale && <Button size="sm" variant="ghost" onClick={onRetry}>{labels.retry}</Button>}
      </div>
    );
  }

  return (
    <div className="flex w-full flex-wrap items-center gap-2" role="group" aria-label={labels.title}>
      <span className="text-xs text-muted-foreground">{labels.title}</span>
      {suggestions.map((tag) => (
        <button
          key={tag}
          type="button"
          className="inline-flex min-h-6 max-w-full items-center rounded-md border border-dashed border-muted-foreground/50 px-2 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={`Add #${tag}`}
          onClick={() => onAccept(tag)}
        >
          <span className="break-all">#{tag}</span>
        </button>
      ))}
    </div>
  );
}
