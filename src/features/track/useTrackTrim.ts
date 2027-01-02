import { useState } from "react";
import { fullTrack, readTrackTrim, trimRange, writeTrackTrim } from "../../lib/trim";
import type { WaveformRange } from "../../lib/waveform";

export function useTrackTrim(trackId: string, initialDuration: number) {
  const [saved, setSaved] = useState(() => readTrackTrim(trackId, initialDuration));
  const [draft, setDraft] = useState<WaveformRange | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editZoom, setEditZoom] = useState(1);

  function open(duration: number) {
    setEditZoom(1);
    setDraft(trimRange(saved, duration));
  }

  function apply(duration: number) {
    if (!draft) return;
    const next = { start: draft.start, end: draft.end >= duration ? null : draft.end };
    try {
      writeTrackTrim(trackId, next);
      setError(null);
    } catch {
      setError("トリミングを保存できませんでした。この画面でのみ反映されます。");
    }
    setSaved(next);
    setDraft(null);
  }

  return {
    active: draft ? fullTrack : saved,
    saved, draft, setDraft, open, apply, error, editZoom, setEditZoom
  };
}
