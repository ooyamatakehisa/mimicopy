import { useEffect, useRef } from "react";
import type { PlaybackState } from "./usePlaybackState";

/** Key this component by media URL so a replacement gets its own source node. */
export function PlaybackAudio({
  mediaUrl, playback, ready, autoPlay = false, resumeOnMount = false, onAutoPlayConsumed, onPreviewWaiting
}: {
  mediaUrl: string;
  playback: PlaybackState;
  ready: boolean;
  autoPlay?: boolean;
  resumeOnMount?: boolean;
  onAutoPlayConsumed?: () => void;
  onPreviewWaiting?: (waiting: boolean) => void;
}) {
  const { audioRef, bindAudio, isPlaying, markPaused, markEnded, markPlaying, playbackRate,
    togglePlayback, reportMediaError, restoreMetadata, restoreSeeked, syncMediaDuration, syncMediaTime, syncPlaybackRate } = playback;

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const release = bindAudio(audio);
    return () => {
      release();
      // A paused, detached preview can otherwise keep fetching until the
      // whole job finishes, exhausting the browser's connection pool.
      if (!audio.isConnected && audio.src.endsWith("/preview.wav")) {
        audio.removeAttribute("src");
        audio.load();
      }
    };
  }, [audioRef, bindAudio]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    syncPlaybackRate(playbackRate);
    // All channel levels live in the audio graph; iOS ignores media.volume.
    audio.volume = 1;
  }, [audioRef, playbackRate, syncPlaybackRate]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !isPlaying) return;
    let frame = 0;
    const update = () => {
      syncMediaTime(audio.currentTime);
      frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, [audioRef, isPlaying, syncMediaTime]);

  // bindAudio resets playback state before the replacement graph is ready.
  const resume = useRef(resumeOnMount);
  const autoPlayStarted = useRef(false);
  useEffect(() => {
    if (!ready || (!autoPlay && !resume.current) || autoPlayStarted.current ||
        playback.audioProcessingRef.current?.element !== audioRef.current) return;
    autoPlayStarted.current = true;
    if (autoPlay) onAutoPlayConsumed?.();
    togglePlayback();
  }, [autoPlay, audioRef, onAutoPlayConsumed, playback.audioProcessingRef, ready, togglePlayback]);

  return (
    <audio
      ref={audioRef}
      aria-label="Original audio"
      preload="auto"
      src={mediaUrl}
      onDurationChange={(event) => syncMediaDuration(event.currentTarget.duration)}
      onLoadedMetadata={(event) => {
        syncMediaDuration(event.currentTarget.duration);
        restoreMetadata(event.currentTarget);
      }}
      onSeeked={(event) => restoreSeeked(event.currentTarget)}
      onEnded={markEnded}
      onError={() => reportMediaError("音源")}
      onWaiting={() => onPreviewWaiting?.(true)}
      onPlaying={() => onPreviewWaiting?.(false)}
      onPause={() => {
        onPreviewWaiting?.(false);
        markPaused();
      }}
      onPlay={markPlaying}
      onTimeUpdate={(event) => syncMediaTime(event.currentTarget.currentTime)}
    />
  );
}
