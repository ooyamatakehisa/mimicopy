import type { BeatPoint } from "./beats";

export type WaveformPeak = {
  min: number;
  max: number;
};

export const waveformZoomLevels = [
  1, 2, 4, 8, 12, 16, 20, 24, 28, 32, 40, 48, 56, 64, 80, 96, 112, 128
] as const;

export type WaveformZoom = (typeof waveformZoomLevels)[number];
export type WaveformZoomDirection = "in" | "out";
export const minWaveformZoom = waveformZoomLevels[0];
export const maxWaveformZoom = waveformZoomLevels[waveformZoomLevels.length - 1];

export type WaveformRange = {
  end: number;
  start: number;
};

export const defaultWaveformZoom: WaveformZoom = 1;

export function clampWaveformZoom(zoom: number) {
  const safeZoom = Number.isFinite(zoom) ? zoom : defaultWaveformZoom;

  return Math.min(maxWaveformZoom, Math.max(minWaveformZoom, safeZoom));
}

export function scaleWaveformZoom(currentZoom: number, scale: number) {
  const safeCurrentZoom = clampWaveformZoom(currentZoom);

  if (!Number.isFinite(scale) || scale <= 0) {
    return safeCurrentZoom;
  }

  return clampWaveformZoom(safeCurrentZoom * scale);
}

export function formatWaveformZoom(zoom: number) {
  return `${Number(clampWaveformZoom(zoom).toFixed(2))}x`;
}

type PeakSource = {
  duration: number;
  length: number;
  numberOfChannels: number;
  getChannelData(channel: number): Float32Array;
};

