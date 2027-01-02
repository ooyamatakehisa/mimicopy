import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LoaderCircle } from "lucide-react";
import { AppHeader } from "../../components/layout/AppHeader";
import { SectionHeader, Surface } from "../../components/ui/Surface";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { decodePeaksFromArrayBuffer } from "../../lib/audio";
import { cn } from "../../lib/cn";
import {
  beatGridQueryKey,
  decodedTrackQueryKey,
  fetchMediaArrayBuffer,
  fetchTrackBeatAnalysis,
  fetchTrack,
  fetchTrackMixer,
  retryTrackBeatAnalysis,
  trackQueryKey
} from "../../lib/api";
import { trimRange } from "../../lib/trim";
import { previewSeekLimit } from "../../lib/separation";
import type { MixerState } from "../../lib/mixer";
import type { DecodedAudio } from "../../lib/audio";
import type { TrackDetail } from "../../lib/library";
import { useAutoNextTrack } from "./useAutoNextTrack";
import type { PlaybackSequence } from "./usePlaybackSequence";
import { KeyboardShortcuts } from "./KeyboardShortcuts";
import { MarkerPanel } from "./MarkerPanel";
import { PlaybackAudio } from "./PlaybackAudio";
import { StemMixer } from "./StemMixer";
import { TrackHeaderActions } from "./TrackHeaderActions";
import { RecordingPanel } from "./recording/RecordingPanel";
import { useRecorder } from "./recording/useRecorder";
import { TrackHeading } from "./TrackHeading";
import { TransportControls } from "./TransportControls";
import { useAudioPitchShift } from "./useAudioPitchShift";
import { useClickTrack } from "./useClickTrack";
import { useMarkersState } from "./useMarkersState";
import { usePlaybackState } from "./usePlaybackState";
import { useStemMixer } from "./useStemMixer";
import { useTrackTrim } from "./useTrackTrim";
import { useTrackSettings } from "./useTrackSettings";
import { useTranspose } from "./useTranspose";
import { useWaveformViewport } from "./useWaveformViewport";
import { WaveformPanel } from "./WaveformPanel";

type TrackEditorPageProps = {
  navigateToLibrary: () => void;
  trackId: string;
  sequence?: PlaybackSequence;
};

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

async function decodeTrackMedia(mediaUrl: string) {
  const arrayBuffer = await fetchMediaArrayBuffer(
    mediaUrl,
    "保存済みMP3ファイルを読み込めませんでした。"
  );

  return decodePeaksFromArrayBuffer(arrayBuffer);
}

export function TrackEditorPage({
  navigateToLibrary,
  trackId,
  sequence
}: TrackEditorPageProps) {
  const trackQuery = useQuery({
    queryFn: () => fetchTrack(trackId),
    queryKey: trackQueryKey(trackId),
    refetchInterval: (query) => {
      const separation = query.state.data?.separation;

      return separation?.status === "running" ? 1000 : separation?.status === "queued" ? 3000 : false;
    }
  });
  const track = trackQuery.data ?? null;
  const decodedQuery = useQuery({
    enabled: Boolean(track),
    queryFn: () => {
      if (!track) {
        throw new Error("曲情報を読み込めませんでした。");
      }

      return decodeTrackMedia(track.mediaUrl);
    },
    queryKey: track
      ? decodedTrackQueryKey(track.id, track.mediaUrl)
      : ["track", trackId, "decoded"]
  });

  const hasSeparatedMedia = track?.separation?.status === "completed" &&
    Boolean(track.separation.mediaUrl && track.separation.remainderMediaUrl);
  const mixerQuery = useQuery({
    enabled: hasSeparatedMedia,
    queryKey: ["track", trackId, "mixer", track?.separation?.mediaUrl, track?.separation?.remainderMediaUrl],
    queryFn: () => fetchTrackMixer(trackId),
    staleTime: Infinity
  });

  if ((!track && trackQuery.isLoading) || (!decodedQuery.data && decodedQuery.isLoading)) {
    return (
      <>
        <AppHeader
          subtitle="保存済みMP3を読み込み中"
          actions={<TrackHeaderActions onBack={navigateToLibrary} />}
          mobileActionsInline
          onNavigateHome={navigateToLibrary}
        />
        <TrackLoadingPanel message="保存済みMP3を読み込んでいます。" />
      </>
    );
  }

  if (!track || !decodedQuery.data) {
    return (
      <>
        <AppHeader
          subtitle="保存済みMP3を読み込めませんでした"
          actions={<TrackHeaderActions onBack={navigateToLibrary} />}
          mobileActionsInline
          onNavigateHome={navigateToLibrary}
        />
        <TrackLoadingPanel
          state="error"
          message={getErrorMessage(
            trackQuery.error ?? decodedQuery.error,
            "保存済みMP3を読み込めませんでした。"
          )}
        />
      </>
    );
  }

  return (
    <TrackEditor
      key={track.id}
      sequence={sequence}
      mixerMediaUrl={hasSeparatedMedia ? mixerQuery.data ?? null : null}
      mixerPreparationMessage={hasSeparatedMedia && !mixerQuery.data
        ? mixerQuery.isError
          ? getErrorMessage(mixerQuery.error, "同期再生用の音源を準備できませんでした。")
          : "同期再生用の音源を準備しています。原音は引き続き再生できます。"
        : null}
      mixerPreparationFailed={mixerQuery.isError}
      track={track}
      decoded={decodedQuery.data}
      navigateToLibrary={navigateToLibrary}
    />
  );
}

