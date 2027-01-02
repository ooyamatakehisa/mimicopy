import type { AutoNextTrack } from "./useAutoNextTrack";
import { SkipBack, MapPin, Minus, Pause, Play, Plus, RefreshCw, Volume2, VolumeX, ZoomIn, ZoomOut } from "lucide-react";
import { Button, IconButton } from "../../components/ui/Button";
import { Surface } from "../../components/ui/Surface";
import type { BeatGrid, TrackBeatAnalysis } from "../../lib/beats";
import { cn } from "../../lib/cn";
import { playbackRates } from "../../lib/playback";
import { formatWaveformZoom, maxWaveformZoom, minWaveformZoom } from "../../lib/waveform";
import { formatTransposeSemitones, maxTransposeSemitones, minTransposeSemitones } from "../../lib/transpose";
import type { MarkersState } from "./useMarkersState";
import type { ClickTrackState } from "./useClickTrack";
import type { PlaybackState } from "./usePlaybackState";
import type { TransposeState } from "./useTranspose";
import type { WaveformViewportState } from "./useWaveformViewport";

const rateEvents = { 0.25: "quarter", 0.5: "half", 0.75: "threeQuarters", 1: "normal" } as const;

type TransportControlsProps = {
  recordingBusy?: boolean;
  autoNext: AutoNextTrack;
  beatAnalysis: TrackBeatAnalysis | null;
  beatGrid: BeatGrid | null;
  beatGridErrorMessage: string | null;
  clickTrack: ClickTrackState;
  isAnalyzingBeatGrid: boolean;
  isLoadingBeatGrid: boolean;
  isPlaybackReady: boolean;
  markers: MarkersState;
  onRetryBeatAnalysis: () => void;
  playback: PlaybackState;
  transpose: TransposeState;
  waveform: WaveformViewportState;
};

