import { collectSamples, appendPeaks } from "./take";
import { measureLatency, probeSignal, probeSpacing, renderTime, takeStart, tempoAt } from "./timing";

describe("recording synchronization", () => {
  function loopback(rate: number, offsets: number[]) {
    const pcm = new Float32Array(rate * 3);
    const signal = probeSignal(rate).map(x => -0.03 * x);
    offsets.forEach((delay, n) => pcm.set(signal, Math.round((n * probeSpacing + delay / 1000) * rate)));
    return pcm;
  }

  it.each([44100, 48000])("finds an attenuated inverted sweep and rejects one outlier at %i Hz", rate => {
    expect(measureLatency(loopback(rate, [43, 42, 44, 43, 61]), rate)).toBe(43);
  });

  it("rejects silence, unstable delays and unrelated tones", () => {
    expect(measureLatency(new Float32Array(144000), 48000)).toBeNull();
    expect(measureLatency(loopback(48000, [10, 40, 60, 90, 130]), 48000)).toBeNull();
    expect(measureLatency(Float32Array.from({ length: 144000 }, (_, i) => Math.sin(i * 0.1)), 48000)).toBeNull();
  });

  it.each([0.25, 0.5, 0.75, 1])("maps each correction once at %ix", rate => {
    const timing = { start: 12, rate, latencyMs: 43, adjustmentMs: -7 };
    expect(takeStart(timing)).toBeCloseTo(12 - 0.05 * rate);
    expect(renderTime(7, 12 + rate, rate, 0.15, takeStart(timing))).toBeCloseTo(6.1);
  });

  it("supports negative starts, positive nudges and absent calibration", () => {
    expect(takeStart({ start: 0, rate: 1, latencyMs: null, adjustmentMs: -10 })).toBe(-0.01);
    expect(takeStart({ start: 0, rate: 1, latencyMs: 20, adjustmentMs: 30 })).toBe(0.01);
    expect(tempoAt(null, 0)).toBe(120);
  });

  it("trims partial frames and leaves gaps at their recorded time", () => {
    const samples = collectSamples([
      { frame: 6, samples: Float32Array.of(9, 1, 2) },
      { frame: 10, samples: Float32Array.of(-3, 9) }
    ], 7, 11);
    expect([...samples]).toEqual([1, 2, 0, -3]);
    expect(appendPeaks([], samples)).toEqual([3]);
  });
});
