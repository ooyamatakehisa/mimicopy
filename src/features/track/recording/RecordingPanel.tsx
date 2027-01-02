import { useEffect, useRef, useState, type RefObject } from "react";
import { ChevronDown, Circle, Download, Mic, MicOff, RotateCcw, SlidersHorizontal, Square, Trash2, Volume2, VolumeX } from "lucide-react";
import { Button, IconButton } from "../../../components/ui/Button";
import type { BeatGrid } from "../../../lib/beats";
import { readCountIn } from "../../../lib/recording/storage";
import { maxTakeDb, minTakeDb } from "../../../lib/recording/volume";
import { formatTime } from "../../../lib/playback";
import { peakSize, takeWav, type Take } from "../../../lib/recording/take";
import type { Trace } from "../../../lib/recording/session";
import { takeStart, tempoAt } from "../../../lib/recording/timing";
import { timeToWaveformPercent, type WaveformRange } from "../../../lib/waveform";
import type { PlaybackState } from "../usePlaybackState";
import type { Recorder } from "./useRecorder";

function LevelMeter({ level }: { level: RefObject<number> }) {
  const [db, setDb] = useState(-60);
  useEffect(() => {
    const timer = window.setInterval(() => {
      const next = Math.min(0, Math.round(20 * Math.log10(Math.max(level.current, 0.001))));
      level.current = 0;
      setDb(previous => Math.max(previous - 4, next));
    }, 70);
    return () => clearInterval(timer);
  }, [level]);
  return (
    <div className="flex min-w-32 flex-1 items-center gap-2" role="meter" aria-label="入力レベル"
      aria-valuemin={-60} aria-valuemax={0} aria-valuenow={db} aria-valuetext={db + " dBFS"}>
      <div className="h-2 flex-1 overflow-hidden rounded-sm bg-line">
        <div className={db >= -1 ? "h-full bg-danger" : db >= -9 ? "h-full bg-coral" : "h-full bg-teal"}
          style={{ width: (db + 60) / 0.6 + "%" }} />
      </div>
      <span className="w-14 text-right font-mono text-xs">{db === -60 ? "−∞" : db} dB</span>
    </div>
  );
}

function RecordingWave({ trace, range, time }: { trace: Trace; range: WaveformRange; time: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { peaks, sampleRate, timing } = trace;
  const size = peaks.length;
  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext("2d");
    if (!element || !ctx) return;
    const draw = () => {
      const width = element.width = Math.max(1, Math.floor(element.clientWidth * devicePixelRatio));
      const height = element.height = Math.max(1, Math.floor(element.clientHeight * devicePixelRatio));
      const step = (range.end - range.start) / width;
      const period = peakSize / sampleRate * timing.rate;
      const start = takeStart(timing);
      ctx.fillStyle = "#ff8a6520";
      ctx.fillRect((start - range.start) / step, 0, size * period / step, height);
      ctx.fillStyle = "#ff8a65";
      for (let x = 0; x < width; x++) {
        const from = (range.start + step * x - start) / period;
        const end = Math.min(size, Math.ceil(from + step / period));
        let peak = 0;
        for (let i = Math.max(0, Math.floor(from)); i < end; i++) peak = Math.max(peak, peaks[i]);
        if (peak > 0) {
          const amplitude = Math.max(1, Math.sqrt(peak) * height / 2);
          ctx.fillRect(x, height / 2 - amplitude, 1, 2 * amplitude);
        }
      }
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(element);
    return () => observer.disconnect();
  }, [peaks, range, size, sampleRate, timing]);
  return (
    <div className="relative mx-2 mb-2 h-16 overflow-hidden rounded-lg border border-line bg-surface-soft">
      <canvas className="block size-full" ref={canvas} aria-label="録音波形" />
      {time >= range.start && time <= range.end && <div className="absolute inset-y-0 w-0.5 bg-white"
        style={{ left: timeToWaveformPercent(time, range) + "%" }} />}
    </div>
  );
}

