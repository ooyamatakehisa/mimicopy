import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import { Button } from "../../components/ui/Button";
import { TextInput } from "../../components/ui/TextInput";
import { cn } from "../../lib/cn";
import { formatTrimTime, moveTrimEdge, parseTrimTime, type TrimEdge } from "../../lib/trim";
import { timeToWaveformPercent, type WaveformRange } from "../../lib/waveform";

const edges = ["start", "end"] as const;
const labels = { start: "開始", end: "終了" };

type TrimProps = {
  draft: WaveformRange;
  duration: number;
  setDraft: (range: WaveformRange) => void;
};

export function TrimHandles({ draft, duration, setDraft, viewport }: TrimProps & {
  viewport: WaveformRange;
}) {
  const drag = useRef<{ id: number; x: number; time: number } | null>(null);
  const left = timeToWaveformPercent(draft.start, viewport);
  const right = 100 - timeToWaveformPercent(draft.end, viewport);

  return (
    <div className="pointer-events-none absolute inset-0 z-40 select-none">
      <div className="absolute inset-y-0 left-0 bg-black/75" style={{ width: `${left}%` }} />
      <div className="absolute inset-y-0 right-0 bg-black/75" style={{ width: `${right}%` }} />
      <div className="absolute inset-y-0 border-y-[3px] border-teal"
        style={{ left: `${left}%`, right: `${right}%` }} />
      {edges.map((edge) => {
        const value = draft[edge];
        if (value < viewport.start || value > viewport.end) return null;
        const first = edge === "start";
        const Icon = first ? ChevronRight : ChevronLeft;
        const change = (time: number) => setDraft(moveTrimEdge(draft, edge, time, duration));
        return (
          <button key={edge} type="button" role="slider" aria-label={`${labels[edge]}位置`}
            aria-valuemin={first ? 0 : Math.min(duration, draft.start + 0.1)}
            aria-valuemax={first ? Math.max(0, draft.end - 0.1) : duration}
            aria-valuenow={value} aria-valuetext={formatTrimTime(value)}
            className={cn("pointer-events-auto absolute inset-y-0 flex w-11 cursor-ew-resize touch-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue",
              first ? "-translate-x-full justify-end" : "justify-start")}
            style={{ left: `${timeToWaveformPercent(value, viewport)}%` }}
            onPointerDown={(event) => {
              if (!event.isPrimary || event.button !== 0) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              drag.current = { id: event.pointerId, time: value, x: event.clientX };
            }}
            onPointerMove={(event) => {
              const origin = drag.current;
              const width = event.currentTarget.parentElement?.clientWidth;
              if (!width || origin?.id !== event.pointerId) return;
              const seconds = (event.clientX - origin.x) / width * (viewport.end - viewport.start);
              change(Math.round((origin.time + seconds) * 10) / 10);
            }}
            onLostPointerCapture={() => { drag.current = null; }}
            onKeyDown={(event) => {
              const step = event.shiftKey ? 1 : 0.1;
              const next = { ArrowLeft: value - step, ArrowRight: value + step,
                ArrowDown: value - step, ArrowUp: value + step, Home: 0, End: duration }[event.key];
              if (next === undefined) return;
              event.preventDefault();
              change(event.key === "End" ? duration : Math.round(next * 10) / 10);
            }}>
            <span className={cn("grid h-full w-6 place-items-center bg-teal text-app", first ? "rounded-l-lg" : "rounded-r-lg")}>
              <Icon size={18} strokeWidth={3} />
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function TrimControls({ draft, duration, currentTime, setDraft, onClose }: TrimProps & {
  currentTime: number;
  onClose: (apply: boolean) => void;
}) {
  const [input, setInput] = useState<{ edge: TrimEdge; text: string } | null>(null);
  const valid = (edge: TrimEdge, time: number | null) => time !== null &&
    (edge === "start" ? time <= draft.end - 0.1 : time >= draft.start + 0.1);
  const invalid = input && !valid(input.edge, parseTrimTime(input.text, duration));

  return (
    <div className="grid gap-3 px-3 pb-3">
      <div className="grid grid-cols-2 gap-3">
        {edges.map((edge) => (
          <div key={edge} className="flex min-w-0 flex-wrap items-center gap-1.5">
            <label className="flex min-w-0 flex-1 basis-28 items-center gap-1.5 whitespace-nowrap text-xs text-muted">
              {labels[edge]}
              <TextInput className="w-0 flex-1 px-1.5 font-mono text-ink" aria-label={`${labels[edge]}時刻`}
                aria-invalid={Boolean(invalid && input?.edge === edge)}
                value={input?.edge === edge ? input.text : formatTrimTime(draft[edge])}
                onFocus={(event) => event.target.select()}
                onChange={(event) => {
                  const text = event.target.value;
                  setInput({ edge, text });
                  const time = parseTrimTime(text, duration);
                  if (time !== null && valid(edge, time)) setDraft({ ...draft, [edge]: time });
                }}
                onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
                onBlur={() => { if (!invalid) setInput(null); }} />
            </label>
            <Button size="sm" className="grow px-2 text-xs max-lg:h-11" disabled={!valid(edge, currentTime)}
              onClick={() => {
                setInput(null);
                setDraft({ ...draft, [edge]: currentTime });
              }}>現在位置を{labels[edge]}に</Button>
          </div>
        ))}
      </div>
      {invalid && <p role="alert" className="text-sm text-danger">曲の範囲内で、開始と終了を0.1秒以上離してください。</p>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button size="sm" className="mr-auto gap-1 border-transparent bg-transparent px-1 text-muted max-lg:h-11"
          onClick={() => { setInput(null); setDraft({ start: 0, end: duration }); }}>
          <RotateCcw size={15} />元に戻す
        </Button>
        <Button size="sm" className="px-2 max-lg:h-11" onClick={() => onClose(false)}>キャンセル</Button>
        <Button size="sm" className="min-w-16 max-lg:h-11" variant="primary" disabled={Boolean(invalid)}
          onClick={() => onClose(true)}>適用</Button>
      </div>
    </div>
  );
}
