import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, LoaderCircle, RefreshCw } from "lucide-react";
import { Button } from "../../components/ui/Button";
import { Surface } from "../../components/ui/Surface";
import { useTrackLoadMetric } from "../usage/useTrackLoadMetric";
import { decodePeaksFromArrayBuffer } from "../../lib/audio";
import {
  beatGridQueryKey,
  decodedTrackQueryKey,
  fetchMediaArrayBuffer,
  fetchTrackBeatAnalysis,
  fetchTrack,
  fetchTrackMixer,
  retryTrackBeatAnalysis,
  tracksQueryKey,
  trackQueryKey
} from "../../lib/api";
import type { DecodedAudio } from "../../lib/audio";
import type { TrackDetail, TrackSummary } from "../../lib/library";
import { useAutoNextTrack } from "./useAutoNextTrack";
import type { PlaybackSequence } from "./usePlaybackSequence";
import { KeyboardShortcuts } from "./KeyboardShortcuts";
import { MarkerPanel } from "./MarkerPanel";
import { PlaybackAudio } from "./PlaybackAudio";
import { StemMixer } from "./StemMixer";
import { TrackHeader } from "./TrackHeader";
import { TrackHeading } from "./TrackHeading";
import { TransportControls } from "./TransportControls";
import { useAudioPitchShift } from "./useAudioPitchShift";
import { useClickTrack } from "./useClickTrack";
import { useMarkersState } from "./useMarkersState";
import { usePlaybackState } from "./usePlaybackState";
import { useStemMixer } from "./useStemMixer";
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
  const queryClient = useQueryClient();
  const trackQuery = useQuery({
    queryFn: () => fetchTrack(trackId),
    queryKey: trackQueryKey(trackId),
    refetchInterval: (query) => {
      const separation = query.state.data?.separation;

      return separation?.status === "queued" ||
        separation?.status === "running"
        ? 3000
        : false;
    }
  });
  const track = trackQuery.data ?? null;
  const decodedQuery = useQuery({
    enabled: Boolean(track),
    staleTime: Infinity,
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

  const pending = !track ? trackQuery.isPending : decodedQuery.isPending;
  useTrackLoadMetric(pending ? "pending" : decodedQuery.data && track ? "ready" : "failed");

  if (!track || !decodedQuery.data) {
    const summary = queryClient.getQueryData<TrackSummary[]>(tracksQueryKey)
      ?.find((item) => item.id === trackId);
    const status = !pending ? "読み込みに失敗しました"
      : !track ? "曲情報を読み込み中…" : "音源と波形を準備中…";
    return (
      <section aria-label="Audio editor" className="flex min-w-0 flex-1 flex-col gap-3">
        <TrackHeader onBack={navigateToLibrary}>
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold sm:text-lg">{track?.title ?? summary?.title ?? "Mimicopy"}</h1>
            <p role="status" className="mt-0.5 text-xs text-muted">{status}</p>
          </div>
          {pending ? <LoaderCircle className="mr-3 text-teal motion-safe:animate-spin" size={20} />
            : <AlertCircle className="mr-3 text-danger" size={20} />}
        </TrackHeader>
        {pending ? (
          <div aria-hidden="true" className="grid gap-3 lg:flex-1 lg:grid-rows-[1fr_auto] lg:grid-cols-[minmax(0,1fr)_minmax(320px,26%)]">
            <div className="wave-placeholder grid place-items-center rounded-xl border border-line bg-surface">
              <div className="h-12 w-3/4 motion-safe:animate-pulse" />
            </div>
            <div className="hidden space-y-5 rounded-xl border border-line bg-surface p-5 lg:block">
              <div className="h-4 w-1/3 rounded bg-line" />
              <div className="h-11 rounded-lg bg-surface-muted" />
            </div>
            <div className="grid grid-cols-3 gap-3 rounded-xl border border-line bg-surface p-3 lg:col-span-2 lg:h-[177px] lg:grid-cols-4 lg:content-start">
              <div className="h-11 rounded-lg bg-teal/10 lg:w-32" />
              <div className="col-span-2 h-11 rounded-lg bg-surface-muted lg:col-span-3" />
              <div className="col-span-full h-12 rounded-lg bg-surface-muted" />
            </div>
          </div>
        ) : (
          <Surface className="grid justify-items-center gap-5 p-8 text-center">
            <p className="max-w-lg break-all text-sm text-ink-soft" role="alert">
              {getErrorMessage(trackQuery.error ?? decodedQuery.error, "保存済みMP3を読み込めませんでした。")}
            </p>
            <Button variant="accent" data-event="retry" onClick={() => void (track ? decodedQuery : trackQuery).refetch()}>
              <RefreshCw size={16} />もう一度試す
            </Button>
          </Surface>
        )}
      </section>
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
  const beatGrid = beatGridQuery.data?.beatGrid ?? null;
  const autoNext = useAutoNextTrack(sequence);
  const settings = useTrackSettings();
  const playback = usePlaybackState({
    initialDuration: decoded.duration || track.duration,
    playbackRate: settings.playbackRate,
    setPlaybackRate: settings.setPlaybackRate,
    trackDuration: track.duration,
    trackId: track.id,
    onPlaybackEnded: autoNext.onPlaybackEnded
  });
  const mixer = useStemMixer(settings.channels, settings.setChannels, Boolean(mixerMediaUrl));
  const transpose = useTranspose(settings.semitones, settings.setSemitones);
  const playbackMediaUrl = mixerMediaUrl ?? track.mediaUrl;
  const pitchShift = useAudioPitchShift({
    playback,
    mediaUrl: playbackMediaUrl,
    originalVolume: mixer.originalVolume,
    stemVolume: mixer.stemVolume,
    remainderVolume: mixer.remainderVolume,
    isMultichannel: Boolean(mixerMediaUrl),
    semitones: transpose.semitones
  });
  const markers = useMarkersState({
    initialMarkers: track.markers,
    trackId: track.id
  });
  const waveform = useWaveformViewport({
    currentTime: playback.currentTime,
    duration: playback.duration,
    waveformZoom: settings.waveformZoom,
    setWaveformZoom: settings.setWaveformZoom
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
    playback.playbackError ??
    markers.markerSaveErrorMessage ??
    clickTrack.clickErrorMessage ??
    pitchShift.pitchShiftErrorMessage ??
    playback.durationErrorMessage;
  const description = markers.isSavingMarkers ? "マーカー保存中" :
    (!pitchShift.audioContext ? "音声処理を準備しています。" : null);

  const hasPendingMixer = track.separation?.status === "completed" &&
    Boolean(track.separation.mediaUrl && track.separation.remainderMediaUrl) &&
    !mixerMediaUrl && !mixerPreparationFailed;

  const retryBeatAnalysis = () => {
    clickTrack.resetScheduledBeats();
    beatGridMutation.mutate();
  };

  return (
    <>
      <PlaybackAudio key={playbackMediaUrl} mediaUrl={playbackMediaUrl} playback={playback}
        autoPlay={sequence?.autoPlayRequested === true && Boolean(pitchShift.audioContext) && !hasPendingMixer}
        onAutoPlayConsumed={sequence?.consumeAutoPlay} />
      <KeyboardShortcuts markers={markers} playback={playback} />
      <section
        className="flex min-w-0 flex-1 flex-col gap-3 max-lg:contents"
        aria-label="Audio editor"
      >
        <TrackHeading title={track.title} trackId={track.id} currentTime={playback.currentTime}
          duration={playback.duration} message={description} onBack={navigateToLibrary} />

        <div className="flex min-w-0 flex-1 flex-col gap-3 max-lg:contents">
          {track.separation ? (
            <StemMixer
              mixer={mixer}
              mixerReady={Boolean(mixerMediaUrl)}
              preparationMessage={mixerPreparationMessage}
              preparationFailed={mixerPreparationFailed}
              originalMediaUrl={track.mediaUrl}
              separation={track.separation}
              trackTitle={track.title}
            />
          ) : null}
          <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(320px,26%)] gap-3 max-lg:contents">
            <WaveformPanel
              beatGrid={beatGrid}
              currentTime={playback.currentTime}
              duration={playback.duration}
              message={errorMessage}
              moveMarkerTo={(markerId, time) =>
                markers.moveMarkerTo(markerId, time, playback.duration)
              }
              peaks={decoded.peaks}
              seekTo={playback.seekTo}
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
            <MarkerPanel markers={markers} playback={playback} />
          </div>
        </div>
      </section>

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
        playback={playback}
        transpose={transpose}
        waveform={waveform}
      />
    </>
  );
}
