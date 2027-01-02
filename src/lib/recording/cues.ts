import { probeCount, probeSignal, probeSpacing } from "./timing";

function schedule(context: AudioContext, samples: Float32Array, count: number, interval: number, signal: AbortSignal) {
  const buffer = context.createBuffer(1, samples.length, context.sampleRate);
  buffer.getChannelData(0).set(samples);
  const start = context.currentTime + 0.12;
  for (let i = 0; i < count; i++) {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.start(start + i * interval);
    signal.addEventListener("abort", () => source.stop(), { once: true });
  }
  return start;
}

export function scheduleMeasurement(context: AudioContext, signal: AbortSignal) {
  return schedule(context, probeSignal(context.sampleRate), probeCount, probeSpacing, signal);
}

export function scheduleCount(context: AudioContext, count: number, interval: number, signal: AbortSignal) {
  const click = Float32Array.from({ length: Math.round(context.sampleRate * 0.055) }, (_, i) => {
    const t = i / context.sampleRate;
    return 0.18 * Math.sin(2 * Math.PI * 1000 * t) * Math.exp(-100 * t);
  });
  return schedule(context, click, count, interval, signal) + count * interval;
}
