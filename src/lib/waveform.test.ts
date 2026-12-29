import { describe, expect, it } from "vitest";
import {
  aggregateVisibleWaveformPeaks,
  buildWaveformPeaks,
  centerWaveformRange,
  formatWaveformZoom,
  getWaveformBeatLines,
  getWaveformRange,
  keepTimeInWaveformRange,
  maxWaveformZoom,
  nextWaveformZoom,
  panWaveformRange,
  scaleWaveformZoom,
  timeToWaveformPercent,
  waveformPercentToTime
} from "./waveform";

describe("waveform beat grid", () => {
  const beats = Array.from({ length: 9 }, (_, index) => ({
    time: index / 2,
    position: (index % 4) + 1,
    isDownbeat: index % 4 === 0
  }));

  it("keeps each beat and highlights the bar start at practice zoom", () => {
    expect(getWaveformBeatLines(beats, { start: 1.5, end: 2.5 }, 100)).toEqual([
      { x: 0, isDownbeat: false, compact: false },
      { x: 50, isDownbeat: true, compact: false },
      { x: 99, isDownbeat: false, compact: false }
    ]);
  });

  it("keeps the detailed grid when beats are 12 pixels apart on a phone", () => {
    const lines = getWaveformBeatLines(beats, { start: 0, end: 12 }, 288);
    expect(lines).toHaveLength(beats.length);
    expect(lines.every((line) => !line.compact)).toBe(true);
  });

  it("prioritizes downbeats in the overview even when panned between beats", () => {
    expect(getWaveformBeatLines(beats, { start: 0.5, end: 4.5 }, 32)).toEqual([
      { x: 12, isDownbeat: true, compact: true },
      { x: 28, isDownbeat: true, compact: true }
    ]);
    expect(getWaveformBeatLines(beats, { start: 0, end: 4 }, 4)).toHaveLength(1);
  });
});

