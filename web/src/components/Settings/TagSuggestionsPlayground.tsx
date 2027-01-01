import { useEffect, useRef, useState } from "react";
import { aiServiceClient } from "@/connect";
import { useTagCounts } from "@/hooks/useUserQueries";
import { useTranslate } from "@/utils/i18n";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import PlaygroundSource from "./PlaygroundSource";

type Result = { status: "pending" } | { status: "done"; tags: string[] } | { status: "failed"; message: string };

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  source: string;
  unsaved: boolean;
}

const TagSuggestionsPlayground = ({ open, onOpenChange, source, unsaved }: Props) => {
  const t = useTranslate();
  const [content, setContent] = useState("");
  const [result, setResult] = useState<Result>();
  const { data: counts = {} } = useTagCounts(true);
  const request = useRef<AbortController | undefined>(undefined);
  const pending = result?.status === "pending";

  useEffect(() => {
    if (open) return;
    request.current?.abort();
    setResult((current) => current?.status === "pending" ? undefined : current);
  }, [open]);

  useEffect(() => () => request.current?.abort(), []);

  const run = async () => {
    if (!content.trim() || pending) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setResult({ status: "pending" });
    const candidateTags = Object.entries(counts)
      .sort((a, b) => Number(b[1]) - Number(a[1]))
      .slice(0, 64)
      .map(([tag]) => tag);
    try {
      const response = await aiServiceClient.suggestTags(
        { content, candidateTags },
        { signal: controller.signal },
      );
      if (!controller.signal.aborted) setResult({ status: "done", tags: response.tags });
    } catch (error) {
      if (!controller.signal.aborted) {
        setResult({ status: "failed", message: error instanceof Error ? error.message : t("setting.ai.playground-error") });
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{t("setting.ai.try-tags-title")}</DialogTitle>
          <DialogDescription>{t("setting.ai.try-tags-description")}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void run();
          }}
        >
          <Textarea
            value={content}
            rows={5}
            maxLength={65536}
            placeholder={t("setting.ai.try-note-placeholder")}
            onChange={(event) => setContent(event.target.value)}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <PlaygroundSource source={source} unsaved={unsaved} />
            <Button type="submit" disabled={!content.trim() || pending} loading={pending}>
              {t("setting.ai.suggest-tags")}
            </Button>
          </div>
        </form>
        <div role="status" aria-busy={pending} className="min-h-20 rounded-lg border border-border p-3">
          {(!result || pending) && <p className="text-center text-sm text-muted-foreground">{t("setting.ai.suggested-tags-empty")}</p>}
          {result?.status === "failed" && <p className="text-sm text-destructive">{result.message}</p>}
          {result?.status === "done" && (
            result.tags.length ? (
              <div className="flex flex-wrap gap-2">
                {result.tags.map((tag) => <span key={tag} className="rounded-full bg-muted px-2.5 py-1 text-sm">#{tag}</span>)}
              </div>
            ) : <p className="text-sm text-muted-foreground">{t("setting.ai.no-tags-suggested")}</p>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{t("common.close")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default TagSuggestionsPlayground;
