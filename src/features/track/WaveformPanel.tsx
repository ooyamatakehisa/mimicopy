import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { recordUsage } from "../usage/usage";
import type { BeatGrid } from "../../lib/beats";
import { cn } from "../../lib/cn";
import type { Marker } from "../../lib/markers";
import { clampTime, formatTime } from "../../lib/playback";
import {
  aggregateVisibleWaveformPeaks,
  getWaveformBeatLines,
  timeToWaveformPercent,
  waveformPercentToTime,
  type WaveformPeak,
  type WaveformRange
} from "../../lib/waveform";
import type { DynamicStyle } from "./types";
import { ChevronLeft, ChevronRight, LocateFixed, Scissors } from "lucide-react";
import { formatTrimTime } from "../../lib/trim";
import { TrimControls, TrimHandles } from "./TrimControls";
import { Button, IconButton } from "../../components/ui/Button";
import { useWaveformGestures } from "./useWaveformGestures";

type WaveformPanelProps = {
  recordingPanel?: ReactNode;
  locked?: boolean;
  sourceDuration: number;
  sourceStart: number;
  trim: {
    draft: WaveformRange | null;
    setDraft: (next: WaveformRange) => void;
    onOpen: () => void;
    onClose: (apply: boolean) => void;
  };
  beatGrid: BeatGrid | null;
  currentTime: number;
  duration: number;
  message: string | null;
  moveMarkerTo: (markerId: string, time: number) => void;
  peaks: WaveformPeak[];
  seekTo: (time: number) => void;
  selectMarker: (markerId: string | null) => void;
  selectedMarkerId: string | null;
  scaleWaveformZoomContinuously: (scale: number) => void;
  sortedMarkers: Marker[];
  waveformRange: WaveformRange;
  panWaveform: (fraction: number) => void;
  followPlayback: () => void;
  isFollowingPlayback: boolean;
};

function drawBeatGridLines({
  beatGrid,
  context,
  height,
  waveformRange,
  width
}: {
  beatGrid: BeatGrid | null;
  context: CanvasRenderingContext2D;
  height: number;
  waveformRange: WaveformRange;
  width: number;
}) {
  if (!beatGrid || beatGrid.beats.length === 0) {
    return;
  }

  const lines = getWaveformBeatLines(beatGrid.beats, waveformRange, width);
  for (const { x, isDownbeat, compact } of lines) {
    if (compact) {
      context.fillStyle = "rgba(255, 190, 115, 0.48)";
      context.fillRect(x, 0, 1, height);
      continue;
    }

    // A dark edge keeps the grid visible on loud peaks as well as quiet gaps.
    if (isDownbeat) {
      context.fillStyle = "rgba(7, 16, 15, 0.8)";
      context.fillRect(x - 2, 0, 4, height);
      context.fillRect(x - 5, 0, 10, 6);
      context.fillStyle = "#ffbb70";
      context.fillRect(x - 1, 0, 2, height);
      context.fillRect(x - 4, 0, 8, 5);
    } else {
      // Dashes distinguish ordinary beats from the solid white playhead.
      context.fillStyle = "rgba(7, 16, 15, 0.66)";
      for (let y = 0; y < height; y += 10) context.fillRect(x - 1, y, 2, 6);
      context.fillStyle = "rgba(255, 255, 255, 0.85)";
      for (let y = 0; y < height; y += 10) context.fillRect(x, y, 1, 6);
    }
  }
}

function getWaveformInteractionBounds(
  waveform: HTMLElement | null,
  canvas: HTMLCanvasElement | null
) {
  const canvasBounds = canvas?.getBoundingClientRect();

  if (canvasBounds && canvasBounds.width > 0) {
    return canvasBounds;
  }

  const waveformBounds = waveform?.getBoundingClientRect();

  return waveformBounds && waveformBounds.width > 0 ? waveformBounds : null;
}

