import { TrackHeader } from "./TrackHeader";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Recorder } from "./recording/useRecorder";
import { Check, LoaderCircle, Mic, Pencil, X } from "lucide-react";
import { Button, IconButton } from "../../components/ui/Button";
import { TextInput } from "../../components/ui/TextInput";
import { updateTrackTitle } from "../../lib/api";
import { cacheTrack } from "../../lib/trackQueryCache";
import { formatTime } from "../../lib/playback";

/** Owns the track-name editing workflow; playback only supplies the time readout. */
export function TrackHeading({ recorder, trimming, title, trackId, currentTime, duration, message, onBack }: {
  recorder: Recorder;
  trimming: boolean;
  title: string;
  trackId: string;
  currentTime: number;
  duration: number;
  message: string | null;
  onBack: () => void;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: updateTrackTitle,
    onSuccess: (track) => { cacheTrack(queryClient, track); setDraft(null); }
  });
  const save = () => {
    const trimmed = draft?.trim();
    if (!trimmed) return;
    if (trimmed === title) setDraft(null);
    else mutation.mutate({ trackId, title: trimmed });
  };
  const status = mutation.isError
    ? mutation.error instanceof Error ? mutation.error.message : "表示名を保存できませんでした。"
    : mutation.isPending ? "曲名を保存中…"
    : message ?? (mutation.isSuccess ? `${mutation.data.title} に変更しました。` : null);

  return (
    <TrackHeader onBack={onBack} backDisabled={recorder.busy}>
      {draft === null ? (
        <>
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold text-ink sm:text-lg" title={title}>{title}</h1>
            <div className="mt-0.5 flex items-center gap-3 text-xs text-muted">
              <p className="shrink-0 font-mono tabular-nums" aria-label="再生時間">
                <span className="text-teal">{formatTime(currentTime)}</span> / {formatTime(duration)}
              </p>
              {status && <p className="truncate" role="status" title={status}>{status}</p>}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <Button aria-expanded={recorder.open} disabled={recorder.busy || trimming} onClick={recorder.toggle}
              className="min-w-0 gap-1 px-2 text-coral aria-expanded:border-coral/60 aria-expanded:bg-coral/10 sm:px-4">
              <Mic size={16} />録音{recorder.take && !recorder.open && <span className="size-1.5 rounded-full bg-coral" aria-label="保存済み" />}
            </Button>
            <IconButton className="size-11" data-event="editTitle" title="表示名を編集" onClick={() => { mutation.reset(); setDraft(title); }}><Pencil size={17} /></IconButton>
          </div>
        </>
      ) : (
        <form className="col-span-2 flex min-w-0 items-center gap-1" onSubmit={(event) => { event.preventDefault(); save(); }}>
          <TextInput autoFocus className="w-full rounded-lg text-base" aria-label={`${title} display name`}
            value={draft} maxLength={180} disabled={mutation.isPending}
            onChange={(event) => setDraft(event.target.value)} onFocus={(event) => event.currentTarget.select()}
            onKeyDown={(event) => { if (event.key === "Escape") { mutation.reset(); setDraft(null); } }} />
          <IconButton className="size-11" type="submit" title="表示名を保存" disabled={!draft.trim() || mutation.isPending}>
            {mutation.isPending ? <LoaderCircle size={17} className="animate-spin" /> : <Check size={17} />}
          </IconButton>
          <IconButton className="size-11" title="表示名の編集をキャンセル" disabled={mutation.isPending}
            onClick={() => { mutation.reset(); setDraft(null); }}><X size={17} /></IconButton>
        </form>
      )}
      {draft !== null && status ? <p className="col-span-3 mt-1 break-words px-1 text-sm text-muted" role={mutation.isError ? "alert" : "status"}>{status}</p> : null}
    </TrackHeader>
  );
}