describe("waveform helpers", () => {
  it("pans by visible-width fractions and clamps at both ends", () => {
    expect(panWaveformRange(120, 4, 20, 0.5)).toBe(35);
    expect(panWaveformRange(120, 4, 20, -0.5)).toBe(5);
    expect(panWaveformRange(120, 4, 20, 10)).toBe(90);
    expect(panWaveformRange(120, 4, 20, -10)).toBe(0);
    expect(panWaveformRange(120, 1, 0, 1)).toBe(0);
    expect(panWaveformRange(0, 4, 0, 1)).toBe(0);
    expect(panWaveformRange(120, 4, 20, Number.NaN)).toBe(20);
  });

  it("summarizes audio samples into min/max peaks", () => {
    const peaks = buildWaveformPeaks(
      {
        duration: 1,
        getChannelData: () => new Float32Array([-1, 0.5, -0.25, 1]),
        length: 4,
        numberOfChannels: 1
      },
      2
    );

    expect(peaks).toEqual([
      { max: 0.5, min: -1 },
      { max: 1, min: -0.25 }
    ]);
  });

  it("preserves separate transients and the last sample at maximum zoom", () => {
    const left = new Float32Array(2 * 1_200 * maxWaveformZoom + 1);
    const right = new Float32Array(left.length);
    left[left.length - 5] = 0.75;
    right[right.length - 1] = -1;
    const peaks = buildWaveformPeaks({
      duration: maxWaveformZoom,
      length: left.length,
      numberOfChannels: 2,
      getChannelData: (channel) => channel === 0 ? left : right
    });

    expect(peaks).toHaveLength(153_600);
    const visible = aggregateVisibleWaveformPeaks({
      columnCount: 1_200,
      duration: maxWaveformZoom,
      peaks,
      range: getWaveformRange(maxWaveformZoom, maxWaveformZoom, maxWaveformZoom - 1)
    });
    expect(visible.slice(-2)).toEqual([
      { min: 0, max: 0.75 },
      { min: -1, max: 0 }
    ]);
  });

  it("uses each sample once when a clip is shorter than the peak budget", () => {
    const data = new Float32Array([-0.5, 1]);
    const source = {
      duration: 0.01,
      length: data.length,
      numberOfChannels: 1,
      getChannelData: () => data
    };
    expect(buildWaveformPeaks(source, 8)).toEqual([
      { min: -0.5, max: -0.5 },
      { min: 1, max: 1 }
    ]);
    expect(buildWaveformPeaks({ ...source, length: 0 }, 8)).toEqual([]);
  });

  it("aggregates dense peaks into the available full-range columns", () => {
    const peaks = [
      { max: 1, min: -1 },
      { max: 0.8, min: -0.8 },
      { max: 0, min: 0 },
      { max: 0, min: 0 }
    ];

    expect(
      aggregateVisibleWaveformPeaks({
        columnCount: 2,
        duration: 4,
        peaks,
        range: { end: 4, start: 0 }
      })
    ).toEqual([
      { max: 1, min: -1 },
      { max: 0, min: 0 }
    ]);
  });

  it("aggregates only the peaks inside a zoomed visible range", () => {
    const peaks = [
      { max: 0, min: 0 },
      { max: 0.3, min: -0.3 },
      { max: 1, min: -1 },
      { max: 0, min: 0 }
    ];

    expect(
      aggregateVisibleWaveformPeaks({
        columnCount: 2,
        duration: 4,
        peaks,
        range: { end: 4, start: 2 }
      })
    ).toEqual([
      { max: 1, min: -1 },
      { max: 0, min: 0 }
    ]);
  });

  it("steps through supported waveform zoom levels", () => {
    expect(nextWaveformZoom(1, "in")).toBe(2);
    expect(nextWaveformZoom(2, "in")).toBe(4);
    expect(nextWaveformZoom(8, "in")).toBe(12);
    expect(nextWaveformZoom(16, "in")).toBe(20);
    expect(nextWaveformZoom(28, "in")).toBe(32);
    expect(nextWaveformZoom(32, "in")).toBe(40);
    expect(nextWaveformZoom(40, "in")).toBe(48);
    expect(nextWaveformZoom(48, "in")).toBe(56);
    expect(nextWaveformZoom(56, "in")).toBe(64);
    expect(nextWaveformZoom(64, "in")).toBe(80);
    expect(nextWaveformZoom(80, "in")).toBe(96);
    expect(nextWaveformZoom(96, "in")).toBe(112);
    expect(nextWaveformZoom(112, "in")).toBe(128);
    expect(nextWaveformZoom(128, "in")).toBe(128);
    expect(nextWaveformZoom(128, "out")).toBe(112);
    expect(nextWaveformZoom(112, "out")).toBe(96);
    expect(nextWaveformZoom(96, "out")).toBe(80);
    expect(nextWaveformZoom(80, "out")).toBe(64);
    expect(nextWaveformZoom(64, "out")).toBe(56);
    expect(nextWaveformZoom(56, "out")).toBe(48);
    expect(nextWaveformZoom(48, "out")).toBe(40);
    expect(nextWaveformZoom(40, "out")).toBe(32);
    expect(nextWaveformZoom(24, "out")).toBe(20);
    expect(nextWaveformZoom(4, "out")).toBe(2);
    expect(nextWaveformZoom(1, "out")).toBe(1);
    expect(nextWaveformZoom(1.25, "in")).toBe(2);
    expect(nextWaveformZoom(1.25, "out")).toBe(1);
  });

  it("scales and formats continuous waveform zoom values", () => {
    expect(scaleWaveformZoom(2, 1.1)).toBeCloseTo(2.2);
    expect(scaleWaveformZoom(24, 2)).toBe(48);
    expect(scaleWaveformZoom(32, 2)).toBe(64);
    expect(scaleWaveformZoom(48, 2)).toBe(96);
    expect(scaleWaveformZoom(64, 2)).toBe(128);
    expect(scaleWaveformZoom(96, 2)).toBe(128);
    expect(scaleWaveformZoom(1.1, 0.5)).toBe(1);
    expect(formatWaveformZoom(2.234)).toBe("2.23x");
    expect(formatWaveformZoom(128)).toBe("128x");
  });

  it("calculates visible waveform ranges from duration and zoom", () => {
    expect(getWaveformRange(120, 1, 30)).toEqual({ end: 120, start: 0 });
    expect(getWaveformRange(120, 4, 50)).toEqual({ end: 80, start: 50 });
    expect(getWaveformRange(120, 4, 100)).toEqual({ end: 120, start: 90 });
    expect(centerWaveformRange(60, 120, 4)).toBe(45);
  });

  it("keeps the current time visible inside a zoomed range", () => {
    expect(keepTimeInWaveformRange(20, 120, 4, 45)).toBeCloseTo(14.6);
    expect(keepTimeInWaveformRange(110, 120, 4, 45)).toBeCloseTo(85.4);
    expect(keepTimeInWaveformRange(60, 120, 4, 45)).toBe(45);
  });

  it("converts between visible percentages and times", () => {
    const range = { end: 70, start: 40 };

    expect(timeToWaveformPercent(55, range)).toBe(50);
    expect(timeToWaveformPercent(100, range)).toBe(100);
    expect(waveformPercentToTime(0.5, range, 120)).toBe(55);
  });
});
