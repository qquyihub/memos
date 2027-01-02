import { useEffect, useRef, useState } from "react";
import { AudioRecorderPanel } from "@/components/MemoEditor/components/AudioRecorderPanel";
import { useAudioRecorder } from "@/components/MemoEditor/hooks/useAudioRecorder";
import { transcriptionService } from "@/components/MemoEditor/services/transcriptionService";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useTranslate } from "@/utils/i18n";
import PlaygroundSource from "./PlaygroundSource";

type Result = { status: "pending" } | { status: "done"; text: string } | { status: "failed"; message: string };
type RecorderStatus = "idle" | "requesting_permission" | "recording" | "error" | "unsupported";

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
  const [recorderStatus, setRecorderStatus] = useState<RecorderStatus>("idle");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [recorderError, setRecorderError] = useState<string>();
  const [fromRecording, setFromRecording] = useState(false);
  const pending = result?.status === "pending";

  const transcribe = async (file: File, recorded: boolean) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setFromRecording(recorded);
    setResult({ status: "pending" });
    try {
      const text = await transcriptionService.transcribeFile(file, undefined, controller.signal);
      if (!controller.signal.aborted) setResult({ status: "done", text: text.trim() });
    } catch (error) {
      if (!controller.signal.aborted) {
        setResult({
          status: "failed",
          message: error instanceof Error ? error.message : t("setting.ai.playground-error"),
        });
      }
    } finally {
      if (request.current === controller) request.current = undefined;
    }
  };

  const recorder = useAudioRecorder({
    setAudioRecorderSupport: () => undefined,
    setAudioRecorderPermission: () => undefined,
    setAudioRecorderStatus: setRecorderStatus,
    setAudioRecorderElapsed: setElapsedSeconds,
    setAudioRecorderError: setRecorderError,
    onRecordingComplete: (localFile, mode) => {
      if (mode === "transcribe") void transcribe(localFile.file, true);
    },
    onRecordingEmpty: () => setResult({ status: "failed", message: t("setting.ai.empty-recording") }),
  });

  const showRecorder = recorderStatus === "requesting_permission" ||
    recorderStatus === "recording" ||
    (pending && fromRecording);
  const busy = pending || recorderStatus === "requesting_permission" || recorderStatus === "recording";

  useEffect(() => {
    if (open) return;
    request.current?.abort();
    request.current = undefined;
    recorder.resetRecording();
    setResult(undefined);
    setFromRecording(false);
  }, [open]);

  useEffect(() => () => {
    request.current?.abort();
    recorder.resetRecording();
  }, []);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{t("setting.ai.try-transcription-title")}</DialogTitle>
          <DialogDescription>{t("setting.ai.try-transcription-description")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="min-h-36 whitespace-pre-wrap break-words rounded-lg border border-border p-3 text-sm" role="status" aria-busy={busy}>
            {(!result || pending) && <span className="text-muted-foreground">{t("setting.ai.transcript-empty")}</span>}
            {result?.status === "failed" && <span className="text-destructive">{result.message}</span>}
            {result?.status === "done" && (result.text || t("setting.ai.no-transcript"))}
            {recorderStatus === "error" && recorderError && <span className="text-destructive">{recorderError}</span>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {showRecorder ? (
              <AudioRecorderPanel
                audioRecorder={{ status: recorderStatus, elapsedSeconds }}
                mediaStream={recorder.recordingStream}
                onStop={() => recorder.stopRecording("transcribe")}
                onCancel={() => {
                  recorder.resetRecording();
                  setFromRecording(false);
                }}
                isTranscribing={pending}
              />
            ) : (
              <>
                {recorderStatus !== "unsupported" && (
                  <Button
                    disabled={busy}
                    onClick={() => {
                      setResult(undefined);
                      setRecorderError(undefined);
                      setFromRecording(true);
                      void recorder.startRecording();
                    }}
                  >
                    {t("setting.ai.record")}
                  </Button>
                )}
                <Button variant="outline" disabled={busy} onClick={() => fileInputRef.current?.click()}>
                  {t("setting.ai.upload-audio")}
                </Button>
              </>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void transcribe(file, false);
              }}
            />
          </div>
          <p className="text-xs text-muted-foreground">{t("setting.ai.audio-formats")}</p>
          <PlaygroundSource source={source} unsaved={unsaved} />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{t("common.close")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default TranscriptionPlayground;
