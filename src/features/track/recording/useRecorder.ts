import { useEffect, useMemo, useRef, useState } from "react";
import { connectInput, inputFailure, type Block } from "../../../lib/recording/input";
import { calibrate, record, type RecordingPhase, type Session, type Trace } from "../../../lib/recording/session";
import { calibrationKey, loadTake, readCalibration, saveTake, writeCalibration, type Calibration } from "../../../lib/recording/storage";
import { clampTakeDb } from "../../../lib/recording/volume";
import { appendPeaks, type Take } from "../../../lib/recording/take";
import type { PlaybackState } from "../usePlaybackState";
import { useTakePlayback } from "./useTakePlayback";

type Phase = RecordingPhase | "idle" | "measuring";
type Mic = Calibration & { key: string; id: string; devices: MediaDeviceInfo[] };

export function useRecorder(trackId: string, context: AudioContext | null, playback: PlaybackState, semitones: number, sourceStart: number) {
  const [open, setOpen] = useState(false);
  const [mic, setMic] = useState<Mic | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [take, setTake] = useState<Take | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [error, setError] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [remaining, setRemaining] = useState(0);
  const [muted, setMuted] = useState(false);
  const [live, setLive] = useState<Trace | null>(null);
  const input = useRef<AbortController | null>(null);
  const level = useRef(0);
  const session = useRef<Session | null>(null);
  const busy = phase !== "idle";
  const playing = playback.isPlaying || playback.isPlayPending;
  const { togglePlayback, seekTo, audioRef, playbackError } = playback;
  const compatible = !take || (take.rate === playback.playbackRate && take.semitones === semitones);
  useTakePlayback(context, playback, take, open && !busy && !muted && compatible);

  const samples = open ? take?.samples : undefined;
  const peaks = useMemo(() => samples ? appendPeaks([], samples) : [], [samples]);
  const trace = live ?? (!busy && take ? { timing: take, sampleRate: take.sampleRate, peaks } : null);

  useEffect(() => {
    let active = true;
    void loadTake(trackId).then(value => {
      if (active) setTake(value);
    }).catch(() => {
      if (active) setStorageError(true);
    }).finally(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, [trackId]);

  function persist(value: Take | null, metadataOnly = false) {
    setTake(value);
    void saveTake(trackId, value, metadataOnly && !storageError).then(() => setStorageError(false)).catch(() => setStorageError(true));
  }

  function clearSession() {
    session.current?.cancel();
    session.current = null;
    setLive(null);
    setPhase("idle");
  }

  function disconnect() {
    input.current?.abort();
    input.current = null;
    level.current = 0;
    setMic(null);
    setConnecting(false);
    clearSession();
  }

  useEffect(() => {
    setMic(null);
    setConnecting(false);
    setPhase("idle");
    setLive(null);
    return () => {
      session.current?.cancel();
      session.current = null;
      input.current?.abort();
      input.current = null;
    };
  }, [context]);

  async function connect(id = "") {
    if (!context) return;
    disconnect();
    setError("");
    setConnecting(true);
    const controller = new AbortController();
    const { signal } = controller;
    input.current = controller;
    let lastInput = performance.now();
    const interrupt = () => {
      if (signal.aborted) return;
      if (session.current?.finish && !audioRef.current?.paused) togglePlayback();
      disconnect();
      setError("入力が途切れました。接続を確認してマイクを再開してください。");
    };
    try {
      const track = await connectInput(context, id, signal, (block: Block) => {
        lastInput = performance.now();
        for (const x of block.samples) level.current = Math.max(level.current, Math.abs(x));
        session.current?.receive(block);
      }, interrupt);
      const devices = await navigator.mediaDevices.enumerateDevices();
      if (signal.aborted) return;
      const key = calibrationKey(track, devices, context.sampleRate);
      const calibration = readCalibration(key, calibrationKey(track, devices, context.sampleRate, true));
      if (calibration.latencyMs !== null) writeCalibration(key, calibration);
      setMic({ key, ...calibration, id: track.getSettings().deviceId ?? id,
        devices: devices.filter(d => d.kind === "audioinput") });
      setConnecting(false);
      lastInput = performance.now();
      const watchdog = window.setInterval(() => {
        if (performance.now() - lastInput > 3000) interrupt();
      }, 1000);
      signal.addEventListener("abort", () => clearInterval(watchdog), { once: true });
      navigator.mediaDevices.addEventListener("devicechange", () => {
        void navigator.mediaDevices.enumerateDevices().then(next => {
          if (signal.aborted) return;
          const inputs = next.filter(device => device.kind === "audioinput");
          const activeId = track.getSettings().deviceId;
          if ((activeId && !inputs.some(device => device.deviceId === activeId)) ||
              calibrationKey(track, next, context.sampleRate) !== key) {
            interrupt();
          } else {
            setMic(current => current && { ...current, devices: inputs });
          }
        }).catch(interrupt);
      }, { signal });
      window.addEventListener("pagehide", disconnect, { signal });
    } catch (reason) {
      if (signal.aborted) return;
      disconnect();
      setError(inputFailure(reason));
    }
  }

  function remember(key: string, calibration: Calibration) {
    setMic(current => current?.key === key ? { ...current, ...calibration } : current);
    if (!writeCalibration(key, calibration)) setError("ブラウザに補正値を保存できませんでした。");
  }

  function measure() {
    if (!mic || !context || busy || playing) return;
    setError("");
    setPhase("measuring");
    session.current = calibrate(context, ms => {
      clearSession();
      if (ms === null) {
        setError("テスト音を安定して検出できません。出力をマイクに近づけ、再測定してください。");
        return;
      }
      remember(mic.key, { latencyMs: ms, adjustmentMs: 0 });
    });
  }

  function start(count: number, bpm: number) {
    const audio = audioRef.current;
    if (!audio || !context || !mic || busy || playing || !loaded || playback.isPreparing) return;
    if (take && !window.confirm("録音が完了すると、この曲の前のテイクを置き換えます。録り直しますか？")) return;
    setError("");
    // Store positions on the original media clock so changing the trim preserves alignment.
    const position = audio.ended || playback.currentTime >= playback.duration ? 0 : playback.currentTime;
    const start = sourceStart + position;
    session.current = record({
      audio, context, semitones, count, bpm, dsp: playback.audioProcessingRef.current?.latencySeconds ?? 0,
      timing: { start, rate: playback.playbackRate, latencyMs: mic.latencyMs, adjustmentMs: mic.adjustmentMs },
      play: togglePlayback,
      update(next, beats, waveform) {
        setPhase(next);
        setRemaining(beats);
        if (waveform) setLive(waveform);
      },
      done(result, message) {
        clearSession();
        if (message) setError(message);
        if (result) {
          persist({ ...result, calibrationKey: mic.key, volumeDb: 0 });
          setMuted(false);
          seekTo(position);
        }
      }
    });
  }

  function stop() {
    if (phase === "finishing") return;
    if (playing && session.current?.finish) togglePlayback();
    if (phase === "recording") session.current?.finish?.();
    else clearSession();
  }

  useEffect(() => {
    if (!session.current?.finish) return;
    if (playbackError) {
      session.current.cancel();
      session.current = null;
      setPhase("idle");
      setLive(null);
    } else if (phase === "recording" && !playing) session.current.finish();
  }, [phase, playing, playbackError]);

  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  return {
    sourceStart, open, toggle: () => {
      if (busy) return;
      if (open) disconnect();
      setOpen(!open);
      setError("");
    },
    connect, disconnect, mic, connecting, error, measure, start, stop,
    ready: loaded && !!context && !playback.isPreparing && !playing,
    busy, phase, remaining, trace, level, muted, setMuted, compatible, take, storageError,
    resetLatency: () => {
      if (mic) remember(mic.key, { latencyMs: null, adjustmentMs: 0 });
    },
    setVolume: (db: number) => {
      if (take) persist({ ...take, volumeDb: clampTakeDb(db) }, true);
    },
    discard: () => {
      if (phase !== "recording" || !window.confirm("今回の録音を破棄しますか？")) return;
      if (playing) togglePlayback();
      clearSession();
    },
    remove: () => { if (window.confirm("この曲の録音を削除しますか？")) persist(null); },
    adjust: (ms: number) => {
      if (!take) return;
      const adjustmentMs = Math.max(-500, Math.min(500, Math.round(ms)));
      const key = take.calibrationKey ?? mic?.key;
      persist({ ...take, calibrationKey: key, adjustmentMs }, true);
      if (key) {
        const latencyMs = mic?.key === key ? mic.latencyMs : readCalibration(key).latencyMs;
        remember(key, { latencyMs, adjustmentMs });
      }
    }
  };
}

export type Recorder = ReturnType<typeof useRecorder>;
