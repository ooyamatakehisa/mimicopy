import type { BeatGrid } from "../beats";

export function tempoAt(grid: BeatGrid | null, time: number) {
  const beats = grid?.beats;
  if (!beats || beats.length < 2) return 120;
  const next = beats.findIndex(beat => beat.time > time);
  const i = next === -1 ? beats.length - 1 : Math.max(1, next);
  const bpm = 60 / (beats[i].time - beats[i - 1].time);
  return bpm >= 30 && bpm <= 300 ? Math.round(bpm * 10) / 10 : 120;
}

export type TakeTiming = {
  start: number;
  rate: number;
  latencyMs: number | null;
  adjustmentMs: number;
};

export function takeStart(timing: TakeTiming) {
  return timing.start + (timing.adjustmentMs - (timing.latencyMs ?? 0)) * timing.rate / 1000;
}

// Map the native transport onto the render clock before the audio reaches
// the hardware. The measured round trip excludes the pitch processor.
export function renderTime(contextTime: number, mediaTime: number, rate: number, dsp: number, target: number) {
  return contextTime + dsp + (target - mediaTime) / rate;
}

export const probeCount = 5;
export const probeSpacing = 0.6;

// Short windowed sweep with a sharp correlation maximum even after attenuation.
export function probeSignal(sampleRate: number) {
  const length = Math.round(sampleRate * 0.024);
  return Float32Array.from({ length }, (_, i) => {
    const t = i / sampleRate;
    return 0.18 * Math.sin(Math.PI * i / length) ** 2 *
      Math.sin(2 * Math.PI * t * (550 + 1700 * i / length));
  });
}

// Downsample the search to about 12 kHz. Only consider matches inside this
// probe's own window, and reject weak matches, silence and unstable delays.
export function measureLatency(samples: Float32Array, sampleRate: number) {
  const stride = Math.max(1, Math.floor(sampleRate / 12000));
  const signal = probeSignal(sampleRate).filter((_, i) => i % stride === 0);
  const energy = signal.reduce((sum, x) => sum + x * x, 0);
  const delays: number[] = [];
  for (let n = 0; n < probeCount; n++) {
    const start = Math.round(n * probeSpacing * sampleRate);
    let best = 0;
    let delay = 0;
    for (let offset = 0; offset < sampleRate * 0.5; offset += stride) {
      const from = start + offset;
      if (from + signal.length * stride > samples.length) break;
      let sum = 0;
      let power = 0;
      for (let j = 0; j < signal.length; j++) {
        const x = samples[from + j * stride];
        sum += x * signal[j];
        power += x * x;
      }
      if (power < signal.length * 1e-8) continue;
      const match = Math.abs(sum) / Math.sqrt(power * energy);
      if (match > best) {
        best = match;
        delay = offset * 1000 / sampleRate;
      }
    }
    if (best >= 0.32) delays.push(delay);
  }
  delays.sort((a, b) => a - b);
  const median = delays[Math.floor(delays.length / 2)];
  return delays.filter(ms => Math.abs(ms - median) <= 5).length >= 4 ? Math.round(median) : null;
}