export function WaveformPanel({
  sourceStart, sourceDuration, trim, recordingPanel, locked,
  beatGrid,
  currentTime,
  duration,
  message,
  moveMarkerTo,
  peaks,
  seekTo,
  selectMarker,
  selectedMarkerId,
  scaleWaveformZoomContinuously,
  sortedMarkers,
  waveformRange,
  panWaveform,
  followPlayback,
  isFollowingPlayback
}: WaveformPanelProps) {
  const trimButton = useRef<HTMLButtonElement>(null);
  const trimmed = sourceStart > 0 || duration < sourceDuration;
  const closeTrim = (apply: boolean) => {
    trim.onClose(apply);
    trimButton.current?.focus({ preventScroll: true });
  };
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const waveformRef = useRef<HTMLDivElement>(null);
  const draggingMarkerIdRef = useRef<string | null>(null);
  const [draggingMarkerId, setDraggingMarkerId] = useState<string | null>(null);
  const [waveformSize, setWaveformSize] = useState({ height: 0, width: 0 });

  const canPan = waveformRange.end - waveformRange.start < duration;

  const visibleMarkers = useMemo(
    () =>
      sortedMarkers.filter(
        (marker) =>
          marker.time >= waveformRange.start && marker.time <= waveformRange.end
      ),
    [sortedMarkers, waveformRange.end, waveformRange.start]
  );
  const playheadPercent = timeToWaveformPercent(currentTime, waveformRange);
  const playheadStyle: DynamicStyle = {
    "--marker-left": "0%",
    "--playhead-left": `${playheadPercent}%`
  };

  const seekFromPointer = useCallback(
    (clientX: number) => {
      if (!duration) {
        return;
      }

      const bounds = getWaveformInteractionBounds(
        waveformRef.current,
        canvasRef.current
      );

      if (!bounds) {
        return;
      }

      const ratio = clampTime((clientX - bounds.left) / bounds.width, 1);

      recordUsage("waveSeek", "gesture");
      seekTo(waveformPercentToTime(ratio, waveformRange, duration));
    },
    [duration, seekTo, waveformRange]
  );

  useWaveformGestures({ onSeek: seekFromPointer, onPan: panWaveform,
    onScale: scaleWaveformZoomContinuously, canPan, targetRef: waveformRef });

  const moveMarkerFromPointer = useCallback(
    (markerId: string, clientX: number) => {
      const waveform = waveformRef.current;

      if (!waveform || !duration) {
        return;
      }

      const bounds = getWaveformInteractionBounds(waveform, canvasRef.current);

      if (!bounds) {
        return;
      }

      const ratio = clampTime((clientX - bounds.left) / bounds.width, 1);

      moveMarkerTo(
        markerId,
        waveformPercentToTime(ratio, waveformRange, duration)
      );
    },
    [duration, moveMarkerTo, waveformRange]
  );

  const startDraggingMarker = useCallback((markerId: string) => {
    draggingMarkerIdRef.current = markerId;
    setDraggingMarkerId(markerId);
  }, []);

  const stopDraggingMarker = useCallback(() => {
    draggingMarkerIdRef.current = null;
    setDraggingMarkerId(null);
  }, []);

  useEffect(() => {
    const moveDraggedMarker = (clientX: number) => {
      const markerId = draggingMarkerIdRef.current;

      if (markerId) {
        moveMarkerFromPointer(markerId, clientX);
      }
    };
    const handlePointerMove = (event: PointerEvent) => {
      if (!draggingMarkerIdRef.current) {
        return;
      }

      event.preventDefault();
      moveDraggedMarker(event.clientX);
    };
    const handleMouseMove = (event: MouseEvent) => {
      if (!draggingMarkerIdRef.current) {
        return;
      }

      event.preventDefault();
      moveDraggedMarker(event.clientX);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", stopDraggingMarker);
    window.addEventListener("pointercancel", stopDraggingMarker);
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", stopDraggingMarker);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", stopDraggingMarker);
      window.removeEventListener("pointercancel", stopDraggingMarker);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", stopDraggingMarker);
    };
  }, [moveMarkerFromPointer, stopDraggingMarker]);

  useEffect(() => {
    const waveform = waveformRef.current;

    if (!waveform) {
      return undefined;
    }

    const observer = new ResizeObserver(([entry]) => {
      const { height, width } = entry.contentRect;
      setWaveformSize({ height, width });
    });

    observer.observe(waveform);

    return () => {
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;

    if (!canvas) {
      return;
    }

    const context = canvas.getContext("2d");

    if (!context) {
      return;
    }

    const cssWidth = Math.max(1, Math.floor(waveformSize.width));
    const cssHeight = Math.max(1, Math.floor(waveformSize.height));
    const pixelRatio = window.devicePixelRatio || 1;
    const width = Math.floor(cssWidth * pixelRatio);
    const height = Math.floor(cssHeight * pixelRatio);

    canvas.width = width;
    canvas.height = height;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, cssWidth, cssHeight);

    const sourceRange = { start: sourceStart + waveformRange.start, end: sourceStart + waveformRange.end };
    const gradient = context.createLinearGradient(0, 0, cssWidth, cssHeight);
    gradient.addColorStop(0, "#4be6c8");
    gradient.addColorStop(0.5, "#38b9c8");
    gradient.addColorStop(1, "#769cff");

    context.fillStyle = "rgba(255, 255, 255, 0.035)";
    context.fillRect(0, 0, cssWidth, cssHeight);

    if (peaks.length === 0) {
      context.fillStyle = "rgba(244, 247, 245, 0.18)";
      context.fillRect(0, cssHeight / 2 - 1, cssWidth, 2);
    } else {
      const visiblePeaks = aggregateVisibleWaveformPeaks({
        columnCount: cssWidth,
        duration: sourceDuration,
        peaks,
        range: sourceRange
      });

      if (visiblePeaks.length === 0) {
        context.fillStyle = "rgba(244, 247, 245, 0.18)";
        context.fillRect(0, cssHeight / 2 - 1, cssWidth, 2);
      } else {
        const centerY = cssHeight / 2;
        const barWidth = cssWidth / visiblePeaks.length;

        context.fillStyle = gradient;

        for (let index = 0; index < visiblePeaks.length; index += 1) {
          const peak = visiblePeaks[index];
          const min = Math.min(0, peak.min);
          const max = Math.max(0, peak.max);
          const x = index * barWidth;
          const y = centerY - max * centerY;
          const barHeight = Math.max(1, (max - min) * centerY);

          context.fillRect(x, y, Math.max(1, barWidth), barHeight);
        }
      }
    }

    drawBeatGridLines({
      beatGrid,
      context,
      height: cssHeight,
      waveformRange: sourceRange,
      width: cssWidth
    });
  }, [beatGrid, sourceDuration, sourceStart, peaks, waveformRange, waveformSize]);

  return (
    <section
      className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-surface"
      aria-label="Waveform"
      onKeyDown={(event) => {
        if (trim.draft && event.key === "Escape") closeTrim(false);
      }}
    >
      {message ? <p role="alert" className="mx-4 mt-3 text-sm text-danger">{message}</p> : null}

      <div className="flex items-center justify-end gap-2 px-2 pt-2">
        {trim.draft && <output className="mr-auto pl-1 text-xs tabular-nums text-muted">
          選択範囲 <strong className="text-teal">{formatTrimTime(trim.draft.end - trim.draft.start)}</strong>
          <span className="ml-3 hidden sm:inline">元の音源は変更されません</span>
        </output>}
        <Button ref={trimButton} disabled={locked} size="sm" variant={trim.draft || trimmed ? "accent" : "secondary"}
          className="gap-1.5 px-3 text-xs max-lg:h-11" aria-expanded={Boolean(trim.draft)}
          title={trim.draft ? "トリミングをキャンセル" : undefined}
          onClick={() => trim.draft ? closeTrim(false) : trim.onOpen()}>
          <Scissors size={15} />{trim.draft ? "編集中" : trimmed ? "トリミング済み" : "トリミング"}
        </Button>
      </div>
      <div className={cn("relative m-2 flex flex-col lg:flex-1", trim.draft && "mx-8")}>
      <div
        ref={waveformRef} inert={locked}
        className="waveformSurface relative touch-pan-y select-none h-[clamp(120px,22svh,180px)] min-h-0 shrink-0 cursor-crosshair overflow-hidden rounded-xl border border-white/8 bg-[radial-gradient(circle_at_15%_10%,rgba(67,224,202,0.16),transparent_24%),radial-gradient(circle_at_85%_90%,rgba(255,138,101,0.12),transparent_25%),linear-gradient(180deg,#111816_0%,#070908_100%)] outline-none after:pointer-events-none after:absolute after:inset-0 after:rounded-xl after:bg-[linear-gradient(180deg,rgba(255,255,255,0.05),transparent_34%,rgba(0,0,0,0.18))] focus-visible:shadow-[inset_0_0_0_2px_rgba(122,167,255,0.72)] sm:h-[clamp(160px,28svh,260px)] lg:h-auto lg:min-h-[220px] lg:flex-1"
        role="slider"
        aria-label="再生位置"
        aria-valuemin={0}
        aria-valuemax={Math.max(0, Math.floor(duration))}
        aria-valuenow={Math.floor(currentTime)}
        title="タップでシーク・横ドラッグで移動・ピンチでズーム"
        aria-valuetext={formatTime(currentTime)}
        onKeyDown={(event) => {
          if (canPan && event.shiftKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
            event.preventDefault();
            event.stopPropagation();
            panWaveform(event.key === "ArrowLeft" ? -0.5 : 0.5);
          }
        }}
        tabIndex={0}
      >
        <canvas
          ref={canvasRef}
          className={cn(
            "absolute inset-0 block size-full",
            !beatGrid?.beats.length &&
              "bg-[repeating-linear-gradient(90deg,rgba(244,247,245,0.045)_0_1px,transparent_1px_84px)]"
          )}
        />
        {visibleMarkers.map((marker) => (
          <WaveformMarker
            key={marker.id}
            draggingMarkerId={draggingMarkerId}
            marker={marker}
            moveMarkerFromPointer={moveMarkerFromPointer}
            selectMarker={selectMarker}
            selectedMarkerId={selectedMarkerId}
            startDraggingMarker={startDraggingMarker}
            stopDraggingMarker={stopDraggingMarker}
            waveformRange={waveformRange}
            seekTo={seekTo}
            draggingMarkerIdRef={draggingMarkerIdRef}
          />
        ))}
        {currentTime >= waveformRange.start && currentTime <= waveformRange.end ? <div
          className="pointer-events-none absolute inset-y-0 left-[var(--playhead-left)] z-30 w-0.5 bg-white shadow-[0_0_0_1px_rgba(7,16,15,0.78),0_0_24px_rgba(67,224,202,0.48)]"
          style={playheadStyle}
        /> : null}
      </div>
      {trim.draft && <TrimHandles draft={trim.draft} setDraft={trim.setDraft}
        duration={duration} viewport={waveformRange} />}
      </div>
      {!canPan && (
        <div aria-hidden="true" className="mx-3 mb-2 hidden justify-between font-mono text-xs text-muted lg:flex">
          {[0, 1, 2, 3, 4].map((tick) => <span key={tick}>{formatTime(duration * tick / 4)}</span>)}
        </div>
      )}
      {recordingPanel}
      {canPan ? (
        <div className="mx-2 mb-1 flex min-h-11 items-center justify-between gap-1">
          <IconButton className="size-11" data-event="panLeft" title="波形を左へ" disabled={waveformRange.start <= 0} onClick={() => panWaveform(-0.5)}>
            <ChevronLeft size={18} />
          </IconButton>
          <output aria-label="波形の表示範囲" aria-live="off" className="min-w-0 text-xs tabular-nums text-muted">
            {formatTime(waveformRange.start)} – {formatTime(waveformRange.end)}
          </output>
          <IconButton className="size-11" data-event="follow" title="再生位置を追従" aria-pressed={isFollowingPlayback}
            variant={isFollowingPlayback ? "accent" : "secondary"} onClick={followPlayback}>
            <LocateFixed size={18} />
          </IconButton>
          <IconButton className="size-11" data-event="panRight" title="波形を右へ" disabled={waveformRange.end >= duration} onClick={() => panWaveform(0.5)}>
            <ChevronRight size={18} />
          </IconButton>
        </div>
      ) : null}
      {trim.draft && <TrimControls draft={trim.draft} setDraft={trim.setDraft}
        duration={duration} currentTime={currentTime} onClose={closeTrim} />}
    </section>
  );
}

