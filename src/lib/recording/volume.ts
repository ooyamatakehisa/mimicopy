export const minTakeDb = -40;
export const maxTakeDb = 40;

export function clampTakeDb(db: unknown) {
  return typeof db === "number" && Number.isFinite(db)
    ? Math.max(minTakeDb, Math.min(maxTakeDb, Math.round(db))) : 0;
}

export function takeGain(db: number) {
  return 10 ** (clampTakeDb(db) / 20);
}

// WaveShaper clamps its input to ±1. Leave enough room for the full boost,
// then restore the scale in the curve. No lookahead delay on the take.
const headroom = takeGain(maxTakeDb);
let curve: Float32Array<ArrayBuffer> | undefined;

export function limitTakePeak(sample: number) {
  const magnitude = Math.abs(sample);
  if (magnitude <= 0.8) return sample;
  return Math.sign(sample) * (0.8 + 0.2 * Math.tanh((magnitude - 0.8) / 0.2));
}

export function createTakeOutput(context: AudioContext) {
  const gain = context.createGain();
  const limiter = context.createWaveShaper();
  curve ??= Float32Array.from({ length: 65537 }, (_, i) =>
    limitTakePeak((i / 32768 - 1) * headroom));
  limiter.curve = curve;
  gain.connect(limiter).connect(context.destination);
  let initialized = false;
  return {
    input: gain,
    setVolume(db: number) {
      const level = takeGain(db) / headroom;
      if (!initialized) gain.gain.value = level;
      else gain.gain.setTargetAtTime(level, context.currentTime, 0.008);
      initialized = true;
    },
    dispose() {
      gain.disconnect();
      limiter.disconnect();
    }
  };
}