function TrackLoadingPanel({
  message,
  state = "loading"
}: {
  message: string;
  state?: "error" | "loading";
}) {
  return (
    <Surface
      className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-[2.25rem]"
      aria-label="Audio editor"
    >
      <SectionHeader
        title="曲を読み込み中"
        description={message}
        action={
          state === "loading" ? (
            <LoaderCircle className="animate-spin text-muted" size={20} />
          ) : null
        }
      />
      <div className="m-4 grid min-h-[360px] place-items-center rounded-[2rem] border border-white/8 bg-white/[0.035] text-muted">
        <div className="flex items-center gap-3 text-sm">
          <StatusBadge state={state}>{state}</StatusBadge>
          <span>{message}</span>
        </div>
      </div>
    </Surface>
  );
}

function TrackEditor({
  decoded,
  mixerMediaUrl,
  mixerPreparationMessage,
  mixerPreparationFailed,
  navigateToLibrary,
  track,
  sequence
}: {
  decoded: DecodedAudio;
  mixerMediaUrl: string | null;
  mixerPreparationMessage: string | null;
  mixerPreparationFailed: boolean;
  navigateToLibrary: () => void;
  track: TrackDetail;
  sequence?: PlaybackSequence;
}) {
  const queryClient = useQueryClient();
  const beatGridQuery = useQuery({
    queryFn: () => fetchTrackBeatAnalysis(track.id),
    queryKey: beatGridQueryKey(track.id),
    refetchInterval: (query) => {
      const status = query.state.data?.status;

      return status === "queued" || status === "running" ? 1000 : false;
    }
  });
  const beatGridMutation = useMutation({
    mutationFn: () => retryTrackBeatAnalysis(track.id),
    onSuccess: (analysis) => {
      queryClient.setQueryData(beatGridQueryKey(track.id), analysis);
    }
  });
  const beatAnalysis = beatGridQuery.data ?? null;
  const sourceGrid = beatGridQuery.data?.beatGrid ?? null;
  const autoNext = useAutoNextTrack(sequence);
  const settings = useTrackSettings();
  const [beforePreview, setBeforePreview] = useState<MixerState | null>(null);
  const [previewWaiting, setPreviewWaiting] = useState(false);
  const previewSeconds = track.separation?.previewSeconds;
  // The worker unlinks the temporary file before the API sees completion.
  // Keep the open stream through that poll and while the final mix is built.
  const previewing = beforePreview !== null && !mixerMediaUrl && !mixerPreparationFailed &&
    (track.separation?.status === "running" || track.separation?.status === "completed");
  const mixerReady = Boolean(mixerMediaUrl) || previewing;
  const initialDuration = decoded.duration || track.duration;
  const trim = useTrackTrim(track.id, initialDuration);
  const playback = usePlaybackState({
    trim: trim.active,
    seekLimit: previewing && previewSeconds ? previewSeekLimit(previewSeconds) : undefined,
    initialDuration,
    playbackRate: settings.playbackRate,
    setPlaybackRate: settings.setPlaybackRate,
    trackDuration: track.duration,
    trackId: track.id,
    onPlaybackEnded: (): void => { if (!trim.draft && !recorder.busy) autoNext.onPlaybackEnded(); }
  });
  const { start, end } = trimRange(trim.active, playback.sourceDuration);
  // Keep beats on the native clock used by the click scheduler and canvas.
  const beatGrid = useMemo(() => sourceGrid && ({
    ...sourceGrid,
    beats: sourceGrid.beats.filter((beat) => beat.time >= start && beat.time < end),
    downbeats: sourceGrid.downbeats.filter((time) => time >= start && time < end)
  }), [sourceGrid, start, end]);
  const mixer = useStemMixer(settings.channels, settings.setChannels, mixerReady);
  const transpose = useTranspose(settings.semitones, settings.setSemitones);
  const playbackMediaUrl = previewing
    ? `/api/tracks/${encodeURIComponent(track.id)}/preview.wav`
    : mixerMediaUrl ?? track.mediaUrl;
  const togglePreview = () => {
    setPreviewWaiting(false);
    if (beforePreview) {
      settings.setChannels(beforePreview);
      setBeforePreview(null);
      return;
    }
    if (!previewSeconds) return;
    if (start + playback.currentTime >= previewSeekLimit(previewSeconds)) playback.seekTo(0);
    setBeforePreview(settings.channels);
    settings.setChannels(({ original, stem, remainder }) => ({
      original: { ...original, solo: false },
      stem: { ...stem, solo: true, muted: false, volume: stem.volume || 1 },
      remainder: { ...remainder, solo: false }
    }));
  };
  const pitchShift = useAudioPitchShift({
    playback,
    mediaUrl: playbackMediaUrl,
    originalVolume: mixer.originalVolume,
    stemVolume: mixer.stemVolume,
    remainderVolume: mixer.remainderVolume,
    isMultichannel: mixerReady,
    semitones: transpose.semitones
  });
  const recorder = useRecorder(track.id, pitchShift.audioContext, playback, transpose.semitones, start);
  // Keep one transport position, speed and key throughout the take.
  const controls = recorder.busy ? {
    ...playback, togglePlayback: recorder.stop, seekTo: () => {}, seekBySeconds: () => {},
    changePlaybackRate: () => {}, selectPlaybackRate: () => {}
  } : playback;
  const markers = useMarkersState({
    initialMarkers: track.markers,
    start, end,
    trackId: track.id
  });
  const waveform = useWaveformViewport({
    currentTime: playback.currentTime,
    duration: playback.duration,
    waveformZoom: trim.draft ? trim.editZoom : settings.waveformZoom,
    setWaveformZoom: trim.draft ? trim.setEditZoom : settings.setWaveformZoom
  });
  const clickTrack = useClickTrack({
    audioContext: pitchShift.audioContext,
    beatGrid,
    outputLatencySeconds: pitchShift.outputLatencySeconds,
    playback
  });
  const beatGridErrorMessage =
    beatGridMutation.isError
      ? getErrorMessage(beatGridMutation.error, "拍解析に失敗しました。")
      : beatGridQuery.isError
        ? getErrorMessage(
            beatGridQuery.error,
            "拍解析の状態を読み込めませんでした。"
          )
        : beatAnalysis?.status === "failed"
          ? beatAnalysis.error ?? "拍解析に失敗しました。"
          : null;
  const errorMessage =
    trim.error ??
    playback.playbackError ??
    markers.markerSaveErrorMessage ??
    clickTrack.clickErrorMessage ??
    pitchShift.pitchShiftErrorMessage ??
    playback.durationErrorMessage;
  const description = markers.isSavingMarkers ? "マーカー保存中" : errorMessage ??
    (!pitchShift.audioContext ? "音声処理を準備しています。" : null);

  const hasPendingMixer = track.separation?.status === "completed" &&
    Boolean(track.separation.mediaUrl && track.separation.remainderMediaUrl) &&
    !mixerMediaUrl && !mixerPreparationFailed;

  function openTrim() {
    if (recorder.open) recorder.toggle();
    if (playback.isPlaying || playback.isPlayPending) playback.togglePlayback();
    // Editing needs the full source, including portions not yet separated.
    if (previewing) togglePreview();
    trim.open(playback.sourceDuration);
  }

  function closeTrim(apply: boolean) {
    if (!trim.draft) return;
    const previous = trimRange(trim.saved, playback.sourceDuration);
    const position = apply ? trim.draft.start
      : Math.min(previous.end, Math.max(previous.start, playback.currentTime));
    playback.seekTo(position);
    if (apply) trim.apply(playback.sourceDuration);
    else trim.setDraft(null);
    waveform.followPlayback();
  }

  const retryBeatAnalysis = () => {
    clickTrack.resetScheduledBeats();
    beatGridMutation.mutate();
  };

  return (
    <>
      <PlaybackAudio key={playbackMediaUrl} mediaUrl={playbackMediaUrl} playback={playback}
        ready={Boolean(pitchShift.audioContext)}
        onPreviewWaiting={previewing ? setPreviewWaiting : undefined}
        autoPlay={sequence?.autoPlayRequested === true && !hasPendingMixer}
        resumeOnMount={previewing || (beforePreview !== null && Boolean(mixerMediaUrl) &&
          (playback.isPlaying || playback.isPlayPending))}
        onAutoPlayConsumed={sequence?.consumeAutoPlay} />
      <KeyboardShortcuts markers={markers} playback={controls} />
      <Surface
        className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-4 overflow-hidden rounded-2xl max-lg:contents"
        aria-label="Audio editor"
      >
        <TrackHeading recorder={recorder} trimming={Boolean(trim.draft)} title={track.title} trackId={track.id} currentTime={playback.currentTime}
          duration={playback.duration} message={description} onBack={navigateToLibrary} />

        <div
          className={cn(
            "grid min-h-0 max-lg:contents",
            track.separation
              ? "grid-rows-[auto_minmax(0,1fr)]"
              : "grid-rows-[minmax(0,1fr)]"
          )}
        >
          {track.separation ? (
            <StemMixer
              mixer={mixer}
              mixerReady={mixerReady}
              previewing={previewing}
              previewLocked={recorder.busy}
              previewDisabledReason={recorder.busy ? "録音中は切り替えられません" : trim.draft ? "トリミング中は原音を使用します" :
                previewSeconds && start > previewSeekLimit(previewSeconds) ? "開始位置まで分離中…" : null}
              waitingForPreview={previewing && playback.isPlaying && previewWaiting}
              onTogglePreview={togglePreview}
              preparationMessage={mixerPreparationMessage}
              preparationFailed={mixerPreparationFailed}
              originalMediaUrl={track.mediaUrl}
              separation={track.separation}
              trackTitle={track.title}
            />
          ) : null}
          <div className="grid min-h-0 grid-cols-[minmax(0,1fr)_minmax(320px,390px)] items-stretch gap-4 p-4 max-lg:contents">
            <WaveformPanel
              locked={recorder.busy}
              recordingPanel={recorder.open && <RecordingPanel recorder={recorder} grid={beatGrid}
                playback={playback} range={waveform.waveformRange} title={track.title} />}
              sourceStart={start}
              sourceDuration={playback.sourceDuration}
              trim={{ draft: trim.draft, setDraft: trim.setDraft, onOpen: openTrim, onClose: closeTrim }}
              beatGrid={beatGrid}
              currentTime={playback.currentTime}
              duration={playback.duration}
              message={errorMessage}
              moveMarkerTo={(markerId, time) =>
                markers.moveMarkerTo(markerId, time, playback.duration)
              }
              peaks={decoded.peaks}
              seekTo={controls.seekTo}
              selectMarker={markers.selectMarker}
              selectedMarkerId={markers.selectedMarkerId}
              scaleWaveformZoomContinuously={
                waveform.scaleWaveformZoomContinuously
              }
              sortedMarkers={markers.sortedMarkers}
              waveformRange={waveform.waveformRange}
              panWaveform={waveform.panWaveform}
              followPlayback={waveform.followPlayback}
              isFollowingPlayback={waveform.isFollowingPlayback}
            />
            <MarkerPanel markers={markers} playback={controls} />
          </div>
        </div>
      </Surface>

      <TransportControls
        autoNext={autoNext}
        beatGrid={beatGrid}
        beatAnalysis={beatAnalysis}
        beatGridErrorMessage={beatGridErrorMessage}
        clickTrack={clickTrack}
        isAnalyzingBeatGrid={beatGridMutation.isPending}
        isLoadingBeatGrid={beatGridQuery.isLoading}
        isPlaybackReady={Boolean(pitchShift.audioContext)}
        onRetryBeatAnalysis={retryBeatAnalysis}
        markers={markers}
        playback={controls}
        recordingBusy={recorder.busy}
        transpose={transpose}
        waveform={waveform}
      />
    </>
  );
}
