import { formatTime, parseTimeInput } from "./playback";
import type { WaveformRange } from "./waveform";

// A null end follows the original end, including small decoder duration changes.
export type TrackTrim = { start: number; end: number | null };
export const fullTrack: TrackTrim = { start: 0, end: null };
export type TrimEdge = keyof TrackTrim;

export function trimRange(trim: TrackTrim, duration: number): WaveformRange {
  const end = Math.min(trim.end ?? duration, duration);
  return trim.start >= 0 && trim.start < end
    ? { start: trim.start, end }
    : { start: 0, end: duration };
}

export function formatTrimTime(time: number) {
  const tenths = Math.round(time * 10);
  return `${formatTime(tenths / 10)}.${tenths % 10}`;
}

export function parseTrimTime(text: string, duration: number) {
  if (!/^(?:\d+:){0,2}\d+(?:\.\d+)?$/.test(text.trim())) return null;
  const time = parseTimeInput(text, Infinity);
  return time !== null && time <= duration ? time : null;
}

export function moveTrimEdge(range: WaveformRange, edge: TrimEdge, time: number, duration: number) {
  const gap = Math.min(0.1, duration);
  return edge === "start"
    ? { ...range, start: Math.max(0, Math.min(time, range.end - gap)) }
    : { ...range, end: Math.min(duration, Math.max(time, range.start + gap)) };
}

function trimKey(trackId: string) {
  return `mimicopy:trim:${trackId}`;
}

export function readTrackTrim(trackId: string, duration: number): TrackTrim {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(trimKey(trackId)) ?? "null");
    if (value && typeof value === "object" && "start" in value && "end" in value &&
        typeof value.start === "number" && value.start >= 0 && value.start < duration &&
        (value.end === null || (typeof value.end === "number" && Number.isFinite(value.end) && value.end > value.start))) {
      return { start: value.start, end: value.end };
    }
  } catch {
    // Unavailable storage or invalid data should never prevent opening a track.
  }
  return fullTrack;
}

export function writeTrackTrim(trackId: string, trim: TrackTrim) {
  if (trim.start === 0 && trim.end === null) localStorage.removeItem(trimKey(trackId));
  else localStorage.setItem(trimKey(trackId), JSON.stringify(trim));
}