export function TransportControls({ recordingBusy, autoNext, beatAnalysis, beatGrid, beatGridErrorMessage, clickTrack,
  isAnalyzingBeatGrid, isLoadingBeatGrid, isPlaybackReady, markers, onRetryBeatAnalysis,
  playback, transpose, waveform }: TransportControlsProps) {
  const playing = playback.isPlaying || playback.isPlayPending;
  const isBeatAnalysisBusy = isAnalyzingBeatGrid || isLoadingBeatGrid ||
    beatAnalysis?.status === "queued" || beatAnalysis?.status === "running";
  const beatStatus = beatGrid
    ? `${beatGrid.beats.length} beats / ${beatGrid.downbeats.length} downbeats`
    : beatGridErrorMessage || clickTrack.clickErrorMessage || "クリック音を解析中…";

  return (
    <Surface as="footer" aria-label="再生コントロール"
      className="grid shrink-0 grid-cols-1 gap-2 p-3 min-[380px]:grid-cols-2 max-lg:order-1 lg:grid-cols-[1fr_1fr_1fr_1.35fr] lg:gap-3">
      <div className="col-span-full grid min-w-0 grid-cols-3 gap-2 lg:col-span-3 lg:flex lg:flex-wrap lg:items-center">
        <Button size="transport" className="min-w-0 gap-1 whitespace-nowrap px-2 lg:min-w-32" variant="primary"
          data-event={playing ? "pause" : "play"} title={playing ? "停止" : "再生"}
          disabled={!isPlaybackReady || (recordingBusy && !playing)} onClick={playback.togglePlayback}>
          {playing ? <Pause size={21} /> : <Play size={21} />}
          {playing ? "停止" : "再生"}
        </Button>
        <IconButton className="hidden size-11 lg:inline-flex" title="曲の先頭へ" data-event="start" disabled={recordingBusy} onClick={() => playback.seekTo(0)}><SkipBack size={17} /></IconButton>
        <Button size="transport" data-event="back5" title="5秒戻る" disabled={recordingBusy} onClick={() => playback.seekBySeconds(-5)}>-5s</Button>
        <Button size="transport" data-event="forward5" title="5秒進む" disabled={recordingBusy} onClick={() => playback.seekBySeconds(5)}>+5s</Button>
        <Button size="transport" data-event="back10" title="10秒戻る" disabled={recordingBusy} onClick={() => playback.seekBySeconds(-10)}>-10s</Button>
        <Button size="transport" data-event="forward10" title="10秒進む" disabled={recordingBusy} onClick={() => playback.seekBySeconds(10)}>+10s</Button>
        <Button size="transport" className="min-w-0 gap-1 px-1 text-xs sm:px-3 sm:text-sm" variant="accent" data-event="add" title="現在位置にマーカー追加"
          onClick={() => markers.addMarkerAt(playback.currentTime, playback.duration)}>
          <MapPin size={16} /><span>マーカー</span>
        </Button>
        {playback.isPreparing ? <span role="status" aria-label="Playback preparation" className="col-span-full text-xs text-muted lg:max-xl:sr-only">再生位置を準備しています。</span> : null}
      </div>

      <label className="col-span-full grid min-w-0 cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 gap-y-0.5 self-center px-1 text-sm lg:col-span-1">
        <input type="checkbox" className="library-checkbox" checked={autoNext.enabled}
          onChange={(event) => autoNext.setEnabled(event.target.checked)}
          data-event="autoNext" aria-label="次の曲を自動再生" aria-describedby="auto-next-description playback-keyboard-help" />
        <span>次の曲を自動再生</span>
        <span id="auto-next-description" className="col-start-2 break-all text-xs text-muted">{autoNext.description}</span>
      </label>

      <div inert={recordingBusy} className="track-setting col-span-full inert:opacity-45 lg:col-span-1" aria-label="Playback speed">
        <span className="px-1 text-xs font-medium text-muted">速度</span>
        <div className="grid min-w-0 flex-1 grid-cols-4 gap-1 lg:hidden">
          {playbackRates.map((rate) => <Button key={rate} data-event={rateEvents[rate]} className="min-w-0 px-1 tabular-nums" aria-pressed={playback.playbackRate === rate}
            variant={playback.playbackRate === rate ? "accent" : "secondary"} onClick={() => playback.selectPlaybackRate(rate)}>{rate}x</Button>)}
        </div>
        <IconButton className="hidden lg:inline-flex" data-event="slower" title="速度を下げる" onClick={() => playback.changePlaybackRate("slower")}><Minus size={17} /></IconButton>
        <strong className="hidden min-w-11 flex-1 text-center tabular-nums text-ink lg:block">{playback.playbackRate}x</strong>
        <IconButton className="hidden lg:inline-flex" data-event="faster" title="速度を上げる" onClick={() => playback.changePlaybackRate("faster")}><Plus size={17} /></IconButton>
      </div>

      <div className="track-setting flex-wrap justify-between" aria-label="Waveform zoom">
        <span className="px-1 text-xs font-medium text-muted max-lg:w-full">波形ズーム</span>
        <IconButton className="max-lg:size-11" data-event="zoomOut" title="波形を縮小" disabled={waveform.waveformZoom <= minWaveformZoom}
          onClick={() => waveform.changeWaveformZoom("out")}><ZoomOut size={17} /></IconButton>
        <strong className="min-w-0 flex-1 text-center tabular-nums text-ink">{formatWaveformZoom(waveform.waveformZoom)}</strong>
        <IconButton className="max-lg:size-11" data-event="zoomIn" title="波形を拡大" disabled={waveform.waveformZoom >= maxWaveformZoom}
          onClick={() => waveform.changeWaveformZoom("in")}><ZoomIn size={17} /></IconButton>
      </div>

      <div inert={recordingBusy} className="track-setting flex-wrap justify-between inert:opacity-45" aria-label="Transpose">
        <span className="px-1 text-xs font-medium text-muted max-lg:w-full">キー</span>
        <IconButton className="max-lg:size-11" data-event="pitchDown" title="半音下げる" disabled={transpose.semitones <= minTransposeSemitones}
          onClick={() => transpose.changeTranspose("down")}><Minus size={17} /></IconButton>
        <Button className="min-w-11 flex-1 px-1 tabular-nums" data-event="pitchReset" title="転調を0に戻す"
          aria-label={`転調 ${formatTransposeSemitones(transpose.semitones)} 半音。0に戻す`} onClick={transpose.resetTranspose}>
          {formatTransposeSemitones(transpose.semitones)}
        </Button>
        <IconButton className="max-lg:size-11" data-event="pitchUp" title="半音上げる" disabled={transpose.semitones >= maxTransposeSemitones}
          onClick={() => transpose.changeTranspose("up")}><Plus size={17} /></IconButton>
      </div>

      <div className="track-setting col-span-full flex-wrap lg:col-span-1" aria-label="Click track">
        <Button className="min-w-0 flex-1 px-2 lg:flex-none" size="transport" variant={clickTrack.isClickEnabled ? "accent" : "secondary"}
          data-event="click" title="クリック音をオン/オフ" aria-pressed={clickTrack.isClickEnabled} disabled={!beatGrid || isBeatAnalysisBusy}
          onClick={clickTrack.toggleClickTrack}>
          {clickTrack.isClickEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}<span>Click</span>
        </Button>
        <IconButton className="max-lg:size-11" data-event="analyze" title="この曲のクリック解析を再実行" disabled={isBeatAnalysisBusy} onClick={onRetryBeatAnalysis}>
          <RefreshCw className={isBeatAnalysisBusy ? "animate-spin" : undefined} size={17} />
        </IconButton>
        <span className={cn("min-w-0 text-xs text-muted", beatGrid ? "max-lg:sr-only" : "w-full lg:w-auto")}>{beatStatus}</span>
      </div>
      <p id="playback-keyboard-help" className="col-span-full border-t border-line pt-2 text-xs leading-5 text-muted">
        <kbd>Space</kbd> / Enter / K：再生・停止 · <kbd>M</kbd> マーカー追加 · <kbd>0</kbd> 曲の先頭 · Alt + Enter：フォーカス中の操作を実行
      </p>
    </Surface>
  );
}
