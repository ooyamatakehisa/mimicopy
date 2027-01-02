import { scheduleCount, scheduleMeasurement } from "./cues";
import type { Block } from "./input";
import { appendPeaks, collectSamples, type Take } from "./take";
import { measureLatency, probeCount, probeSpacing, renderTime, type TakeTiming } from "./timing";

export type Trace = { peaks: number[]; sampleRate: number; timing: TakeTiming };
export type RecordingPhase = "count" | "starting" | "recording" | "finishing";
export type Session = {
  receive(block: Block): void;
  cancel(): void;
  finish?(): void;
};

export function calibrate(context: AudioContext, done: (ms: number | null) => void): Session {
  const controller = new AbortController();
  const start = scheduleMeasurement(context, controller.signal);
  const from = Math.round(start * context.sampleRate);
  const to = from + Math.ceil(probeCount * probeSpacing * context.sampleRate);
  const blocks: Block[] = [];
  return {
    cancel: () => controller.abort(),
    receive(block) {
      blocks.push(block);
      if (block.frame + block.samples.length >= to) {
        done(measureLatency(collectSamples(blocks, from, to), context.sampleRate));
      }
    }
  };
}

type RecordOptions = {
  context: AudioContext;
  audio: HTMLAudioElement;
  timing: TakeTiming;
  semitones: number;
  dsp: number;
  count: number;
  bpm: number;
  play(): void;
  update(phase: RecordingPhase, beats: number, trace?: Trace): void;
  done(take: Take | null, error?: string): void;
};

export function record({ context, audio, timing, semitones, dsp, count, bpm, play, update, done }: RecordOptions): Session {
  const controller = new AbortController();
  const interval = 60 / bpm / timing.rate;
  const cue = count ? scheduleCount(context, count, interval, controller.signal) : context.currentTime;
  const sampleRate = context.sampleRate;
  const blocks: Block[] = [];
  const trace: Trace = { timing, sampleRate, peaks: [] };
  let firstFrame: number | null = null;
  let lastFrame = 0;
  let stopFrame: number | null = null;
  let launched = false;
  let remaining = count;
  update(count ? "count" : "starting", count);

  const launch = () => {
    if (controller.signal.aborted) return;
    if (context.currentTime < cue - dsp - 0.003) {
      timer = window.setTimeout(launch, Math.max(1, (cue - dsp - context.currentTime) * 1000));
      return;
    }
    launched = true;
    play();
  };
  let timer = window.setTimeout(launch, Math.max(0, (cue - dsp - context.currentTime) * 1000));
  const cancel = () => {
    clearTimeout(timer);
    controller.abort();
  };
  const finish = () => {
    if (firstFrame === null || lastFrame <= firstFrame) {
      done(null);
      return;
    }
    // Let delayed input arrive after the last audible backing sample.
    stopFrame ??= Math.round((context.currentTime + (timing.latencyMs ?? 0) / 1000) * sampleRate);
    update("finishing", 0);
  };
  return {
    cancel, finish,
    receive(block) {
      const now = context.currentTime;
      const beats = Math.max(0, Math.ceil((cue - now) / interval));
      if (beats !== remaining) {
        remaining = beats;
        update(beats ? "count" : "starting", beats);
      }
      if (!launched) return;
      blocks.push(block);
      lastFrame = block.frame + block.samples.length;
      if (firstFrame === null) {
        // play() and the 'play' event can precede actual media progression.
        // Anchor from the moving native clock, not from the button press.
        if (now > cue + 8) return done(null, "再生を開始できませんでした。");
        if (audio.currentTime <= timing.start || now < cue) return;
        firstFrame = Math.round(renderTime(now, audio.currentTime, timing.rate, dsp, timing.start) * sampleRate);
        trace.timing = { ...timing, start: timing.start + (blocks[0].frame - firstFrame) / sampleRate * timing.rate };
        for (const b of blocks) appendPeaks(trace.peaks, b.samples);
        update("recording", 0, trace);
      } else {
        appendPeaks(trace.peaks, block.samples);
      }
      if (stopFrame !== null && lastFrame >= stopFrame) {
        const samples = collectSamples(blocks, firstFrame, stopFrame);
        done(samples.length ? { ...timing, sampleRate, samples, semitones } : null);
      }
    }
  };
}