export function buildWaveformPeaks(
  source: PeakSource,
  sampleCount = 1_200 * maxWaveformZoom
): WaveformPeak[] {
  if (source.length === 0 || source.numberOfChannels === 0) return [];

  const peakCount = Math.min(source.length, Math.max(1, Math.floor(sampleCount)));
  const channels = Array.from(
    { length: source.numberOfChannels },
    (_, channel) => source.getChannelData(channel)
  );
  const peaks: WaveformPeak[] = [];

  for (let peakIndex = 0; peakIndex < peakCount; peakIndex += 1) {
    // Proportional boundaries keep the grid aligned through the final sample.
    const start = Math.floor((peakIndex * source.length) / peakCount);
    const end = Math.floor(((peakIndex + 1) * source.length) / peakCount);
    let min = 1;
    let max = -1;

    for (const data of channels) {
      for (let index = start; index < end; index += 1) {
        const value = data[index] ?? 0;
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
    }

    peaks.push({
      max: Number.isFinite(max) ? max : 0,
      min: Number.isFinite(min) ? min : 0
    });
  }

  return peaks;
}

export function aggregateVisibleWaveformPeaks({
  columnCount,
  duration,
  peaks,
  range
}: {
  columnCount: number;
  duration: number;
  peaks: WaveformPeak[];
  range: WaveformRange;
}) {
  const safeColumnCount = Math.max(1, Math.floor(columnCount));
  const safeDuration = Number.isFinite(duration) ? Math.max(0, duration) : 0;
  const visibleDuration = range.end - range.start;

  if (peaks.length === 0 || safeDuration <= 0 || visibleDuration <= 0) {
    return [];
  }

  const startRatio = Math.min(Math.max(0, range.start / safeDuration), 1);
  const endRatio = Math.min(Math.max(startRatio, range.end / safeDuration), 1);
  const startPeak = startRatio * peaks.length;
  const endPeak = Math.max(startPeak + 1, endRatio * peaks.length);
  const peakSpan = endPeak - startPeak;

  return Array.from({ length: safeColumnCount }, (_, columnIndex) => {
    const columnStart = startPeak + (peakSpan * columnIndex) / safeColumnCount;
    const columnEnd =
      startPeak + (peakSpan * (columnIndex + 1)) / safeColumnCount;
    const startIndex = Math.min(
      peaks.length - 1,
      Math.max(0, Math.floor(columnStart))
    );
    const endIndex = Math.min(
      peaks.length,
      Math.max(startIndex + 1, Math.ceil(columnEnd))
    );
    let min = 1;
    let max = -1;

    for (let peakIndex = startIndex; peakIndex < endIndex; peakIndex += 1) {
      const peak = peaks[peakIndex];

      min = Math.min(min, peak.min);
      max = Math.max(max, peak.max);
    }

    return {
      max: Number.isFinite(max) ? max : 0,
      min: Number.isFinite(min) ? min : 0
    };
  });
}

export function nextWaveformZoom(
  currentZoom: number,
  direction: WaveformZoomDirection
): WaveformZoom {
  const safeCurrentZoom = clampWaveformZoom(currentZoom);

  if (direction === "in") {
    return (
      waveformZoomLevels.find((zoom) => zoom > safeCurrentZoom) ??
      maxWaveformZoom
    );
  }

  for (let index = waveformZoomLevels.length - 1; index >= 0; index -= 1) {
    const zoom = waveformZoomLevels[index];

    if (zoom < safeCurrentZoom) {
      return zoom;
    }
  }

  return minWaveformZoom;
}

export function getWaveformRange(
  duration: number,
  zoom: number,
  viewportStart: number
): WaveformRange {
  const safeDuration = Number.isFinite(duration) ? Math.max(0, duration) : 0;

  if (safeDuration === 0) {
    return { end: 0, start: 0 };
  }

  const safeZoom = clampWaveformZoom(zoom);
  const visibleDuration = safeDuration / safeZoom;
  const maxStart = Math.max(0, safeDuration - visibleDuration);
  const safeStart = Number.isFinite(viewportStart) ? viewportStart : 0;
  const start = Math.min(Math.max(0, safeStart), maxStart);

  return {
    end: Math.min(safeDuration, start + visibleDuration),
    start
  };
}

export function centerWaveformRange(
  time: number,
  duration: number,
  zoom: number
) {
  const safeDuration = Number.isFinite(duration) ? Math.max(0, duration) : 0;
  const safeZoom = clampWaveformZoom(zoom);
  const visibleDuration = safeDuration / safeZoom;

  return getWaveformRange(
    safeDuration,
    safeZoom,
    time - visibleDuration / 2
  ).start;
}

/** A positive fraction moves the viewport toward the end, without seeking. */
export function panWaveformRange(duration: number, zoom: number, viewportStart: number, fraction: number) {
  const range = getWaveformRange(duration, zoom, viewportStart);
  if (!Number.isFinite(fraction)) return range.start;
  return getWaveformRange(duration, zoom,
    range.start + (range.end - range.start) * fraction).start;
}

export function keepTimeInWaveformRange(
  time: number,
  duration: number,
  zoom: number,
  viewportStart: number
) {
  const range = getWaveformRange(duration, zoom, viewportStart);
  const visibleDuration = range.end - range.start;

  if (visibleDuration <= 0 || zoom <= 1) {
    return 0;
  }

  const padding = visibleDuration * 0.18;

  if (time < range.start + padding) {
    return getWaveformRange(duration, zoom, time - padding).start;
  }

  if (time > range.end - padding) {
    return getWaveformRange(duration, zoom, time + padding - visibleDuration)
      .start;
  }

  return range.start;
}

export function timeToWaveformPercent(time: number, range: WaveformRange) {
  const visibleDuration = range.end - range.start;

  if (visibleDuration <= 0) {
    return 0;
  }

  return Math.min(
    100,
    Math.max(0, ((time - range.start) / visibleDuration) * 100)
  );
}

export function getWaveformBeatLines(
  beats: readonly BeatPoint[],
  range: WaveformRange,
  width: number
) {
  const lines: { x: number; isDownbeat: boolean; compact: boolean }[] = [];
  if (width < 1 || range.end <= range.start) return lines;

  const pixelsPerSecond = width / (range.end - range.start);
  let lastX = -Infinity;
  for (const [index, beat] of beats.entries()) {
    if (beat.time < range.start || beat.time > range.end) continue;

    // Use neighboring beats even across viewport edges so panning keeps the
    // same grid. When beats crowd together, give bar lines priority.
    const before = beats[index - 1]?.time ?? -Infinity;
    const after = beats[index + 1]?.time ?? Infinity;
    const spacing = Math.min(beat.time - before, after - beat.time) * pixelsPerSecond;
    const compact = spacing < 9;
    if (compact && !beat.isDownbeat) continue;

    const x = Math.min(width - 1, Math.round((beat.time - range.start) * pixelsPerSecond));
    if (x - lastX < 6) continue;
    lines.push({ x, isDownbeat: beat.isDownbeat, compact });
    lastX = x;
  }
  return lines;
}

export function waveformPercentToTime(
  percent: number,
  range: WaveformRange,
  duration: number
) {
  const safePercent = Math.min(Math.max(0, percent), 1);
  const visibleDuration = range.end - range.start;

  if (visibleDuration <= 0) {
    return 0;
  }

  return Math.min(
    Math.max(0, range.start + visibleDuration * safePercent),
    Math.max(0, duration)
  );
}
