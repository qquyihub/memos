import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { transcriptionService } from "@/components/MemoEditor/services/transcriptionService";
import { useTranslate } from "@/utils/i18n";
import PlaygroundSource from "./PlaygroundSource";

type Result = { status: "pending" } | { status: "done"; text: string } | { status: "failed"; message: string };

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  source: string;
  unsaved: boolean;
}

const TranscriptionPlayground = ({ open, onOpenChange, source, unsaved }: Props) => {
  const t = useTranslate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | undefined>(undefined);
  const [result, setResult] = useState<Result>();
  const pending = result?.status === "pending";

  useEffect(() => {
    if (open) return;
    request.current?.abort();
    setResult((current) => current?.status === "pending" ? undefined : current);
  }, [open]);

  useEffect(() => () => request.current?.abort(), []);

  const transcribe = async (file: File) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setResult({ status: "pending" });
    try {
      const text = await transcriptionService.transcribeFile(file, undefined, controller.signal);
      if (!controller.signal.aborted) setResult({ status: "done", text: text.trim() });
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
          <DialogTitle>{t("setting.ai.try-transcription-title")}</DialogTitle>
          <DialogDescription>{t("setting.ai.try-transcription-description")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="min-h-36 whitespace-pre-wrap break-words rounded-lg border border-border p-3 text-sm" role="status" aria-busy={pending}>
            {(!result || pending) && <span className="text-muted-foreground">{t("setting.ai.transcript-empty")}</span>}
            {result?.status === "failed" && <span className="text-destructive">{result.message}</span>}
            {result?.status === "done" && (result.text || t("setting.ai.no-transcript"))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <PlaygroundSource source={source} unsaved={unsaved} />
            <Button disabled={pending} onClick={() => fileInputRef.current?.click()}>
              {t("setting.ai.upload-audio")}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void transcribe(file);
              }}
            />
          </div>
          <p className="text-xs text-muted-foreground">{t("setting.ai.audio-formats")}</p>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{t("common.close")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default TranscriptionPlayground;
