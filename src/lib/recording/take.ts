import type { Block } from "./input";
import type { TakeTiming } from "./timing";

export type Take = TakeTiming & {
  sampleRate: number;
  samples: Float32Array;
  semitones: number;
  // Older local takes predate playback gain and device-specific fine tuning.
  volumeDb?: number;
  calibrationKey?: string;
};

export const peakSize = 256;
export function appendPeaks(peaks: number[], samples: Float32Array) {
  for (let i = 0; i < samples.length; i += peakSize) {
    let amplitude = 0;
    for (let j = i; j < Math.min(samples.length, i + peakSize); j++) {
      amplitude = Math.max(amplitude, Math.abs(samples[j]));
    }
    peaks.push(amplitude);
  }
  return peaks;
}

// Keep sample positions even if a device temporarily supplies no frames.
export function collectSamples(blocks: Block[], startFrame: number, endFrame: number) {
  const samples = new Float32Array(Math.max(0, endFrame - startFrame));
  for (const block of blocks) {
    const offset = block.frame - startFrame;
    if (offset >= samples.length || offset + block.samples.length <= 0) continue;
    samples.set(block.samples.subarray(Math.max(0, -offset), samples.length - offset), Math.max(0, offset));
  }
  return samples;
}

export function takeWav({ samples, sampleRate }: Take) {
  const bytes = samples.length * 2;
  const data = new DataView(new ArrayBuffer(44 + bytes));
  const tag = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) data.setUint8(offset + i, value.charCodeAt(i));
  };
  const uint = (offset: number, value: number) => data.setUint32(offset, value, true);
  tag(0, "RIFF");
  uint(4, 36 + bytes);
  tag(8, "WAVEfmt ");
  uint(16, 16);
  data.setUint16(20, 1, true);
  data.setUint16(22, 1, true);
  uint(24, sampleRate);
  uint(28, sampleRate * 2);
  data.setUint16(32, 2, true);
  data.setUint16(34, 16, true);
  tag(36, "data");
  uint(40, bytes);
  for (let i = 0; i < samples.length; i++) {
    const x = Math.min(1, Math.max(-1, samples[i]));
    data.setInt16(44 + 2 * i, Math.round(x * (x < 0 ? 32768 : 32767)), true);
  }
  return new Blob([data.buffer], { type: "audio/wav" });
}
