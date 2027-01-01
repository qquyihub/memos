import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AudioRecorderPanel } from "@/components/MemoEditor/components/AudioRecorderPanel";
import { useAudioRecorder } from "@/components/MemoEditor/hooks/useAudioRecorder";
import { transcriptionService } from "@/components/MemoEditor/services/transcriptionService";
import { useTranslate } from "@/utils/i18n";
import PlaygroundSource from "./PlaygroundSource";

type Result = { status: "pending" } | { status: "done"; text: string } | { status: "failed"; message: string };
type RecorderState = {
  support: boolean;
  permission: "unknown" | "granted" | "denied";
  status: "idle" | "requesting_permission" | "recording" | "error" | "unsupported";
  elapsedSeconds: number;
  error?: string;
};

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
  const [fromRecording, setFromRecording] = useState(false);
  const [recorderState, setRecorderState] = useState<RecorderState>({
    support: false,
    permission: "unknown",
    status: "idle",
    elapsedSeconds: 0,
  });
  const pending = result?.status === "pending";

  const transcribe = async (file: File, recorded = false) => {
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
        setResult({ status: "failed", message: error instanceof Error ? error.message : t("setting.ai.playground-error") });
      }
    }
  };

  const recorder = useAudioRecorder({
    setAudioRecorderSupport: (support) => setRecorderState((state) => ({ ...state, support })),
    setAudioRecorderPermission: (permission) => setRecorderState((state) => ({ ...state, permission })),
    setAudioRecorderStatus: (status) => setRecorderState((state) => ({ ...state, status })),
    setAudioRecorderElapsed: (elapsedSeconds) => setRecorderState((state) => ({ ...state, elapsedSeconds })),
    setAudioRecorderError: (error) => setRecorderState((state) => ({ ...state, error })),
    onRecordingComplete: (localFile) => void transcribe(localFile.file, true),
    onRecordingEmpty: () => setResult({ status: "failed", message: t("setting.ai.no-transcript") }),
  });

  const busy = pending || recorderState.status === "requesting_permission" || recorderState.status === "recording";
  const showRecorder = recorderState.status === "requesting_permission" ||
    recorderState.status === "recording" || (pending && fromRecording);

  useEffect(() => {
    if (open) return;
    request.current?.abort();
    recorder.resetRecording();
    setResult((current) => current?.status === "pending" ? undefined : current);
  // The recorder API is intentionally stable for this close transition.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => () => {
    request.current?.abort();
    recorder.resetRecording();
  // eslint-disable-next-line react-hooks/exhaustive-deps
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
            {showRecorder && <span className="text-muted-foreground">{t("setting.ai.transcript-empty")}</span>}
            {!showRecorder && (!result || pending) && <span className="text-muted-foreground">{t("setting.ai.transcript-empty")}</span>}
            {!showRecorder && result?.status === "failed" && <span className="text-destructive">{result.message}</span>}
            {!showRecorder && result?.status === "done" && (result.text || t("setting.ai.no-transcript"))}
          </div>
          {showRecorder ? (
            <AudioRecorderPanel
              audioRecorder={{ status: recorderState.status, elapsedSeconds: recorderState.elapsedSeconds }}
              mediaStream={recorder.recordingStream}
              onStop={() => recorder.stopRecording("transcribe")}
              onCancel={recorder.resetRecording}
              isTranscribing={pending}
            />
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {recorderState.status !== "unsupported" && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      setResult(undefined);
                      void recorder.startRecording();
                    }}
                  >
                    {t("setting.ai.record")}
                  </Button>
                )}
                <Button variant="outline" disabled={busy} onClick={() => fileInputRef.current?.click()}>
                  {t("setting.ai.upload-audio")}
                </Button>
              </div>
              <PlaygroundSource source={source} unsaved={unsaved} />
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
          )}
          {recorderState.error && <p className="text-xs text-destructive">{recorderState.error}</p>}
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