function WaveformMarker({
  draggingMarkerId,
  draggingMarkerIdRef,
  marker,
  moveMarkerFromPointer,
  seekTo,
  selectMarker,
  selectedMarkerId,
  startDraggingMarker,
  stopDraggingMarker,
  waveformRange
}: {
  draggingMarkerId: string | null;
  draggingMarkerIdRef: React.MutableRefObject<string | null>;
  marker: Marker;
  moveMarkerFromPointer: (markerId: string, clientX: number) => void;
  seekTo: (time: number) => void;
  selectMarker: (markerId: string | null) => void;
  selectedMarkerId: string | null;
  startDraggingMarker: (markerId: string) => void;
  stopDraggingMarker: () => void;
  waveformRange: WaveformRange;
}) {
  const style: DynamicStyle = {
    "--marker-left": `${timeToWaveformPercent(marker.time, waveformRange)}%`,
    "--playhead-left": "0%"
  };

  return (
    <button
      className={cn(
        "markerLine absolute inset-y-0 left-[var(--marker-left)] z-20 w-3 cursor-ew-resize touch-none border-0 border-l-2 border-coral bg-transparent p-0 before:absolute before:left-[-7px] before:top-4 before:size-3 before:rotate-45 before:rounded-[3px] before:border-2 before:border-[#07100f] before:bg-coral before:shadow-[0_10px_24px_rgba(255,138,101,0.28)] hover:border-blue hover:before:bg-blue focus-visible:border-blue focus-visible:outline-none focus-visible:before:bg-blue",
        marker.id === selectedMarkerId && "border-coral before:bg-coral",
        marker.id === draggingMarkerId && "border-ink before:bg-ink"
      )}
      draggable
      style={style}
      type="button"
      title={`${marker.label} ${formatTime(marker.time)}`}
      onDragStart={(event) => {
        event.stopPropagation();
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", marker.id);
        selectMarker(marker.id);
        startDraggingMarker(marker.id);
        moveMarkerFromPointer(marker.id, event.clientX);
      }}
      onDrag={(event) => {
        if (draggingMarkerIdRef.current !== marker.id || event.clientX <= 0) {
          return;
        }

        event.preventDefault();
        event.stopPropagation();
        moveMarkerFromPointer(marker.id, event.clientX);
      }}
      onDragEnd={(event) => {
        event.stopPropagation();

        if (event.clientX > 0) {
          moveMarkerFromPointer(marker.id, event.clientX);
        }

        stopDraggingMarker();
      }}
      onPointerDown={(event) => {
        event.stopPropagation();
        selectMarker(marker.id);
        startDraggingMarker(marker.id);
        event.currentTarget.setPointerCapture(event.pointerId);
        moveMarkerFromPointer(marker.id, event.clientX);
      }}
      onPointerMove={(event) => {
        if (draggingMarkerIdRef.current !== marker.id) {
          return;
        }

        event.stopPropagation();
        moveMarkerFromPointer(marker.id, event.clientX);
      }}
      onPointerUp={(event) => {
        event.stopPropagation();
        stopDraggingMarker();

        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      }}
      onPointerCancel={(event) => {
        stopDraggingMarker();

        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      }}
      onClick={(event) => {
        event.stopPropagation();
        selectMarker(marker.id);
        seekTo(marker.time);
      }}
    />
  );
}
