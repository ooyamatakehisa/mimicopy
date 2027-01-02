import { useEffect, useMemo, useRef } from "react";
import { createTakeOutput } from "../../../lib/recording/volume";
import type { Take } from "../../../lib/recording/take";
import { renderTime, takeStart } from "../../../lib/recording/timing";
import type { PlaybackState } from "../usePlaybackState";

export function useTakePlayback(context: AudioContext | null, playback: PlaybackState, take: Take | null, enabled: boolean) {
  const { audioRef, isPlaying, playbackRate, audioProcessingRef } = playback;
  const output = useRef<ReturnType<typeof createTakeOutput> | null>(null);
  const start = take ? takeStart(take) : null;
  const rate = take?.rate;
  const volumeDb = take?.volumeDb ?? 0;
  const samples = enabled ? take?.samples : undefined;
  const sampleRate = take?.sampleRate;
  const buffer = useMemo(() => {
    if (!context || !samples || !sampleRate) return null;
    const result = context.createBuffer(1, samples.length, sampleRate);
    result.getChannelData(0).set(samples);
    return result;
  }, [context, samples, sampleRate]);

  useEffect(() => {
    if (!context || !buffer) return;
    const path = createTakeOutput(context);
    output.current = path;
    return () => {
      path.dispose();
      output.current = null;
    };
  }, [context, buffer]);

  // Moving the fader should never reschedule or copy the playing buffer.
  useEffect(() => {
    output.current?.setVolume(volumeDb);
  }, [context, buffer, volumeDb]);

  useEffect(() => {
    const path = output.current;
    const audio = audioRef.current;
    if (!enabled || !isPlaying || !context || !audio || !buffer || !path || start === null || playbackRate !== rate) return;
    const dsp = audioProcessingRef.current?.latencySeconds ?? 0;
    let source: AudioBufferSourceNode | undefined;
    let scheduledAt: number | undefined;
    const stop = () => {
      source?.stop();
      source?.disconnect();
      source = undefined;
      scheduledAt = undefined;
    };
    const sync = () => {
      if (audio.ended) return;
      if (audio.paused || audio.seeking || audio.readyState < 3) return stop();
      const now = context.currentTime;
      const when = renderTime(now, audio.currentTime, playbackRate, dsp, start);
      if (scheduledAt !== undefined && Math.abs(scheduledAt - when) < 0.04) return;
      stop();
      scheduledAt = when;
      if (now - when >= buffer.duration) return;
      source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(path.input);
      source.start(Math.max(now, when), Math.max(0, now - when));
    };
    sync();
    audio.addEventListener("playing", sync);
    audio.addEventListener("waiting", stop);
    audio.addEventListener("seeking", stop);
    const timer = window.setInterval(sync, 150);
    return () => {
      clearInterval(timer);
      audio.removeEventListener("playing", sync);
      audio.removeEventListener("waiting", stop);
      audio.removeEventListener("seeking", stop);
      stop();
    };
  }, [context, audioRef, audioProcessingRef, buffer, enabled, isPlaying, playbackRate, rate, start]);
}
