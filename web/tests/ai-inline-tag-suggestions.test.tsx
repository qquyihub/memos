import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AIInlineTagSuggestions from "@/components/MemoEditor/AIInlineTagSuggestions";

const labels = {
  title: "Suggested tags",
  loading: "Generating tag suggestions...",
  error: "Could not generate tag suggestions.",
  limited: "Rate limit reached.",
  empty: "No relevant tags were suggested.",
  retry: "Try again",
};

describe("AIInlineTagSuggestions", () => {
  it("shows individual chips and hides tags already present in the draft", () => {
    const onAccept = vi.fn();
    render(
      <AIInlineTagSuggestions
        content="Existing memo #already-used"
        state={{ status: "ready", tags: ["already-used", "project", "reading"] }}
        onAccept={onAccept}
        onRetry={vi.fn()}
        labels={labels}
      />,
    );

    expect(screen.queryByRole("button", { name: "Add #already-used" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add #project" }));
    expect(onAccept).toHaveBeenCalledOnce();
    expect(onAccept).toHaveBeenCalledWith("project");
  });

  it("shows loading and rate-limit states without exposing retry for a hard limit", () => {
    const { rerender } = render(
      <AIInlineTagSuggestions content="Draft" state={{ status: "loading" }} onAccept={vi.fn()} onRetry={vi.fn()} labels={labels} />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(labels.loading);
    rerender(
      <AIInlineTagSuggestions content="Draft" state={{ status: "limited" }} onAccept={vi.fn()} onRetry={vi.fn()} labels={labels} />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(labels.limited);
    expect(screen.queryByRole("button", { name: labels.retry })).toBeNull();
  });

  it("offers retry after an error and after an empty result becomes stale", () => {
    const onRetry = vi.fn();
    const { rerender } = render(
      <AIInlineTagSuggestions content="Draft" state={{ status: "error" }} onAccept={vi.fn()} onRetry={onRetry} labels={labels} />,
    );
    fireEvent.click(screen.getByRole("button", { name: labels.retry }));
    expect(onRetry).toHaveBeenCalledOnce();

    rerender(
      <AIInlineTagSuggestions
        content="Updated draft"
        state={{ status: "ready", tags: [], stale: true }}
        onAccept={vi.fn()}
        onRetry={onRetry}
        labels={labels}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(labels.empty);
    fireEvent.click(screen.getByRole("button", { name: labels.retry }));
    expect(onRetry).toHaveBeenCalledTimes(2);
  });
});