function download(take: Take, title: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(takeWav(take));
  link.download = title + "-録音.wav";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

function signed(value: number) {
  return value > 0 ? "+" + value : String(value);
}

function TakeVolume({ recorder, take, playback }: {
  recorder: Recorder; take: Take; playback: PlaybackState;
}) {
  const db = take.volumeDb ?? 0;
  const position = Math.max(0, Math.min(playback.duration, take.start - recorder.sourceStart));
  return (
    <div className="flex min-w-0 items-center gap-2">
      <IconButton title="録音をミュート" aria-pressed={recorder.muted}
        variant={recorder.muted ? "accent" : "secondary"}
        onClick={() => recorder.setMuted(!recorder.muted)}>
        {recorder.muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
      </IconButton>
      <label className="flex min-w-0 flex-1 items-center gap-3 text-sm">
        <span className="shrink-0 max-sm:sr-only">録音の音量</span>
        <input type="range" aria-label="録音の音量" aria-valuetext={signed(db) + " dB"}
          className="h-11 min-w-0 flex-1 cursor-pointer accent-coral focus-visible:outline-2 focus-visible:outline-blue"
          min={minTakeDb} max={maxTakeDb} step={1} value={db}
          onChange={event => recorder.setVolume(event.currentTarget.valueAsNumber)} />
      </label>
      <Button size="sm" title="録音の音量を0 dBに戻す" className="w-16 border-transparent bg-transparent px-0 font-mono text-xs text-coral"
        onClick={() => recorder.setVolume(0)}>{signed(db)} dB</Button>
      <Button size="sm" title="録音開始位置へ" className="px-2 tabular-nums" onClick={() => playback.seekTo(position)}>
        {formatTime(position)} へ
      </Button>
    </div>
  );
}

function TakeOptions({ recorder, take, title }: { recorder: Recorder; take: Take; title: string }) {
  const offset = take.adjustmentMs - (take.latencyMs ?? 0);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-sm tabular-nums">録音位置 {signed(offset)} ms</span>
        <div className="flex items-center gap-1">
          {[-10, -1, 1, 10].map(delta => (
            <Button key={delta} size="sm" className="min-w-9 px-2 tabular-nums"
              disabled={Math.abs(take.adjustmentMs + delta) > 500}
              title={Math.abs(delta) + (delta < 0 ? " ms 早める" : " ms 遅らせる")}
              onClick={() => recorder.adjust(take.adjustmentMs + delta)}>
              {signed(delta)}
            </Button>
          ))}
          <IconButton title="手動補正をリセット" disabled={!take.adjustmentMs} onClick={() => recorder.adjust(0)}>
            <RotateCcw size={15} />
          </IconButton>
        </div>
      </div>
      <p className="text-xs text-muted">
        自動 {-(take.latencyMs ?? 0)} ms ・ 手動 {signed(take.adjustmentMs)} ms
        {take.calibrationKey || recorder.mic ? "。同じ機器での次の録音にも反映されます。" : "。以前の録音です。マイクをオンにして調整すると、次回も使えます。"}
      </p>
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2">
        <span className="mr-auto text-xs tabular-nums text-muted">{formatTime(take.samples.length / take.sampleRate)} · {take.rate}x</span>
        <Button size="sm" title="録音原音をWAVで保存" onClick={() => download(take, title)}><Download size={15} />WAV保存</Button>
        <IconButton variant="danger" title="録音を削除" onClick={recorder.remove}><Trash2 size={16} /></IconButton>
      </div>
    </>
  );
}

function InputOptions({ recorder: r }: { recorder: Recorder }) {
  const mic = r.mic;
  if (!mic) return null;
  const offset = mic.adjustmentMs - (mic.latencyMs ?? 0);
  return (
    <>
      <label className="flex min-w-0 items-center gap-3 text-sm">
        入力
        <select aria-label="入力デバイス" className="library-select min-w-0 flex-1 truncate"
          value={mic.id} onChange={event => void r.connect(event.target.value)}>
          {mic.devices.map((device, i) => <option key={device.deviceId} value={device.deviceId}>
            {device.label || "入力 " + (i + 1)}
          </option>)}
        </select>
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-sm tabular-nums">次の録音の補正 {mic.latencyMs === null && !mic.adjustmentMs ? "未測定" : signed(offset) + " ms"}</span>
        <div className="flex items-center gap-2">
          {(mic.latencyMs !== null || mic.adjustmentMs !== 0) && <Button size="sm" onClick={r.resetLatency}>補正を解除</Button>}
          <Button size="sm" disabled={!r.ready} onClick={r.measure}>遅延を測定</Button>
        </div>
      </div>
      <p className="text-xs leading-5 text-muted">小さな音量で出力をマイクに近づけてください。テスト音を5回鳴らし、次の録音の補正値を更新します。出力を変えたら再測定してください。</p>
    </>
  );
}

export function RecordingPanel({ recorder: r, grid, playback, range, title }: {
  recorder: Recorder; grid: BeatGrid | null; playback: PlaybackState; range: WaveformRange; title: string;
}) {
  const [count, setCount] = useState(readCountIn);
  const [tempo, setTempo] = useState("");
  const [settings, setSettings] = useState(false);
  const sourceTime = r.sourceStart + playback.currentTime;
  const autoTempo = tempoAt(grid, sourceTime);
  const bpm = tempo === "" ? autoTempo : Number(tempo);
  const invalidTempo = count.enabled && !(bpm >= 30 && bpm <= 300);
  const status = {
    count: `カウントイン　${r.remaining}`, starting: "再生準備中…", measuring: "テスト音を測定中…",
    recording: "録音中", finishing: "録音を処理中…", idle: ""
  }[r.phase];
  useEffect(() => {
    try { localStorage.setItem("mimicopy.countIn", JSON.stringify(count)); }
    catch { /* Keep the count usable without persistent storage. */ }
  }, [count]);
  return (
    <section aria-label="録音パネル" className="min-w-0 border-t border-line pt-2">
      {r.trace && <RecordingWave trace={r.trace} range={{ start: r.sourceStart + range.start, end: r.sourceStart + range.end }} time={sourceTime} />}
      <div className="grid min-w-0 gap-2 px-2 pb-2">
        {r.take && !r.busy && <TakeVolume recorder={r} take={r.take} playback={playback} />}
        {r.take && !r.busy && !r.compatible && <p className="text-xs text-coral">録音を聴くには速度を {r.take.rate}x、キーを {r.take.semitones} に戻してください。</p>}
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {!r.mic ? (
            <Button className="min-w-0 px-3" disabled={!playback.audioContextRef.current}
              onClick={() => r.connecting ? r.disconnect() : void r.connect()}>
              <Mic size={17} />{r.connecting ? "接続をキャンセル" : "マイクをオン"}
            </Button>
          ) : r.busy ? (
            <Button className="border-danger bg-danger text-app hover:bg-danger/90" disabled={r.phase === "finishing"} onClick={r.stop}>
              <Square size={15} fill="currentColor" />{r.phase === "recording" ? "録音停止" : "キャンセル"}
            </Button>
          ) : (
            <Button className="min-w-0 border-danger/50 bg-danger/10 px-3 text-danger hover:bg-danger/20"
              disabled={!r.ready || invalidTempo} onClick={() => {
                setSettings(false);
                r.start(count.enabled ? count.beats : 0, count.enabled ? bpm : autoTempo);
              }}>
              <Circle size={14} fill="currentColor" />録音開始
            </Button>
          )}
          {r.busy && <strong role="status" className="text-sm text-coral">{status}</strong>}
          {r.mic && <div className="flex min-w-40 flex-1 items-center gap-2 max-sm:order-last max-sm:basis-full">
            <LevelMeter level={r.level} />
            {!r.busy && <IconButton title="マイクをオフ" onClick={r.disconnect}><MicOff size={17} /></IconButton>}
          </div>}
          {r.phase === "recording" && <Button size="sm" onClick={r.discard}>破棄</Button>}
          {!r.busy && !r.connecting && <div className="ml-auto flex items-center gap-1">
            <Button role="switch" aria-label="カウントイン" aria-checked={count.enabled} aria-description={count.beats + "拍"}
              className="group min-w-0 gap-1.5 border-transparent bg-transparent px-1 text-xs text-ink-soft"
              onClick={() => setCount({ ...count, enabled: !count.enabled })}>
              <span>{count.beats}カウント</span>
              <span className="flex h-5 w-9 items-center rounded-full bg-line-strong p-0.5 group-aria-checked:bg-teal">
                <span className="size-4 rounded-full bg-ink motion-safe:transition-transform group-aria-checked:translate-x-4 group-aria-checked:bg-app" />
              </span>
            </Button>
            <Button title="録音設定" aria-label="録音設定" aria-expanded={settings} className="min-w-0 gap-1 px-2" onClick={() => setSettings(!settings)}>
              <SlidersHorizontal size={16} /><span className="hidden sm:inline">設定</span>
              <ChevronDown size={14} className={settings ? "hidden rotate-180 sm:block" : "hidden sm:block"} />
            </Button>
          </div>}
        </div>
        {invalidTempo && !r.busy && <p role="alert" className="text-xs text-danger">録音設定でテンポを30〜300 BPMにしてください。</p>}
        {settings && !r.busy && <div className="grid min-w-0 gap-2 border-t border-line px-1 py-2">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <label className="flex items-center gap-2">カウントイン
              <select aria-label="カウントインの拍数" className="library-select h-10 px-2" value={count.beats}
                onChange={event => setCount({ ...count, beats: Number(event.target.value) })}>
                {[2, 4, 8].map(n => <option key={n} value={n}>{n}拍</option>)}
              </select>
            </label>
            <label className="flex items-center gap-1 text-muted">
              <input aria-label="カウントインのテンポ" type="number" min={30} max={300} step="any"
                className="library-select h-10 w-20 px-2 placeholder:text-ink" aria-invalid={invalidTempo} placeholder={String(autoTempo)}
                value={tempo} onChange={event => setTempo(event.target.value)} /> BPM
            </label>
          </div>
          <InputOptions recorder={r} />
          {r.take && <TakeOptions recorder={r} take={r.take} title={title} />}
          <p className="text-xs text-muted">録音はこのブラウザに曲ごとに1件保存されます。</p>
        </div>}
        {r.storageError && <p role="alert" className="text-sm text-danger">録音の保存先にアクセスできません。設定からWAVで保存してください。</p>}
        {r.error && <p role="alert" className="text-sm text-danger">{r.error}</p>}
      </div>
    </section>
  );
}
